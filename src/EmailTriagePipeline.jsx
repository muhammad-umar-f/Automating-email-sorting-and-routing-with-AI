import React, { useEffect, useState } from "react";

const CATEGORY_COLORS = {
  "Product Inquiry": { background: "#EAF3DE", color: "#27500A" },
  "Customer Complaint": { background: "#FCEBEB", color: "#791F1F" },
  "Order Status": { background: "#FAEEDA", color: "#633806" },
  "Technical Support": { background: "#EEEDFE", color: "#3C3489" },
  Other: { background: "#F1EFE8", color: "#444441" },
  New: { background: "#F1EFE8", color: "#444441" }
};

const PRIORITY_COLORS = {
  High: { background: "#FCEBEB", color: "#791F1F" },
  Medium: { background: "#FAEEDA", color: "#633806" },
  Low: { background: "#EAF3DE", color: "#27500A" }
};

const DONE_COLORS = { background: "#EAF3DE", color: "#27500A" };

const AVATAR_PAIRS = [
  { background: "#E6F0FF", color: "#123C7C" },
  { background: "#EAF8EE", color: "#195A28" },
  { background: "#FFF1E5", color: "#7A3E10" },
  { background: "#F4EDFF", color: "#4A2A88" },
  { background: "#FDECEF", color: "#7D1D38" }
];

const FILTERS = [
  "All",
  "Product Inquiry",
  "Customer Complaint",
  "Order Status",
  "Technical Support"
];

const MAIL_PROVIDERS = ["Google Workspace", "Microsoft 365", "IMAP"];

const SYNC_EMAIL_TEMPLATES = [
  {
    senderName: "Nina Adler",
    company: "NordLift AG",
    subject: "Need retrofit quote for conveyor line",
    body:
      "We are planning a retrofit for our conveyor line and need guidance on compatible drive modules and estimated implementation lead time. Please share options and a budgetary quote."
  },
  {
    senderName: "Jonas Weber",
    company: "Weber Packaging",
    subject: "Sensor alarms triggering repeatedly",
    body:
      "Our filling station sensors are generating repeated alarms after the recent firmware patch. We need troubleshooting support and recommended diagnostics to avoid downtime."
  },
  {
    senderName: "Eva Kruger",
    company: "Kruger Components",
    subject: "Request for spare seals availability",
    body:
      "Could you confirm stock and delivery lead time for spare seal kit SK-220 for 15 units? We would like to avoid interruption during scheduled maintenance next week."
  }
];

const FALLBACK_RESULT = {
  category: "Other",
  priority: "Medium",
  assignee: "Customer Service",
  summary: "Manual review required due to parsing or service error.",
  action: "route_only",
  draft: "",
  routing_note: "Manual review required."
};

function getCurrentTime() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function toInitialEmail(id, senderName, company, subject, body, time) {
  return {
    id,
    senderName,
    company,
    subject,
    body,
    time,
    processed: false,
    processing: false,
    approved: false,
    category: "",
    priority: "",
    assignee: "",
    summary: "",
    action: "",
    draft: "",
    routing_note: ""
  };
}

function getAvatarStyle(senderName) {
  const sum = senderName
    .split("")
    .reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return AVATAR_PAIRS[sum % AVATAR_PAIRS.length];
}

function getInitials(name) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "NA";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function getCategoryBadge(categoryOrNew) {
  return CATEGORY_COLORS[categoryOrNew] || CATEGORY_COLORS.Other;
}

function normalizeResult(parsed) {
  const allowedCategories = [
    "Product Inquiry",
    "Customer Complaint",
    "Order Status",
    "Technical Support",
    "Other"
  ];
  const allowedPriorities = ["High", "Medium", "Low"];

  const category = allowedCategories.includes(parsed.category)
    ? parsed.category
    : "Other";
  const priority = allowedPriorities.includes(parsed.priority)
    ? parsed.priority
    : "Medium";

  const forcedAction = category === "Product Inquiry" ? "draft_reply" : "route_only";

  return {
    category,
    priority,
    assignee: parsed.assignee || "Customer Service",
    summary: parsed.summary || "Manual review required.",
    action: forcedAction,
    draft: forcedAction === "draft_reply" ? parsed.draft || "" : "",
    routing_note:
      forcedAction === "route_only"
        ? parsed.routing_note || "Manual review required."
        : ""
  };
}

async function analyzeEmailWithAI(email) {
  const systemPrompt =
    "You are an AI email triage assistant for a B2B industrial equipment company. " +
    "Analyze incoming emails and respond ONLY with a valid JSON object, no markdown:\n" +
    "{\n" +
    "  category: 'Product Inquiry|Customer Complaint|Order Status|Technical Support|Other',\n" +
    "  priority: 'High|Medium|Low',\n" +
    "  assignee: 'department name',\n" +
    "  summary: '2-3 sentence summary',\n" +
    "  action: 'draft_reply|route_only',\n" +
    "  draft: 'professional reply email if action is draft_reply, else empty string',\n" +
    "  routing_note: 'internal note if route_only, else empty string'\n" +
    "}\n" +
    "Rules: Product Inquiry -> draft_reply. All others -> route_only. " +
    "Priority is High if production is affected, damage reported, or urgency is explicit.";

  const userMessage = `From: ${email.senderName} (${email.company})\nSubject: ${email.subject}\n\n${email.body}`;

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 700,
        system: systemPrompt,
        messages: [{ role: "user", content: userMessage }]
      })
    });

    if (!response.ok) {
      return FALLBACK_RESULT;
    }

    const payload = await response.json();
    const textBlock = (payload.content || []).find((c) => c.type === "text");
    const text = textBlock?.text || "";
    const jsonSlice = text.match(/\{[\s\S]*\}/)?.[0];

    if (!jsonSlice) {
      return FALLBACK_RESULT;
    }

    const parsed = JSON.parse(jsonSlice);
    return normalizeResult(parsed);
  } catch (error) {
    return FALLBACK_RESULT;
  }
}

async function sendPrompt(prompt) {
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 500,
        messages: [{ role: "user", content: prompt }]
      })
    });

    if (!response.ok) {
      return "";
    }

    const payload = await response.json();
    const textBlock = (payload.content || []).find((c) => c.type === "text");
    return textBlock?.text?.trim() || "";
  } catch (error) {
    return "";
  }
}

export default function EmailTriagePipeline() {
  const [emails, setEmails] = useState([
    toInitialEmail(
      1,
      "Thomas Bauer",
      "AquaTech GmbH",
      "Inquiry about centrifugal pump specifications",
      "Hello team, we are evaluating IP67-rated centrifugal pumps for a new water treatment line. Could you share available flow-rate ranges, supported motor sizes, and compatibility details for mildly corrosive media? We are targeting installation next quarter and need technical documentation for comparison.",
      "08:35"
    ),
    toInitialEmail(
      2,
      "Sandra Vogt",
      "Vogt Industries",
      "Damaged delivery - Order #48291",
      "We received order #48291 this morning and two units arrived damaged. Our production line is now affected, so we need urgent replacement shipment details today. Please advise immediate next steps and whether field inspection is required on our side.",
      "09:10"
    ),
    toInitialEmail(
      3,
      "Michael Hoffmann",
      "Hoffmann Logistics",
      "Where is my order #67834?",
      "I still have no shipping confirmation for order #67834 after three weeks. The expected delivery window has already passed and our planning team needs an updated ETA and carrier reference as soon as possible.",
      "10:05"
    ),
    toInitialEmail(
      4,
      "Lena Schmidt",
      "Schmidt IT Solutions",
      "API authentication errors on Enterprise license",
      "Our integration team keeps getting HTTP 401 errors while connecting your device management API to our SCADA environment. We verified credentials and token refresh flow, but authentication still fails in production. Please provide troubleshooting guidance or escalation path.",
      "11:20"
    ),
    toInitialEmail(
      5,
      "Klaus Richter",
      "Richter Manufacturing",
      "Product catalogue request + bulk pricing",
      "Could you send your latest product catalogue for conveyor systems? We are also interested in bulk pricing for 20+ units and lead-time expectations for delivery in Q3.",
      "12:05"
    )
  ]);

  const [selectedId, setSelectedId] = useState(1);
  const [activeFilter, setActiveFilter] = useState("All");
  const [processingAll, setProcessingAll] = useState(false);
  const [revisingId, setRevisingId] = useState(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newSender, setNewSender] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [newBody, setNewBody] = useState("");
  const [newFormError, setNewFormError] = useState("");
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" ? window.innerWidth < 880 : false
  );
  const [showMailboxForm, setShowMailboxForm] = useState(false);
  const [mailboxProvider, setMailboxProvider] = useState(MAIL_PROVIDERS[0]);
  const [mailboxAddress, setMailboxAddress] = useState("");
  const [mailboxError, setMailboxError] = useState("");
  const [mailboxSyncing, setMailboxSyncing] = useState(false);
  const [mailbox, setMailbox] = useState({
    connected: false,
    provider: "",
    address: "",
    lastSync: ""
  });

  useEffect(() => {
    const selectedExists = emails.some((email) => email.id === selectedId);
    if (!selectedExists && emails.length > 0) {
      setSelectedId(emails[0].id);
    }
  }, [emails, selectedId]);

  useEffect(() => {
    function handleResize() {
      setIsMobile(window.innerWidth < 880);
    }

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const selectedEmail = emails.find((email) => email.id === selectedId) || null;

  const visibleEmails = (() => {
    if (activeFilter === "All") return emails;
    return emails.filter((email) => email.category === activeFilter);
  })();

  const stats = (() => {
    const total = emails.length;
    const unprocessed = emails.filter((email) => !email.processed).length;
    const handled = emails.filter((email) => email.processed).length;
    const highPriority = emails.filter((email) => email.priority === "High").length;
    return { total, unprocessed, handled, highPriority };
  })();

  const filterCounts = (() => {
    return {
      All: emails.length,
      "Product Inquiry": emails.filter((e) => e.category === "Product Inquiry").length,
      "Customer Complaint": emails.filter((e) => e.category === "Customer Complaint").length,
      "Order Status": emails.filter((e) => e.category === "Order Status").length,
      "Technical Support": emails.filter((e) => e.category === "Technical Support").length
    };
  })();

  async function processEmail(emailId) {
    const target = emails.find((email) => email.id === emailId);
    if (!target || target.processing) return;

    setEmails((prev) =>
      prev.map((email) =>
        email.id === emailId ? { ...email, processing: true } : email
      )
    );

    const result = await analyzeEmailWithAI(target);

    setEmails((prev) =>
      prev.map((email) =>
        email.id === emailId
          ? {
              ...email,
              ...result,
              processed: true,
              processing: false
            }
          : email
      )
    );
  }

  async function processAllEmails() {
    const pending = emails.filter((email) => !email.processed && !email.processing);
    if (pending.length === 0) return;

    setProcessingAll(true);

    const pendingIds = pending.map((email) => email.id);
    const snapshot = pending.reduce((acc, email) => {
      acc[email.id] = email;
      return acc;
    }, {});

    setEmails((prev) =>
      prev.map((email) =>
        pendingIds.includes(email.id) ? { ...email, processing: true } : email
      )
    );

    const results = await Promise.all(
      pendingIds.map(async (id) => {
        const result = await analyzeEmailWithAI(snapshot[id]);
        return { id, result };
      })
    );

    const resultMap = results.reduce((acc, item) => {
      acc[item.id] = item.result;
      return acc;
    }, {});

    setEmails((prev) =>
      prev.map((email) => {
        if (!resultMap[email.id]) return email;
        return {
          ...email,
          ...resultMap[email.id],
          processed: true,
          processing: false
        };
      })
    );

    setProcessingAll(false);
  }

  function approveEmail(emailId) {
    setEmails((prev) =>
      prev.map((email) =>
        email.id === emailId ? { ...email, approved: true } : email
      )
    );
  }

  async function handleEditDraft(emailId) {
    setRevisingId(emailId);
    const revised = await sendPrompt(
      `Can you revise the draft reply for email #${emailId} to be more concise and add a specific next step?`
    );

    if (revised) {
      setEmails((prev) =>
        prev.map((email) =>
          email.id === emailId ? { ...email, draft: revised } : email
        )
      );
    }

    setRevisingId(null);
  }

  function handleAddEmail() {
    if (!newSender.trim() || !newSubject.trim() || !newBody.trim()) {
      setNewFormError("Please fill in sender name, subject, and body.");
      return;
    }

    const maxId = emails.reduce((max, email) => Math.max(max, email.id), 0);
    const newEmail = toInitialEmail(
      maxId + 1,
      newSender.trim(),
      "New contact",
      newSubject.trim(),
      newBody.trim(),
      getCurrentTime()
    );

    setEmails((prev) => [newEmail, ...prev]);
    setSelectedId(newEmail.id);
    setNewSender("");
    setNewSubject("");
    setNewBody("");
    setNewFormError("");
    setShowAddForm(false);
  }

  function handleConnectMailbox() {
    if (!mailboxAddress.trim()) {
      setMailboxError("Please enter a mailbox address.");
      return;
    }

    setMailbox({
      connected: true,
      provider: mailboxProvider,
      address: mailboxAddress.trim(),
      lastSync: getCurrentTime()
    });
    setMailboxError("");
    setShowMailboxForm(false);
  }

  function handleDisconnectMailbox() {
    setMailbox({ connected: false, provider: "", address: "", lastSync: "" });
    setMailboxAddress("");
    setMailboxError("");
    setShowMailboxForm(false);
  }

  function syncConnectedMailbox() {
    if (!mailbox.connected || mailboxSyncing) return;

    setMailboxSyncing(true);

    setTimeout(() => {
      const maxId = emails.reduce((max, email) => Math.max(max, email.id), 0);
      const template =
        SYNC_EMAIL_TEMPLATES[Math.floor(Math.random() * SYNC_EMAIL_TEMPLATES.length)];
      const syncedEmail = toInitialEmail(
        maxId + 1,
        template.senderName,
        template.company,
        template.subject,
        template.body,
        getCurrentTime()
      );

      setEmails((prev) => [syncedEmail, ...prev]);
      setSelectedId(syncedEmail.id);
      setMailbox((prev) => ({ ...prev, lastSync: getCurrentTime() }));
      setMailboxSyncing(false);
    }, 700);
  }

  function rowBadgeStyle(colors) {
    return {
      background: colors.background,
      color: colors.color,
      fontSize: 11,
      fontWeight: 500,
      borderRadius: 999,
      padding: "4px 8px",
      display: "inline-flex",
      alignItems: "center",
      gap: 4
    };
  }

  return (
    <div
      style={{
        fontFamily: "var(--font-sans, 'Segoe UI', Tahoma, sans-serif)",
        color: "var(--color-text-primary, #1f201d)",
        fontSize: 13,
        lineHeight: 1.4,
        background:
          "radial-gradient(circle at 8% 12%, rgba(38, 93, 173, 0.08), transparent 38%), radial-gradient(circle at 87% 20%, rgba(22, 132, 95, 0.1), transparent 42%), var(--color-background-primary, #ffffff)",
        padding: 16,
        minHeight: "100vh"
      }}
    >
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        @keyframes fadeRise {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <div
        style={{
          minHeight: 600,
          border: "1px solid var(--color-border-tertiary, #d9dad4)",
          borderRadius: "var(--border-radius-lg, 14px)",
          background: "var(--color-background-secondary, #f8f8f6)",
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "260px minmax(0, 1fr)",
          overflow: "hidden",
          boxShadow: "0 20px 50px rgba(25, 28, 33, 0.08)"
        }}
      >
        <aside
          style={{
            borderRight:
              isMobile ? "none" : "1px solid var(--color-border-tertiary, #d9dad4)",
            borderBottom:
              isMobile ? "1px solid var(--color-border-tertiary, #d9dad4)" : "none",
            padding: 14,
            display: "flex",
            flexDirection: "column",
            gap: 16,
            background: "var(--color-background-tertiary, #f2f1ec)"
          }}
        >
          <section>
            <div style={{ fontSize: 15, fontWeight: 500, marginBottom: 10 }}>
              Pipeline stats
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8
              }}
            >
              {[
                { label: "Total", value: stats.total },
                { label: "Unprocessed", value: stats.unprocessed },
                { label: "Handled", value: stats.handled },
                { label: "High priority", value: stats.highPriority }
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    border: "1px solid var(--color-border-secondary, #c8c9c2)",
                    borderRadius: "var(--border-radius-md, 10px)",
                    background: "var(--color-background-primary, #ffffff)",
                    padding: "8px 9px",
                    boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.3)"
                  }}
                >
                  <div
                    style={{
                      color: "var(--color-text-secondary)",
                      fontSize: 11,
                      marginBottom: 4
                    }}
                  >
                    {item.label}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 500 }}>{item.value}</div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <div style={{ fontSize: 15, fontWeight: 500, marginBottom: 10 }}>
              Filter by category
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {FILTERS.map((filter) => {
                const active = activeFilter === filter;
                return (
                  <button
                    key={filter}
                    onClick={() => setActiveFilter(filter)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      border: "1px solid var(--color-border-secondary)",
                      background: active
                        ? "var(--color-background-info)"
                        : "var(--color-background-primary)",
                      color: active
                        ? "var(--color-text-info)"
                        : "var(--color-text-primary)",
                      borderRadius: "var(--border-radius-md)",
                      padding: "8px 9px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 13
                    }}
                  >
                    <span>{filter}</span>
                    <span
                      style={{
                        borderRadius: 999,
                        border: "1px solid var(--color-border-secondary)",
                        padding: "2px 7px",
                        fontSize: 11,
                        background: "var(--color-background-secondary)"
                      }}
                    >
                      {filterCounts[filter]}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <div style={{ fontSize: 15, fontWeight: 500, marginBottom: 10 }}>
              Mailbox connection
            </div>

            {!mailbox.connected ? (
              !showMailboxForm ? (
                <button
                  onClick={() => setShowMailboxForm(true)}
                  style={{
                    width: "100%",
                    border: "1px dashed var(--color-border-secondary)",
                    borderRadius: "var(--border-radius-md)",
                    background: "var(--color-background-primary)",
                    padding: "10px 11px",
                    cursor: "pointer",
                    fontSize: 13,
                    color: "var(--color-text-primary)"
                  }}
                >
                  Connect inbox
                </button>
              ) : (
                <div
                  style={{
                    border: "1px solid var(--color-border-secondary)",
                    borderRadius: "var(--border-radius-md)",
                    background: "var(--color-background-primary)",
                    padding: 9,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8
                  }}
                >
                  <select
                    value={mailboxProvider}
                    onChange={(e) => setMailboxProvider(e.target.value)}
                    style={{
                      border: "1px solid var(--color-border-secondary)",
                      borderRadius: "var(--border-radius-md)",
                      padding: "7px 8px",
                      fontSize: 13,
                      outline: "none",
                      background: "var(--color-background-secondary)",
                      color: "var(--color-text-primary)"
                    }}
                  >
                    {MAIL_PROVIDERS.map((provider) => (
                      <option key={provider} value={provider}>
                        {provider}
                      </option>
                    ))}
                  </select>

                  <input
                    value={mailboxAddress}
                    onChange={(e) => setMailboxAddress(e.target.value)}
                    placeholder="team@company.com"
                    style={{
                      border: "1px solid var(--color-border-secondary)",
                      borderRadius: "var(--border-radius-md)",
                      padding: "7px 8px",
                      fontSize: 13,
                      outline: "none",
                      background: "var(--color-background-secondary)",
                      color: "var(--color-text-primary)"
                    }}
                  />

                  {mailboxError ? (
                    <div style={{ fontSize: 11, color: "#791F1F" }}>{mailboxError}</div>
                  ) : null}

                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      onClick={handleConnectMailbox}
                      style={{
                        flex: 1,
                        border: "1px solid var(--color-border-secondary)",
                        borderRadius: "var(--border-radius-md)",
                        background: "var(--color-background-info)",
                        color: "var(--color-text-info)",
                        fontSize: 13,
                        padding: "7px 8px",
                        cursor: "pointer"
                      }}
                    >
                      Connect
                    </button>
                    <button
                      onClick={() => {
                        setShowMailboxForm(false);
                        setMailboxError("");
                      }}
                      style={{
                        flex: 1,
                        border: "1px solid var(--color-border-secondary)",
                        borderRadius: "var(--border-radius-md)",
                        background: "var(--color-background-primary)",
                        color: "var(--color-text-primary)",
                        fontSize: 13,
                        padding: "7px 8px",
                        cursor: "pointer"
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )
            ) : (
              <div
                style={{
                  border: "1px solid var(--color-border-secondary)",
                  borderRadius: "var(--border-radius-md)",
                  background:
                    "linear-gradient(135deg, var(--color-background-primary), var(--color-background-secondary))",
                  padding: 9,
                  display: "flex",
                  flexDirection: "column",
                  gap: 7
                }}
              >
                <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>
                  Connected provider
                </div>
                <div style={{ fontSize: 13, fontWeight: 500 }}>{mailbox.provider}</div>
                <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
                  {mailbox.address}
                </div>
                <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>
                  Last sync: {mailbox.lastSync || "--:--"}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={syncConnectedMailbox}
                    disabled={mailboxSyncing}
                    style={{
                      flex: 1,
                      border: "1px solid var(--color-border-secondary)",
                      borderRadius: "var(--border-radius-md)",
                      background: "var(--color-background-info)",
                      color: "var(--color-text-info)",
                      fontSize: 13,
                      padding: "7px 8px",
                      cursor: mailboxSyncing ? "not-allowed" : "pointer"
                    }}
                  >
                    {mailboxSyncing ? "Syncing..." : "Sync inbox"}
                  </button>
                  <button
                    onClick={handleDisconnectMailbox}
                    style={{
                      flex: 1,
                      border: "1px solid var(--color-border-secondary)",
                      borderRadius: "var(--border-radius-md)",
                      background: "var(--color-background-primary)",
                      color: "var(--color-text-primary)",
                      fontSize: 13,
                      padding: "7px 8px",
                      cursor: "pointer"
                    }}
                  >
                    Disconnect
                  </button>
                </div>
              </div>
            )}
          </section>

          <section style={{ marginTop: "auto" }}>
            {!showAddForm ? (
              <button
                onClick={() => setShowAddForm(true)}
                style={{
                  width: "100%",
                  border: "1px dashed var(--color-border-secondary)",
                  borderRadius: "var(--border-radius-md)",
                  background: "var(--color-background-primary)",
                  padding: "10px 11px",
                  cursor: "pointer",
                  fontSize: 13,
                  color: "var(--color-text-primary)"
                }}
              >
                + Add test email
              </button>
            ) : (
              <div
                style={{
                  border: "1px solid var(--color-border-secondary)",
                  borderRadius: "var(--border-radius-md)",
                  background: "var(--color-background-primary)",
                  padding: 9,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8
                }}
              >
                <input
                  value={newSender}
                  onChange={(e) => setNewSender(e.target.value)}
                  placeholder="Sender name"
                  style={{
                    border: "1px solid var(--color-border-secondary)",
                    borderRadius: "var(--border-radius-md)",
                    padding: "7px 8px",
                    fontSize: 13,
                    outline: "none",
                    background: "var(--color-background-secondary)",
                    color: "var(--color-text-primary)"
                  }}
                />
                <input
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="Subject"
                  style={{
                    border: "1px solid var(--color-border-secondary)",
                    borderRadius: "var(--border-radius-md)",
                    padding: "7px 8px",
                    fontSize: 13,
                    outline: "none",
                    background: "var(--color-background-secondary)",
                    color: "var(--color-text-primary)"
                  }}
                />
                <textarea
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="Body"
                  rows={4}
                  style={{
                    border: "1px solid var(--color-border-secondary)",
                    borderRadius: "var(--border-radius-md)",
                    padding: "7px 8px",
                    fontSize: 13,
                    outline: "none",
                    resize: "vertical",
                    background: "var(--color-background-secondary)",
                    color: "var(--color-text-primary)"
                  }}
                />
                {newFormError ? (
                  <div style={{ fontSize: 11, color: "#791F1F" }}>{newFormError}</div>
                ) : null}
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={handleAddEmail}
                    style={{
                      flex: 1,
                      border: "1px solid var(--color-border-secondary)",
                      borderRadius: "var(--border-radius-md)",
                      background: "var(--color-background-info)",
                      color: "var(--color-text-info)",
                      fontSize: 13,
                      padding: "7px 8px",
                      cursor: "pointer"
                    }}
                  >
                    Add
                  </button>
                  <button
                    onClick={() => {
                      setShowAddForm(false);
                      setNewFormError("");
                    }}
                    style={{
                      flex: 1,
                      border: "1px solid var(--color-border-secondary)",
                      borderRadius: "var(--border-radius-md)",
                      background: "var(--color-background-primary)",
                      color: "var(--color-text-primary)",
                      fontSize: 13,
                      padding: "7px 8px",
                      cursor: "pointer"
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        </aside>

        <main
          style={{
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            background: "var(--color-background-secondary)"
          }}
        >
          <div
            style={{
              borderBottom: "1px solid var(--color-border-tertiary)",
              padding: "12px 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 500 }}>Inbox triage pipeline</div>
              <span
                style={{
                  ...rowBadgeStyle(
                    mailbox.connected
                      ? { background: "#EAF3DE", color: "#27500A" }
                      : { background: "#F1EFE8", color: "#444441" }
                  )
                }}
              >
                {mailbox.connected ? `Connected: ${mailbox.provider}` : "No mailbox connected"}
              </span>
            </div>

            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {mailbox.connected ? (
                <button
                  onClick={syncConnectedMailbox}
                  disabled={mailboxSyncing}
                  style={{
                    border: "1px solid var(--color-border-secondary)",
                    background: mailboxSyncing
                      ? "var(--color-background-tertiary)"
                      : "var(--color-background-primary)",
                    color: mailboxSyncing
                      ? "var(--color-text-tertiary)"
                      : "var(--color-text-primary)",
                    borderRadius: "var(--border-radius-md)",
                    padding: "8px 11px",
                    fontSize: 13,
                    cursor: mailboxSyncing ? "not-allowed" : "pointer"
                  }}
                >
                  {mailboxSyncing ? "Syncing..." : "Pull inbox"}
                </button>
              ) : null}

              <button
                onClick={processAllEmails}
                disabled={processingAll}
                style={{
                  border: "1px solid var(--color-border-secondary)",
                  background: processingAll
                    ? "var(--color-background-tertiary)"
                    : "var(--color-background-info)",
                  color: processingAll
                    ? "var(--color-text-tertiary)"
                    : "var(--color-text-info)",
                  borderRadius: "var(--border-radius-md)",
                  padding: "8px 11px",
                  fontSize: 13,
                  cursor: processingAll ? "not-allowed" : "pointer"
                }}
              >
                {processingAll ? "Processing..." : "Process all with AI"}
              </button>
            </div>
          </div>

          <div
            style={{
              height: 340,
              overflow: "auto",
              padding: 10,
              borderBottom: "1px solid var(--color-border-tertiary)"
            }}
          >
            {visibleEmails.length === 0 ? (
              <div
                style={{
                  fontSize: 13,
                  color: "var(--color-text-secondary)",
                  padding: "10px 4px"
                }}
              >
                No emails in this category yet.
              </div>
            ) : (
              visibleEmails.map((email) => {
                const isSelected = email.id === selectedId;
                const avatar = getAvatarStyle(email.senderName);
                const statusLabel = email.processed ? email.category || "Other" : "New";
                const statusColors = getCategoryBadge(statusLabel);

                return (
                  <div
                    key={email.id}
                    onClick={() => setSelectedId(email.id)}
                    style={{
                      border: "1px solid var(--color-border-secondary)",
                      borderRadius: "var(--border-radius-md)",
                      marginBottom: 8,
                      background: isSelected
                        ? "var(--color-background-info)"
                        : "var(--color-background-primary)",
                      padding: 10,
                      cursor: "pointer",
                      display: "flex",
                      gap: 10,
                      alignItems: "flex-start",
                      opacity: email.processing ? 0.65 : 1,
                      animation: "fadeRise 0.25s ease"
                    }}
                  >
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 999,
                        background: avatar.background,
                        color: avatar.color,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 12,
                        fontWeight: 500,
                        flexShrink: 0
                      }}
                    >
                      {getInitials(email.senderName)}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8
                        }}
                      >
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 500,
                            color: "var(--color-text-primary)",
                            minWidth: 0,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap"
                          }}
                        >
                          {email.senderName} · {email.company}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>
                          {email.time}
                        </div>
                      </div>

                      <div
                        style={{
                          fontSize: 13,
                          color: "var(--color-text-primary)",
                          marginTop: 2,
                          minWidth: 0,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap"
                        }}
                      >
                        {email.subject}
                      </div>

                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--color-text-secondary)",
                          marginTop: 3,
                          minWidth: 0,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap"
                        }}
                      >
                        {email.body.slice(0, 80)}
                        {email.body.length > 80 ? "..." : ""}
                      </div>

                      <div
                        style={{
                          marginTop: 8,
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap"
                        }}
                      >
                        <span style={rowBadgeStyle(statusColors)}>{statusLabel}</span>
                        {email.processed && email.priority ? (
                          <span style={rowBadgeStyle(PRIORITY_COLORS[email.priority])}>
                            {email.priority}
                          </span>
                        ) : null}
                        {email.processing ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              fontSize: 11,
                              color: "var(--color-text-secondary)"
                            }}
                          >
                            <span
                              style={{
                                width: 12,
                                height: 12,
                                border: "2px solid var(--color-border-secondary)",
                                borderTop: "2px solid var(--color-text-info)",
                                borderRadius: "50%",
                                animation: "spin 0.7s linear infinite"
                              }}
                            />
                            Processing
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {selectedEmail ? (
            <section style={{ padding: 14, overflow: "auto" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                  marginBottom: 9,
                  paddingBottom: 8,
                  borderBottom: "1px dashed var(--color-border-secondary)"
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 500 }}>{selectedEmail.subject}</div>
                  <div
                    style={{
                      marginTop: 5,
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      color: "var(--color-text-secondary)",
                      fontSize: 12
                    }}
                  >
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 999,
                        background: getAvatarStyle(selectedEmail.senderName).background,
                        color: getAvatarStyle(selectedEmail.senderName).color,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 500,
                        fontSize: 11
                      }}
                    >
                      {getInitials(selectedEmail.senderName)}
                    </span>
                    <span>
                      {selectedEmail.senderName} ({selectedEmail.company})
                    </span>
                    <span>{selectedEmail.time}</span>
                    {selectedEmail.approved ? (
                      <span style={rowBadgeStyle(DONE_COLORS)}>Done</span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: "var(--color-background-primary)",
                  border: "1px solid var(--color-border-secondary)",
                  borderRadius: "var(--border-radius-md)",
                  padding: 10,
                  marginBottom: 12,
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
                  fontSize: 12,
                  whiteSpace: "pre-wrap",
                  color: "var(--color-text-secondary)"
                }}
              >
                {selectedEmail.body}
              </div>

              {!selectedEmail.processed ? (
                <button
                  onClick={() => processEmail(selectedEmail.id)}
                  disabled={selectedEmail.processing}
                  style={{
                    border: "1px solid var(--color-border-secondary)",
                    background: selectedEmail.processing
                      ? "var(--color-background-tertiary)"
                      : "var(--color-background-info)",
                    color: selectedEmail.processing
                      ? "var(--color-text-tertiary)"
                      : "var(--color-text-info)",
                    borderRadius: "var(--border-radius-md)",
                    padding: "8px 11px",
                    fontSize: 13,
                    cursor: selectedEmail.processing ? "not-allowed" : "pointer"
                  }}
                >
                  {selectedEmail.processing ? "Analyzing..." : "Analyze with AI"}
                </button>
              ) : (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                      gap: 8,
                      marginBottom: 12
                    }}
                  >
                    <div
                      style={{
                        border: "1px solid var(--color-border-secondary)",
                        borderRadius: "var(--border-radius-md)",
                        padding: 9,
                        background: "var(--color-background-primary)"
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--color-text-secondary)",
                          marginBottom: 6
                        }}
                      >
                        Category
                      </div>
                      <span style={rowBadgeStyle(getCategoryBadge(selectedEmail.category || "Other"))}>
                        {selectedEmail.category || "Other"}
                      </span>
                    </div>

                    <div
                      style={{
                        border: "1px solid var(--color-border-secondary)",
                        borderRadius: "var(--border-radius-md)",
                        padding: 9,
                        background: "var(--color-background-primary)"
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--color-text-secondary)",
                          marginBottom: 6
                        }}
                      >
                        Priority
                      </div>
                      <span style={rowBadgeStyle(PRIORITY_COLORS[selectedEmail.priority] || PRIORITY_COLORS.Medium)}>
                        {selectedEmail.priority || "Medium"}
                      </span>
                    </div>

                    <div
                      style={{
                        border: "1px solid var(--color-border-secondary)",
                        borderRadius: "var(--border-radius-md)",
                        padding: 9,
                        background: "var(--color-background-primary)"
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--color-text-secondary)",
                          marginBottom: 6
                        }}
                      >
                        Assigned to
                      </div>
                      <div style={{ fontSize: 13 }}>{selectedEmail.assignee || "Customer Service"}</div>
                    </div>
                  </div>

                  <div style={{ marginBottom: 10 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 500,
                        marginBottom: 6
                      }}
                    >
                      Summary
                    </div>
                    <div style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>
                      {selectedEmail.summary}
                    </div>
                  </div>

                  {selectedEmail.action === "draft_reply" ? (
                    <div
                      style={{
                        border: "1px solid var(--color-border-secondary)",
                        borderLeft: "4px solid #27500A",
                        borderRadius: "var(--border-radius-md)",
                        background: "var(--color-background-primary)",
                        padding: 10
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>
                        Drafted reply
                      </div>
                      <div
                        style={{
                          whiteSpace: "pre-wrap",
                          fontSize: 13,
                          color: "var(--color-text-secondary)",
                          marginBottom: 10
                        }}
                      >
                        {selectedEmail.draft || "No draft generated."}
                      </div>

                      {selectedEmail.approved ? (
                        <span style={rowBadgeStyle(DONE_COLORS)}>Sent / forwarded</span>
                      ) : (
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            onClick={() => approveEmail(selectedEmail.id)}
                            style={{
                              border: "1px solid var(--color-border-secondary)",
                              borderRadius: "var(--border-radius-md)",
                              background: "var(--color-background-info)",
                              color: "var(--color-text-info)",
                              padding: "7px 10px",
                              fontSize: 13,
                              cursor: "pointer"
                            }}
                          >
                            Approve & Send
                          </button>
                          <button
                            onClick={() => handleEditDraft(selectedEmail.id)}
                            disabled={revisingId === selectedEmail.id}
                            style={{
                              border: "1px solid var(--color-border-secondary)",
                              borderRadius: "var(--border-radius-md)",
                              background: "var(--color-background-primary)",
                              color: "var(--color-text-primary)",
                              padding: "7px 10px",
                              fontSize: 13,
                              cursor:
                                revisingId === selectedEmail.id ? "not-allowed" : "pointer"
                            }}
                          >
                            {revisingId === selectedEmail.id ? "Editing..." : "Edit draft"}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      style={{
                        border: "1px solid var(--color-border-secondary)",
                        borderLeft: "4px solid #3C3489",
                        borderRadius: "var(--border-radius-md)",
                        background: "var(--color-background-primary)",
                        padding: 10
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>
                        Routing note for {selectedEmail.assignee || "Customer Service"}
                      </div>
                      <div
                        style={{
                          whiteSpace: "pre-wrap",
                          fontSize: 13,
                          color: "var(--color-text-secondary)",
                          marginBottom: 10
                        }}
                      >
                        {selectedEmail.routing_note || "Manual review required."}
                      </div>

                      {selectedEmail.approved ? (
                        <span style={rowBadgeStyle(DONE_COLORS)}>Sent / forwarded</span>
                      ) : (
                        <button
                          onClick={() => approveEmail(selectedEmail.id)}
                          style={{
                            border: "1px solid var(--color-border-secondary)",
                            borderRadius: "var(--border-radius-md)",
                            background: "var(--color-background-info)",
                            color: "var(--color-text-info)",
                            padding: "7px 10px",
                            fontSize: 13,
                            cursor: "pointer"
                          }}
                        >
                          Forward
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>
          ) : null}
        </main>
      </div>
    </div>
  );
}
