const configuredApiOrigin = document.querySelector('meta[name="dicss-api-origin"]')?.content?.trim() || "";
const API_ORIGIN = configuredApiOrigin.replace(/\/+$/, "");
const API_BASE_URL = `${API_ORIGIN}/api/dashboard`;
const AUTH_BASE_URL = `${API_ORIGIN}/api/auth`;
const ADMIN_BASE_URL = `${API_ORIGIN}/api/admin`;

let currentUser = null;
let conversations = [];
let escalations = [];
let customers = [];
let products = [];
let editingProductId = null;
let activeConversationPeriod = "all";
let conversationReadFilter = "all";
let ticketReadFilter = "all";
let escalationReadFilter = "all";
let currentProductImageUrl = null;

const getElement = id => document.getElementById(id);

const escapeHTML = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);

const formatDate = value =>
    value && !Number.isNaN(new Date(value).getTime())
        ? new Date(value).toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })
        : "N/A";

const statusLabel = value =>
    String(value || "Unknown").replace(/_/g, " ").replace(/\b\w/g, char => char.toUpperCase());

const formatStatus = value =>
    String(value || "Unknown").trim().toLowerCase().replace(/[\s-]+/g, "_");

const customerName = item =>
    item.customer_name || item.name || item.whatsapp_number || `Customer ${item.customer_id ?? ""}`;

const conversationId = item => item.conversation_id ?? item.id ?? "N/A";
const conversationStatus = item => item.conversation_status || item.case_status || item.status || "Unknown";
const newWorkBadge = isNew => isNew ? '<span class="new-work-badge">New</span>' : "";

/* =========================================================
   API HELPERS
========================================================= */

async function apiFetch(base, endpoint, options = {}) {
    const isFormData =
        typeof FormData !== "undefined" &&
        options.body instanceof FormData;

    const response = await fetch(`${base}${endpoint}`, {
        credentials: "include",
        ...options,
        headers: {
            ...(
                options.body && !isFormData
                    ? { "Content-Type": "application/json" }
                    : {}
            ),
            ...options.headers
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || data.success === false) {
        if (response.status === 401 && base === AUTH_BASE_URL && endpoint === "/me") {
            currentUser = null;
            getElement("workspace-view").hidden = true;
            getElement("availability-view").hidden = true;
            getElement("sign-in-view").hidden = false;
        }

        if (response.status === 401 && base === API_BASE_URL) {
            currentUser = null;
            getElement("workspace-view").hidden = true;
            getElement("sign-in-view").hidden = false;
            showFeedback("sign-in-feedback", "Your session expired. Sign in again.", "error");
        }

        throw new Error(data.message || `Request failed (${response.status}).`);
    }

    return data;
}

const fetchAPI = (endpoint, options) => apiFetch(API_BASE_URL, endpoint, options);
const fetchAuth = (endpoint, options) => apiFetch(AUTH_BASE_URL, endpoint, options);
const fetchAdmin = (endpoint, options) => apiFetch(ADMIN_BASE_URL, endpoint, options);

function showFeedback(id, message, type = "info") {
    const element = getElement(id);
    if (!element) return;

    element.textContent = message;
    element.className = `form-feedback ${type}`;
    element.hidden = !message;
}

function renderTableLoadError(tableId, columnCount, error, retryKey) {
    const body = getElement(tableId);
    if (!body) return;
    body.innerHTML = `<tr><td class="load-error-cell" colspan="${columnCount}">
        <span>${escapeHTML(error.message || "Unable to load this section.")}</span>
        <button class="secondary-button retry-load-button" type="button" data-retry-load="${escapeHTML(retryKey)}">Retry</button>
    </td></tr>`;
}

async function fetchTableData(endpoint, targets, retryKey, fetcher = fetchAPI) {
    try {
        return await fetcher(endpoint);
    } catch (error) {
        targets.forEach(({ tableId, columns }) => renderTableLoadError(tableId, columns, error, retryKey));
        return null;
    }
}

async function retryTableLoad(key) {
    const loaders = {
        stats: loadDashboardStats,
        conversations: loadConversations,
        escalations: loadEscalations,
        customers: loadCustomers,
        adminCustomers: loadCustomers,
        products: loadProducts,
        assignments: loadAssignments,
        adminAssignments: loadAdminAssignments,
        agents: loadAgents,
        logs: loadAdminLogs,
        ticketReport: loadTicketReportSummary
    };
    await loaders[key]?.();
}

/* =========================================================
   AUTHENTICATION AND WORKSPACE
========================================================= */

function showSignIn(message = "", type = "error") {
    currentUser = null;
    getElement("workspace-view").hidden = true;
    getElement("availability-view").hidden = true;
    getElement("sign-in-view").hidden = false;
    showFeedback("sign-in-feedback", message, type);
}

function enterWorkspace(user) {
    currentUser = user;

    const isAdmin = user.role === "admin";

    if (!isAdmin && (!user.availability_status || user.availability_status === "pending")) {
        getElement("sign-in-view").hidden = true;
        getElement("workspace-view").hidden = true;
        getElement("availability-view").hidden = false;
        return;
    }

    getElement("availability-view").hidden = true;
    getElement("sign-in-view").hidden = true;
    getElement("workspace-view").hidden = false;

    document.title = `DICSS | ${isAdmin ? "Admin" : "Agent"} Dashboard`;

    getElement("workspace-role-label").textContent =
        isAdmin ? "Administrator workspace" : `Agent · ${statusLabel(user.availability_status)}`;

    getElement("signed-in-name").textContent = user.display_name || user.username;
    getElement("signed-in-role").textContent = isAdmin ? "Administrator" : "Support Agent";
    getElement("user-avatar").textContent = (user.display_name || user.username).slice(0, 2).toUpperCase();
    getElement("welcome-heading").textContent = `Welcome, ${user.display_name || user.username}`;

    getElement("welcome-copy").textContent = isAdmin
        ? "Manage customer support, products, and agent accounts."
        : "View conversations and tickets assigned to your support team.";

    document.querySelectorAll(".admin-only").forEach(element => {
        element.hidden = !isAdmin;
    });

    document.querySelectorAll(".agent-only").forEach(element => {
        element.hidden = isAdmin;
    });

    navigateTo("dashboard");
    initializeDashboard();
}

async function handleSignIn(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');

    submit.disabled = true;
    showFeedback("sign-in-feedback", "Signing in...", "info");

    try {
        const result = await fetchAuth("/login", {
            method: "POST",
            body: JSON.stringify(Object.fromEntries(new FormData(form)))
        });

        form.reset();
        enterWorkspace(result.user);
    } catch (error) {
        showFeedback("sign-in-feedback", error.message, "error");
    } finally {
        submit.disabled = false;
    }
}

async function confirmAvailability(button) {
    const status = button.dataset.availability;

    document.querySelectorAll(".availability-choice").forEach(choice => {
        choice.disabled = true;
    });

    showFeedback("availability-feedback", "Saving your availability...", "info");

    try {
        const result = await fetchAuth("/availability", {
            method: "POST",
            body: JSON.stringify({ status })
        });

        enterWorkspace(result.user);
    } catch (error) {
        showFeedback("availability-feedback", error.message, "error");

        document.querySelectorAll(".availability-choice").forEach(choice => {
            choice.disabled = false;
        });
    }
}

async function restoreSession() {
    try {
        const result = await fetchAuth("/me");
        enterWorkspace(result.user);
    } catch {
        showSignIn();
    }
}

async function signOut() {
    try {
        await fetchAuth("/logout", { method: "POST" });
    } catch (error) {
        console.error("Sign out failed:", error);
    }

    currentUser = null;
    document.title = "DICSS | Sign in";
    showSignIn("You have signed out.", "success");
}

/* =========================================================
   CONVERSATIONS AND TICKETS
========================================================= */

const renderReadAction = (item, enabled) => {
    if (!enabled) return "";

    if (item.is_read) {
        return '<span class="read-state read">Read</span>';
    }

    return `<button class="mark-read-button" type="button"
        title="Mark as read"
        aria-label="Mark conversation ${escapeHTML(conversationId(item))} as read"
        data-mark-read-id="${escapeHTML(conversationId(item))}">✓</button>`;
};

function renderTickets(rows, tableId) {
    const body = getElement(tableId);
    if (!body) return;

    const isTicketPage = tableId === "all-ticket-table";

    if (isTicketPage) {
        rows = rows.filter(item => matchesReadFilter(item, ticketReadFilter));
    }

    if (!rows.length) {
        body.innerHTML = '<tr><td colspan="5" class="empty-state">No conversations found.</td></tr>';
        return;
    }

    body.innerHTML = rows.map(item => isTicketPage
        ? `<tr class="${item.is_read ? "" : "unread-row"}">
            <td>
                <button class="primary-button open-conversation-button" type="button"
                    data-conversation-id="${escapeHTML(conversationId(item))}">
                    Chat #${escapeHTML(conversationId(item))}
                </button>
                ${renderReadAction(item, true)}
            </td>
            <td>${escapeHTML(customerName(item))}</td>
            <td>${escapeHTML(item.latest_message || "No message")}</td>
            <td><span class="status ${escapeHTML(formatStatus(conversationStatus(item)))}">
                ${escapeHTML(statusLabel(conversationStatus(item)))}
            </span></td>
            <td>${escapeHTML(item.priority || "Normal")} ${newWorkBadge(item.is_new)}</td>
        </tr>`
        : `<tr>
            <td>
                <button class="primary-button open-conversation-button" type="button"
                    data-conversation-id="${escapeHTML(conversationId(item))}">
                    Chat
                </button>
            </td>
            <td>#${escapeHTML(conversationId(item))}</td>
            <td>${escapeHTML(customerName(item))}</td>
            <td>${escapeHTML(item.latest_message || "No message")}</td>
            <td><span class="status ${escapeHTML(formatStatus(conversationStatus(item)))}">
                ${escapeHTML(statusLabel(conversationStatus(item)))}
            </span></td>
        </tr>`
    ).join("");
}

let activeConversationId = null;
let conversationThreadRequestId = 0;

function renderConversationThread(messages) {
    const container = getElement("conversation-thread-messages");

    container.innerHTML = messages.length
        ? messages.map(message => `
            <article class="thread-message ${escapeHTML(message.sender_type)}">
                <div class="thread-message-meta">
                    <span>${escapeHTML(statusLabel(message.sender_type))}</span>
                    <time>${escapeHTML(formatDate(message.sent_at))}</time>
                </div>
                <div class="thread-message-text">${escapeHTML(message.message_text)}</div>
            </article>
        `).join("")
        : "<p>No messages in this conversation yet.</p>";

    container.scrollTop = container.scrollHeight;
}

async function openConversationThread(conversationIdValue) {
    navigateTo("conversations");

    activeConversationId = String(conversationIdValue);

    const requestId = ++conversationThreadRequestId;
    const backdrop = getElement("conversation-thread-panel");
    const dialog = backdrop.querySelector(".conversation-thread-modal");
    const messages = getElement("conversation-thread-messages");

    backdrop.hidden = false;
    document.body.classList.add("conversation-modal-open");

    messages.innerHTML = "<p>Loading conversation messages...</p>";

    getElement("agent-reply-feedback").hidden = true;
    getElement("agent-reply-message").focus();

    try {
        const result = await fetchAPI(
            `/conversations/${encodeURIComponent(activeConversationId)}/thread`
        );

        if (requestId !== conversationThreadRequestId) return;

        const item = conversations.find(
            conversation => String(conversationId(conversation)) === activeConversationId
        );

        getElement("conversation-thread-title").textContent =
            `Conversation #${activeConversationId}`;

        getElement("conversation-thread-subtitle").textContent =
            `${customerName(item || result.conversation)} · ${result.conversation.whatsapp_number || "WhatsApp"}`;

        renderConversationThread(result.messages || []);

        await markConversationRead(activeConversationId);

        let notice = getElement("conversation-ai-pause-notice");

        if (!notice) {
            notice = document.createElement("p");
            notice.id = "conversation-ai-pause-notice";
            notice.className = "thread-pause-notice";
            dialog.insertBefore(notice, getElement("agent-reply-form"));
        }

        notice.hidden = !result.aiPaused;

        notice.textContent = result.aiPaused
            ? "AI is paused for this thread after the agent reply. Customer messages received on a later day resume AI."
            : "";

    } catch (error) {
        if (requestId === conversationThreadRequestId) {
            messages.innerHTML = `<p class="form-feedback error">${escapeHTML(error.message)}</p>`;
        }
    }
}

async function sendAgentReply(event) {
    event.preventDefault();

    if (!activeConversationId) return;

    const form = event.currentTarget;
    const textarea = form.elements.namedItem("message");
    const button = getElement("send-agent-reply");

    button.disabled = true;

    showFeedback("agent-reply-feedback", "Sending reply...", "info");

    try {
        const sent = await fetchAPI(
            `/conversations/${encodeURIComponent(activeConversationId)}/replies`,
            {
                method: "POST",
                body: JSON.stringify({ message: textarea.value })
            }
        );

        textarea.value = "";

        showFeedback(
            "agent-reply-feedback",
            `Reply sent to customer${sent.delivery?.sid ? ` (${sent.delivery.sid})` : ""}.`,
            "success"
        );

        await openConversationThread(activeConversationId);

        showFeedback(
            "agent-reply-feedback",
            `Reply sent to customer${sent.delivery?.sid ? ` (${sent.delivery.sid})` : ""}.`,
            "success"
        );

    } catch (error) {
        showFeedback("agent-reply-feedback", error.message, "error");
    } finally {
        button.disabled = false;
    }
}

function getConversationPeriodRange(period, now = new Date()) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Nairobi",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(now);
    const part = type => Number(parts.find(item => item.type === type)?.value);
    const localToday = new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
    const eatOffset = 3 * 60 * 60 * 1000;
    let startDay = new Date(localToday);
    let endDay = new Date(localToday);

    if (period === "yesterday") {
        startDay.setUTCDate(startDay.getUTCDate() - 1);
    } else if (period === "weekly") {
        startDay.setUTCDate(startDay.getUTCDate() - ((startDay.getUTCDay() + 6) % 7));
    } else if (period === "monthly") {
        startDay.setUTCDate(1);
    }

    if (period === "yesterday") {
        endDay = new Date(localToday);
    }
    const start = new Date(startDay.getTime() + eatOffset);
    const end = period === "yesterday"
        ? new Date(endDay.getTime() + eatOffset)
        : new Date(now);
    return { start, end };
}

function conversationsForPeriod(period, now = new Date()) {
    if (period === "all") return conversations;

    const { start, end } = getConversationPeriodRange(period, now);

    return conversations.filter(item => {
        const raisedAt = new Date(item.started_at).getTime();

        return Number.isFinite(raisedAt) &&
            raisedAt >= start.getTime() &&
            raisedAt < end.getTime();
    });
}

const matchesReadFilter = (item, filter) =>
    filter === "all" ||
    (filter === "read" ? Boolean(item.is_read) : !item.is_read);

async function markConversationRead(conversationIdValue) {
    try {
        await fetchAPI(
            `/conversations/${encodeURIComponent(conversationIdValue)}/read`,
            { method: "POST" }
        );

        const id = String(conversationIdValue);

        conversations = conversations.map(item =>
            String(conversationId(item)) === id
                ? { ...item, is_read: true }
                : item
        );

        escalations = escalations.map(item =>
            String(item.conversation_id) === id
                ? { ...item, is_read: true }
                : item
        );

        const unreadConversations = conversations.filter(item => !item.is_read).length;

        getElement("conversation-nav-count").textContent = unreadConversations;
        getElement("conversation-nav-count").hidden = unreadConversations === 0;

        getElement("ticket-nav-count").textContent = unreadConversations;
        getElement("ticket-nav-count").hidden = unreadConversations === 0;

        const unreadEscalations = escalations.filter(item => !item.is_read).length;

        getElement("escalation-nav-count").textContent = unreadEscalations;
        getElement("escalation-nav-count").hidden = unreadEscalations === 0;

        renderConversationList();
        renderTickets(conversations, "all-ticket-table");
        renderEscalationRows();

        return true;

    } catch (error) {
        console.error("Unable to mark conversation as read:", error);
        return false;
    }
}

function renderConversationPeriodCounts() {
    for (const period of ["all", "today", "yesterday", "weekly", "monthly"]) {
        const count = document.getElementById(`conversation-count-${period}`);

        if (count) {
            count.textContent = conversationsForPeriod(period).length;
        }
    }
}

function renderConversationList() {
    const filtered = conversationsForPeriod(activeConversationPeriod)
        .filter(item => matchesReadFilter(item, conversationReadFilter));

    const tbody = getElement("conversation-table");

    const emptyMessage = currentUser?.role === "agent"
        ? "No conversations are available for this agent yet. New unassigned conversations appear here."
        : "No conversations in this period.";

    tbody.innerHTML = filtered.length
        ? filtered.map(item => `
            <tr class="${item.is_new ? "new-work-row" : ""} ${item.is_read ? "" : "unread-row"}">
                <td>
                    <button class="secondary-button open-conversation-button" type="button"
                        data-conversation-id="${escapeHTML(conversationId(item))}">
                        View
                    </button>
                    ${renderReadAction(item, true)}
                </td>
                <td>#${escapeHTML(conversationId(item))}</td>
                <td>${escapeHTML(customerName(item))}</td>
                <td>${escapeHTML(item.latest_message || "No message")}</td>
                <td>${escapeHTML(item.channel || "WhatsApp")}</td>
                <td>${escapeHTML(statusLabel(conversationStatus(item)))}</td>
                <td>${escapeHTML(formatDate(item.started_at))}</td>
                <td>${newWorkBadge(item.is_new)}</td>
            </tr>
        `).join("")
        : `<tr><td colspan="8">${escapeHTML(emptyMessage)}</td></tr>`;
}

async function loadConversations() {
    const data = await fetchTableData("/conversations", [
        { tableId: "ticket-table", columns: 5 },
        { tableId: "all-ticket-table", columns: 5 },
        { tableId: "conversation-table", columns: 8 }
    ], "conversations");
    if (!data) return;

    conversations = data.conversations || [];

    renderTickets(conversations.slice(0, 4), "ticket-table");
    renderTickets(conversations, "all-ticket-table");
    renderConversationPeriodCounts();

    const unreadConversations = conversations.filter(item => !item.is_read);

    getElement("conversation-nav-count").textContent = unreadConversations.length;
    getElement("conversation-nav-count").hidden = unreadConversations.length === 0;

    getElement("ticket-nav-count").textContent = unreadConversations.length;
    getElement("ticket-nav-count").hidden = unreadConversations.length === 0;

    const freshConversations = conversations.filter(item => item.is_new);

    getElement("new-conversation-nav-count").textContent = freshConversations.length;
    getElement("new-conversation-nav-count").hidden = !freshConversations.length;

    renderConversationList();

    const activity = getElement("activity-list");

    const recent = [...conversations]
        .sort((a, b) =>
            new Date(b.latest_message_time || b.started_at || 0) -
            new Date(a.latest_message_time || a.started_at || 0)
        )
        .slice(0, 5);

    activity.innerHTML = recent.length
        ? recent.map(item => `
            <div class="activity-item">
                <div class="activity-details">
                    <strong>${escapeHTML(customerName(item))}</strong>
                    <p>${escapeHTML(item.latest_message || "Conversation created")}</p>
                    <small>${escapeHTML(formatDate(item.latest_message_time || item.started_at))}</small>
                </div>
            </div>
        `).join("")
        : "<p>No recent activity.</p>";
}

/* =========================================================
   ESCALATIONS
========================================================= */

function renderEscalationRows() {
    const filteredEscalations = escalations.filter(
        item => matchesReadFilter(item, escalationReadFilter)
    );

    const isAdmin = currentUser?.role === "admin";

    getElement("escalation-table").innerHTML = filteredEscalations.length
        ? filteredEscalations.map(item => `
            <tr class="${item.is_new ? "new-work-row" : ""}">
                <td class="escalation-action-cell">
                    <button class="primary-button escalation-conversation-button"
                        type="button"
                        data-conversation-id="${escapeHTML(item.conversation_id)}">
                        View &amp; Reply
                    </button>
                </td>
                <td>#${escapeHTML(item.escalation_id || item.id || "N/A")}</td>
                <td>${escapeHTML(customerName(item))}</td>
                <td>${escapeHTML(item.escalation_reason || "Not specified")}</td>
                <td>${escapeHTML(item.priority || "Normal")}</td>
                <td>${escapeHTML(item.assigned_agent || "Unassigned")}</td>
                <td>${escapeHTML(statusLabel(item.case_status || item.status))}</td>
                <td>${escapeHTML(formatDate(item.created_at))}</td>
                <td>${newWorkBadge(item.is_new)}</td>
                <td>
                    <span class="read-state ${item.is_read ? "read" : "unread"}">
                        ${item.is_read ? "Read" : "Unread"}
                    </span>
                </td>
                ${isAdmin ? `
                    <td>
                        <button class="secondary-button assign-escalation-button"
                            type="button"
                            data-escalation-id="${escapeHTML(item.escalation_id)}"
                            data-assigned-agent="${escapeHTML(item.assigned_agent || "")}">
                            Assign
                        </button>
                    </td>
                ` : ""}
            </tr>
        `).join("")
        : `<tr><td colspan="${isAdmin ? 11 : 10}">No escalations found.</td></tr>`;
}

async function loadEscalations() {
    const data = await fetchTableData("/escalations", [
        { tableId: "escalation-table", columns: currentUser?.role === "admin" ? 11 : 10 }
    ], "escalations");
    if (!data) return;

    escalations = data.escalations || [];

    const unreadEscalations = escalations.filter(item => !item.is_read);

    getElement("escalation-nav-count").textContent = unreadEscalations.length;
    getElement("escalation-nav-count").hidden = unreadEscalations.length === 0;

    const freshEscalations = escalations.filter(item => item.is_new);

    getElement("new-escalation-nav-count").textContent = freshEscalations.length;
    getElement("new-escalation-nav-count").hidden = !freshEscalations.length;

    renderEscalationRows();
}

/* =========================================================
   CUSTOMERS
========================================================= */

async function loadCustomers() {
    const data = await fetchTableData("/customers", [
        { tableId: "customer-table", columns: 6 }
    ], currentUser?.role === "admin" ? "adminCustomers" : "customers");
    if (!data) return;

    customers = data.customers || [];

    getElement("customer-table").innerHTML = customers.length
        ? customers.map(item => `
            <tr>
                <td>#${escapeHTML(item.id || item.customer_id || "N/A")}</td>
                <td>${escapeHTML(customerName(item))}</td>
                <td>${escapeHTML(item.whatsapp_number || "N/A")}</td>
                <td>${escapeHTML(item.preferred_language || "Not specified")}</td>
                <td>${escapeHTML(item.total_conversations ?? item.conversation_count ?? 0)}</td>
                <td>${escapeHTML(formatDate(item.created_at))}</td>
            </tr>
        `).join("")
        : '<tr><td colspan="6">No customers found.</td></tr>';
}

/* =========================================================
   PRODUCT IMAGE PREVIEW
========================================================= */

function clearProductImagePreview() {
    const preview = getElement("product-image-preview");
    const selectionStatus = getElement("product-image-selection-status");
    const container = getElement("product-image-preview-container");
    const fileInput = getElement("product-image-input");

    if (fileInput) {
        fileInput.value = "";
    }

    if (preview) {
        preview.removeAttribute("href");
        preview.textContent = "";
        preview.hidden = true;
    }

    if (selectionStatus) {
        selectionStatus.textContent = "";
        selectionStatus.hidden = true;
    }

    if (container) {
        container.hidden = true;
    }
}

function showProductImagePreview(imageUrl) {
    const preview = getElement("product-image-preview");
    const selectionStatus = getElement("product-image-selection-status");
    const container = getElement("product-image-preview-container");

    if (!preview || !selectionStatus || !container || !imageUrl) return;

    preview.href = imageUrl;
    preview.textContent = imageUrl;
    preview.hidden = false;
    selectionStatus.hidden = true;
    container.hidden = false;
}

function showProductImageSelection(fileName) {
    const preview = getElement("product-image-preview");
    const selectionStatus = getElement("product-image-selection-status");
    const container = getElement("product-image-preview-container");

    if (!preview || !selectionStatus || !container) return;

    preview.removeAttribute("href");
    preview.textContent = "";
    preview.hidden = true;
    selectionStatus.textContent = `Selected file: ${fileName}`;
    selectionStatus.hidden = false;
    container.hidden = false;
}

function handleProductImageChange(event) {
    const file = event.target.files?.[0];

    if (!file) {
        if (currentProductImageUrl) {
            showProductImagePreview(currentProductImageUrl);
        } else {
            clearProductImagePreview();
        }

        return;
    }

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif"
    ];

    if (!allowedTypes.includes(file.type)) {
        event.target.value = "";

        showFeedback(
            "product-feedback",
            "Please select a JPEG, PNG, WebP or GIF image.",
            "error"
        );

        if (currentProductImageUrl) {
            showProductImagePreview(currentProductImageUrl);
        } else {
            clearProductImagePreview();
        }

        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        event.target.value = "";

        showFeedback(
            "product-feedback",
            "Image is too large. Maximum allowed size is 5 MB.",
            "error"
        );

        if (currentProductImageUrl) {
            showProductImagePreview(currentProductImageUrl);
        } else {
            clearProductImagePreview();
        }

        return;
    }

    showProductImageSelection(file.name);
}

/* =========================================================
   PRODUCTS
========================================================= */

async function loadProducts() {
    const data = await fetchTableData("/products", [
        { tableId: "product-table", columns: 8 }
    ], "products");
    if (!data) return;

    products = data.products || [];

    renderProducts();

    const guideSelect = getElement("guide-product-select");

    if (guideSelect) {
        const selected = guideSelect.value;

        guideSelect.innerHTML =
            '<option value="">Choose product</option>' +
            products.map(product => `
                <option value="${escapeHTML(product.id)}">
                    ${escapeHTML(product.product_name)}
                    ${product.model_number ? ` (${escapeHTML(product.model_number)})` : ""}
                </option>
            `).join("");

        if (products.some(product => String(product.id) === selected)) {
            guideSelect.value = selected;
        }
    }
}

/*
 * UPDATED:
 * Displays the Cloudinary URL as text instead of an image thumbnail.
 * Clicking the URL opens the Cloudinary asset in a new tab.
 */
function renderProducts(rows = products) {
    const body = getElement("product-table");

    if (!body) return;

    if (!rows.length) {
        body.innerHTML = '<tr><td colspan="8">No products found.</td></tr>';
        return;
    }

    body.innerHTML = rows.map(item => `
        <tr>
            <td>#${escapeHTML(item.id)}</td>

            <td class="product-url-cell">
                ${
                    item.image_url
                        ? `
                            <a
                                href="${escapeHTML(item.image_url)}"
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Open image on Cloudinary"
                            >
                                ${escapeHTML(item.image_url)}
                            </a>
                        `
                        : '<span class="no-product-image">No image uploaded</span>'
                }
            </td>

            <td>${escapeHTML(item.product_name || "N/A")}</td>
            <td>${escapeHTML(item.model_number || "N/A")}</td>
            <td>${escapeHTML(item.category_name || "N/A")}</td>
            <td>${escapeHTML(item.product_series || "N/A")}</td>

            <td class="product-description-cell">
                ${escapeHTML(item.description || "No description")}
            </td>

            <td>
                <button
                    class="secondary-button edit-product-button"
                    type="button"
                    data-product-id="${escapeHTML(item.id)}">
                    Edit
                </button>
            </td>
        </tr>
    `).join("");
}

async function loadProductCategories() {
    const data = await fetchAPI("/product-categories");

    getElement("product-form")
        .elements
        .namedItem("category_id")
        .innerHTML =
            '<option value="">Select category</option>' +
            data.categories.map(category => `
                <option value="${escapeHTML(category.id)}">
                    ${escapeHTML(category.category_name)}
                </option>
            `).join("");
}

/* ---------- Forgot / reset password ---------- */

let resetCodeSent = false;

function showForgotPassword(show) {
    getElement("sign-in-form").hidden = show;
    getElement("forgot-password-form").hidden = !show;

    if (show) {
        resetCodeSent = false;
        getElement("forgot-password-form").reset();
        getElement("forgot-step-2").hidden = true;
        getElement("forgot-username").readOnly = false;
        getElement("forgot-submit").textContent = "Send reset code";
        showFeedback("forgot-feedback", "", "info");
        getElement("forgot-username").focus();
    }
}

async function handleForgotPassword(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const button = getElement("forgot-submit");
    const username = form.elements.namedItem("username").value.trim();

    try {
        button.disabled = true;

        if (!resetCodeSent) {
            const result = await fetchAuth("/forgot-password", {
                method: "POST",
                body: JSON.stringify({ username })
            });

            resetCodeSent = true;
            getElement("forgot-step-2").hidden = false;
            form.elements.namedItem("username").readOnly = true;
            button.textContent = "Reset password";
            showFeedback("forgot-feedback", result.message, "success");
            form.elements.namedItem("code").focus();
            return;
        }

        const newPassword = form.elements.namedItem("newPassword").value;

        if (newPassword !== form.elements.namedItem("confirmPassword").value) {
            showFeedback("forgot-feedback", "Passwords do not match.", "error");
            return;
        }

        const result = await fetchAuth("/reset-password", {
            method: "POST",
            body: JSON.stringify({
                username,
                code: form.elements.namedItem("code").value.trim(),
                newPassword
            })
        });

        showForgotPassword(false);
        showFeedback("sign-in-feedback", result.message, "success");

    } catch (error) {
        showFeedback("forgot-feedback", error.message, "error");
    } finally {
        button.disabled = false;
    }
}

function initForgotPassword() {
    getElement("forgot-password-link").addEventListener("click", event => {
        event.preventDefault();
        showForgotPassword(true);
    });

    getElement("back-to-sign-in-link").addEventListener("click", event => {
        event.preventDefault();
        showForgotPassword(false);
    });

    getElement("forgot-password-form").addEventListener("submit", handleForgotPassword);
}

/* ---------- Product series dropdown ---------- */

const NEW_SERIES_VALUE = "__new_series__";
let sessionSeries = [];

function getExistingSeries() {
    const seen = new Map();

    for (const name of [...products.map(p => p.product_series), ...sessionSeries]) {
        const clean = String(name || "").trim();
        if (clean && !seen.has(clean.toLowerCase())) seen.set(clean.toLowerCase(), clean);
    }

    return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

function refreshSeriesOptions(selected = "") {
    const select = getElement("product-series-select");
    if (!select) return;

    const list = getExistingSeries();
    const current = String(selected || "").trim();

    if (current && !list.some(s => s.toLowerCase() === current.toLowerCase())) {
        list.push(current);
    }

    select.innerHTML =
        '<option value="">Select product series</option>' +
        list.map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join("") +
        `<option value="${NEW_SERIES_VALUE}">+ Create new series (admin password)</option>`;

    select.value = list.find(s => s.toLowerCase() === current.toLowerCase()) || "";
}

// Small modal that asks for text; password mode masks the input.
function askDialog({ title, label, type = "text", okText = "Continue", error = "" }) {
    return new Promise(resolve => {
        const dialog = document.createElement("dialog");
        dialog.innerHTML = `
            <form method="dialog" style="display:grid;gap:12px;min-width:280px">
                <h4 style="margin:0">${escapeHTML(title)}</h4>
                <label>${escapeHTML(label)}
                    <input name="value" type="${type}" autocomplete="off" required maxlength="120">
                </label>
                <p class="form-feedback error" ${error ? "" : "hidden"}>${escapeHTML(error)}</p>
                <div style="display:flex;gap:8px;justify-content:flex-end">
                    <button type="button" data-cancel>Cancel</button>
                    <button type="submit">${escapeHTML(okText)}</button>
                </div>
            </form>`;
        document.body.appendChild(dialog);

        const finish = value => {
            dialog.close();
            dialog.remove();
            resolve(value);
        };

        dialog.querySelector("[data-cancel]").addEventListener("click", () => finish(null));
        dialog.addEventListener("cancel", event => { event.preventDefault(); finish(null); });
        dialog.querySelector("form").addEventListener("submit", event => {
            event.preventDefault();
            finish(dialog.querySelector("input").value.trim());
        });

        dialog.showModal();
        dialog.querySelector("input").focus();
    });
}

async function handleSeriesChange(event) {
    const select = event.currentTarget;
    const tokenField = getElement("series-auth-token");

    if (select.value !== NEW_SERIES_VALUE) return;

    const previous = select.dataset.previous || "";
    select.value = previous;

    // 1. Ask for the admin password and verify it on the server.
    let password = await askDialog({
        title: "Admin confirmation",
        label: "Enter admin password to create a new series",
        type: "password",
        okText: "Verify"
    });

    let token = null;

    while (password) {
        try {
            const result = await fetchAPI("/product-series/verify-admin", {
                method: "POST",
                body: JSON.stringify({ password })
            });
            token = result.token;
            break;
        } catch (error) {
            password = await askDialog({
                title: "Admin confirmation",
                label: "Enter admin password to create a new series",
                type: "password",
                okText: "Verify",
                error: error.message
            });
        }
    }

    if (!token) return;

    // 2. Ask for the new series name.
    const name = await askDialog({
        title: "New product series",
        label: "Series name",
        okText: "Create"
    });

    if (!name) return;

    sessionSeries.push(name);
    tokenField.value = token;
    refreshSeriesOptions(name);
    select.dataset.previous = select.value;
}

function openProductForm(product = null) {
    const form = getElement("product-form");

    editingProductId = product ? String(product.id) : null;

    clearProductImagePreview();

    currentProductImageUrl = product?.image_url || null;

    getElement("product-admin-panel").hidden = false;
    form.hidden = false;

    getElement("product-form-title").textContent =
        product ? "Edit Product" : "Add Product";

    getElement("series-auth-token").value = "";
    refreshSeriesOptions(product?.product_series);

    for (const field of [
        "product_name",
        "category_id",
        "model_number",
        "product_series",
        "description"
    ]) {
        form.elements.namedItem(field).value = product?.[field] || "";
    }

    if (currentProductImageUrl) {
        showProductImagePreview(currentProductImageUrl);
    }

    getElement("product-series-select").dataset.previous =
        getElement("product-series-select").value;

    form.elements.namedItem("product_name").focus();
}

async function saveProduct(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const submitButton = form.querySelector('[type="submit"]');

    const formData = new FormData(form);

    try {
        submitButton.disabled = true;
        submitButton.textContent = "Saving...";

        const result = await fetchAPI(
            editingProductId
                ? `/products/${encodeURIComponent(editingProductId)}`
                : "/products",
            {
                method: editingProductId ? "PUT" : "POST",
                body: formData
            }
        );

        showFeedback(
            "product-feedback",
            result.message || "Product saved successfully.",
            "success"
        );

        await loadProducts();

        form.reset();
        clearProductImagePreview();

        currentProductImageUrl = null;
        editingProductId = null;

        getElement("product-form-title").textContent = "Add Product";
        getElement("product-form").hidden = true;
        getElement("product-admin-panel").hidden = true;

    } catch (error) {
        showFeedback("product-feedback", error.message, "error");
    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Save Product";
    }
}

function clearSelectedProductImage() {
    const fileInput = getElement("product-image-input");

    if (fileInput) {
        fileInput.value = "";
    }

    if (currentProductImageUrl) {
        showProductImagePreview(currentProductImageUrl);
    } else {
        clearProductImagePreview();
    }
}

/* =========================================================
   TROUBLESHOOTING GUIDES
========================================================= */

async function loadProductGuides() {
    const productId = getElement("guide-product-select").value;
    const body = getElement("guide-table");

    getElement("add-guide-button").disabled = !productId;

    if (!productId) {
        body.innerHTML = '<tr><td colspan="4">Choose a product to see its guides.</td></tr>';
        return;
    }

    body.innerHTML = '<tr><td colspan="4">Loading guides...</td></tr>';

    try {
        const result = await fetchAdmin(
            `/troubleshooting-guides?product_id=${encodeURIComponent(productId)}`
        );

        body.innerHTML = result.guides.length
            ? result.guides.map(guide => `
                <tr>
                    <td>${escapeHTML(guide.issue_title)}</td>
                    <td>${escapeHTML(statusLabel(guide.approval_status || "pending"))}</td>
                    <td class="product-description-cell">
                        ${escapeHTML(guide.troubleshooting_steps)}
                    </td>
                    <td>
                        <button class="secondary-button edit-guide-button"
                            type="button" data-guide-id="${escapeHTML(guide.id)}">
                            Edit
                        </button>
                        <button class="secondary-button delete-guide-button"
                            type="button" data-guide-id="${escapeHTML(guide.id)}">
                            Delete
                        </button>
                    </td>
                </tr>
            `).join("")
            : '<tr><td colspan="4">No guides for this product yet.</td></tr>';

    } catch (error) {
        body.innerHTML = `<tr><td colspan="4">${escapeHTML(error.message)}</td></tr>`;
    }
}

function openGuideForm(guide = null) {
    const form = getElement("guide-form");

    form.reset();
    form.hidden = false;

    form.elements.namedItem("guide_id").value = guide?.id || "";
    form.elements.namedItem("issue_title").value = guide?.issue_title || "";
    form.elements.namedItem("issue_description").value = guide?.issue_description || "";
    form.elements.namedItem("troubleshooting_steps").value = guide?.troubleshooting_steps || "";
    form.elements.namedItem("approval_status").value = guide?.approval_status || "pending";

    form.elements.namedItem("issue_title").focus();
}

async function saveTroubleshootingGuide(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));

    const guideId = values.guide_id;
    delete values.guide_id;

    values.product_id = Number(getElement("guide-product-select").value);

    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;

    try {
        const result = await fetchAdmin(
            guideId
                ? `/troubleshooting-guides/${encodeURIComponent(guideId)}`
                : "/troubleshooting-guides",
            {
                method: guideId ? "PUT" : "POST",
                body: JSON.stringify(values)
            }
        );

        showFeedback("guide-feedback", result.message, "success");

        form.reset();
        form.hidden = true;

        await loadProductGuides();

    } catch (error) {
        showFeedback("guide-feedback", error.message, "error");
    } finally {
        submit.disabled = false;
    }
}

async function handleGuideTableClick(event) {
    const editButton = event.target.closest(".edit-guide-button");
    const deleteButton = event.target.closest(".delete-guide-button");

    if (!editButton && !deleteButton) return;

    const guideId = (editButton || deleteButton).dataset.guideId;

    try {
        const result = await fetchAdmin(
            `/troubleshooting-guides?product_id=${encodeURIComponent(getElement("guide-product-select").value)}`
        );

        const guide = result.guides.find(item => String(item.id) === guideId);

        if (!guide) {
            throw new Error("Troubleshooting guide was not found.");
        }

        if (editButton) {
            return openGuideForm(guide);
        }

        if (!window.confirm(`Delete the troubleshooting guide "${guide.issue_title}"?`)) {
            return;
        }

        await fetchAdmin(
            `/troubleshooting-guides/${encodeURIComponent(guideId)}`,
            { method: "DELETE" }
        );

        showFeedback("guide-feedback", "Troubleshooting guide deleted.", "success");

        await loadProductGuides();

    } catch (error) {
        showFeedback("guide-feedback", error.message, "error");
    }
}

/* =========================================================
   ASSIGNMENTS
========================================================= */

let assignments = [];
let escalationToAssignId = null;

async function loadAssignments() {
    const data = await fetchTableData("/assignments", [
        { tableId: "assignments-table", columns: 7 }
    ], "assignments");
    if (!data) return;

    assignments = data.assignments || [];

    const badge = getElement("assignments-nav-count");

    badge.textContent = assignments.length;
    badge.hidden = assignments.length === 0;

    renderAssignmentsTable("assignments-table", assignments, false);
}

async function loadAdminAssignments() {
    const data = await fetchTableData("/assignments/all", [
        { tableId: "admin-assignments-table", columns: 8 }
    ], "adminAssignments", fetchAdmin);
    if (!data) return;

    renderAssignmentsTable("admin-assignments-table", data.assignments || [], true);
}

function closeAssignmentModal() {
    getElement("assign-agent-modal").hidden = true;
    escalationToAssignId = null;
}

function showAssignmentResult(success, message) {
    getElement("assignment-result-title").textContent =
        success ? "Assignment successful" : "Assignment failed";

    getElement("assignment-result-icon").textContent = success ? "\u2713" : "\u2717";
    getElement("assignment-result-message").textContent = message;

    getElement("assignment-result-modal").dataset.result =
        success ? "success" : "error";

    getElement("assignment-result-modal").hidden = false;
    getElement("close-assignment-result-button").focus();
}

function closeAssignmentResult() {
    getElement("assignment-result-modal").hidden = true;
}

function renderAssignmentsTable(tableId, rows, includeAgent) {
    const body = getElement(tableId);
    const columnCount = includeAgent ? 8 : 7;

    body.innerHTML = rows.length
        ? rows.map(item => `
            <tr>
                <td>
                    <button class="secondary-button open-conversation-button"
                        type="button"
                        data-conversation-id="${escapeHTML(item.conversation_id)}">
                        View &amp; Reply
                    </button>
                </td>
                <td>#${escapeHTML(item.escalation_id)}</td>
                <td>${escapeHTML(customerName(item))}</td>
                <td>${escapeHTML(item.escalation_reason || "Not specified")}</td>
                <td>${escapeHTML(item.priority || "Normal")}</td>
                ${includeAgent ? `<td>${escapeHTML(item.assigned_agent || "Unassigned")}</td>` : ""}
                <td>${escapeHTML(statusLabel(item.case_status))}</td>
                <td>${escapeHTML(formatDate(item.created_at))}</td>
            </tr>
        `).join("")
        : `<tr><td colspan="${columnCount}">
            ${includeAgent ? "No escalation assignments found." : "No tickets are assigned to you."}
        </td></tr>`;
}

async function assignEscalationToAgent(button) {
    try {
        const result = await fetchAuth("/agents");

        const agents = (result.agents || []).filter(agent => agent.is_active);

        if (!agents.length) {
            showAssignmentResult(false, "There are no active agents to assign.");
            return;
        }

        escalationToAssignId = button.dataset.escalationId;

        const select = getElement("assign-agent-select");

        select.innerHTML =
            '<option value="">Choose an active agent</option>' +
            agents.map(agent => `
                <option value="${escapeHTML(agent.id)}">
                    ${escapeHTML(agent.username)} ·
                    ${escapeHTML(agent.first_name)} ${escapeHTML(agent.last_name)}
                </option>
            `).join("");

        const assigned = agents.find(
            agent => agent.username === button.dataset.assignedAgent
        );

        if (assigned) {
            select.value = String(assigned.id);
        }

        getElement("assign-agent-ticket-label").textContent =
            `Escalation #${escalationToAssignId}`;

        getElement("assign-agent-modal").hidden = false;
        select.focus();

    } catch (error) {
        showAssignmentResult(false, error.message);
    }
}

async function confirmEscalationAssignment() {
    const agentId = Number(getElement("assign-agent-select").value);

    if (!escalationToAssignId || !Number.isInteger(agentId) || agentId < 1) {
        closeAssignmentModal();
        showAssignmentResult(false, "Select an active agent before assigning this ticket.");
        return;
    }

    const button = getElement("confirm-assignment-button");
    button.disabled = true;

    try {
        const result = await fetchAPI(
            `/escalations/${encodeURIComponent(escalationToAssignId)}/assign`,
            {
                method: "POST",
                body: JSON.stringify({ agent_id: agentId })
            }
        );

        closeAssignmentModal();

        showAssignmentResult(
            true,
            result.message || "The ticket was assigned."
        );

        Promise.allSettled([
            loadEscalations(),
            loadAdminAssignments()
        ]).then(results => {
            results
                .filter(item => item.status === "rejected")
                .forEach(item => console.error(
                    "Assignment saved, but a list refresh failed:",
                    item.reason
                ));
        });

    } catch (error) {
        closeAssignmentModal();
        showAssignmentResult(false, error.message);
    } finally {
        button.disabled = false;
    }
}

/* =========================================================
   AGENT MANAGEMENT
========================================================= */

let editingAgentId = null;
let managedAgents = [];

function openAgentForm(agent = null) {
    const form = getElement("agent-form");
    editingAgentId = agent ? String(agent.id) : null;
    form.reset();
    form.elements.namedItem("first_name").value = agent?.first_name || "";
    form.elements.namedItem("last_name").value = agent?.last_name || "";
    form.elements.namedItem("email").value = agent?.email || "";
    form.elements.namedItem("username").value = agent?.username || "";
    const password = form.elements.namedItem("password");
    password.required = !agent;
    password.disabled = Boolean(agent);
    getElement("agent-form-title").textContent = agent ? "Edit Agent" : "Create agent account";
    getElement("agent-submit-button").textContent = agent ? "Save Changes" : "Create Agent";
    getElement("agent-form-panel").hidden = false;
    form.elements.namedItem("first_name").focus();
}

async function loadAgents() {
    const data = await fetchTableData("/agents", [
        { tableId: "agent-table", columns: 9 }
    ], "agents", fetchAuth);
    if (!data) return;
    managedAgents = data.agents || [];

    getElement("agent-table").innerHTML = managedAgents.length
        ? managedAgents.map(agent => `
            <tr>
                <td>${escapeHTML(agent.first_name)}</td>
                <td>${escapeHTML(agent.last_name)}</td>
                <td>${escapeHTML(agent.email || "N/A")}</td>
                <td>${escapeHTML(agent.username)}</td>
                <td>${agent.is_active ? "Active" : "Disabled"}</td>
                <td>${escapeHTML(statusLabel(agent.availability_status || "offline"))}</td>
                <td>${escapeHTML(formatDate(agent.last_login_at))}</td>
                <td>${escapeHTML(formatDate(agent.created_at))}</td>
                <td>
                    <button class="secondary-button edit-agent-button"
                        type="button" data-agent-id="${escapeHTML(agent.id)}">
                        Edit
                    </button>
                    <button class="secondary-button agent-status-toggle"
                        type="button"
                        data-agent-id="${escapeHTML(agent.id)}"
                        data-active="${agent.is_active}">
                        ${agent.is_active ? "Disable" : "Enable"}
                    </button>
                </td>
            </tr>
        `).join("")
        : '<tr><td colspan="9">No agents have been created.</td></tr>';
}

async function setAgentStatus(button) {
    const agentId = button.dataset.agentId;
    const isActive = button.dataset.active !== "true";

    button.disabled = true;

    try {
        const result = await fetchAdmin(
            `/agents/${encodeURIComponent(agentId)}/status`,
            {
                method: "PATCH",
                body: JSON.stringify({ is_active: isActive })
            }
        );

        showFeedback("agent-feedback", result.message, "success");
        await loadAgents();

    } catch (error) {
        showFeedback("agent-feedback", error.message, "error");
    } finally {
        button.disabled = false;
    }
}

async function createAgent(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    const values = Object.fromEntries(new FormData(form));
    delete values.password;
    const editing = Boolean(editingAgentId);

    submit.disabled = true;

    try {
        const result = await fetchAuth(
            editing ? `/agents/${encodeURIComponent(editingAgentId)}` : "/agents",
            {
                method: editing ? "PUT" : "POST",
                body: JSON.stringify(editing ? values : { ...values, password: form.elements.namedItem("password").value })
            }
        );

        form.reset();
        editingAgentId = null;
        form.elements.namedItem("password").disabled = false;
        form.elements.namedItem("password").required = true;
        getElement("agent-form-panel").hidden = true;
        getElement("agent-form-title").textContent = "Create agent account";
        submit.textContent = "Create Agent";

        showFeedback("agent-feedback", result.message, "success");

        await loadAgents();

    } catch (error) {
        showFeedback("agent-feedback", error.message, "error");
    } finally {
        submit.disabled = false;
    }
}

/* =========================================================
   ADMIN LOGS AND REPORTS
========================================================= */

async function loadAdminLogs() {
    const body = getElement("logs-table");

    body.innerHTML = '<tr><td colspan="4">Loading logs...</td></tr>';

    try {
        const result = await fetchAdmin("/logs?limit=200");

        body.innerHTML = result.logs.length
            ? result.logs.map(log => `
                <tr>
                    <td>${escapeHTML(formatDate(log.created_at))}</td>
                    <td>${escapeHTML(log.actor_username)}</td>
                    <td>${escapeHTML(log.action)}</td>
                    <td class="product-description-cell">
                        ${escapeHTML(JSON.stringify(log.details || {}))}
                    </td>
                </tr>
            `).join("")
            : '<tr><td colspan="4">No admin activity has been logged.</td></tr>';

    } catch (error) {
        body.innerHTML = `<tr><td class="load-error-cell" colspan="4">${escapeHTML(error.message)} <button class="secondary-button retry-load-button" type="button" data-retry-load="logs">Retry</button></td></tr>`;
    }
}

async function loadTicketReportSummary() {
    const period = getElement("ticket-report-period").value;
    const summary = getElement("ticket-report-summary");

    summary.textContent = "Loading ticket count...";

    try {
        const response = await fetch(
            `${ADMIN_BASE_URL}/reports/tickets?period=${encodeURIComponent(period)}`,
            { credentials: "include" }
        );

        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(
                data.message || `Ticket count request failed (${response.status}).`
            );
        }

        const count = Number(response.headers.get("X-Ticket-Count") || 0);
        const start = response.headers.get("X-Report-Start");
        const end = response.headers.get("X-Report-End");

        const startLabel = start ? new Date(start).toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi" }) : "";
        const endLabel = end
            ? new Date(new Date(end).getTime() - 1).toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi" })
            : "";

        summary.textContent =
            `${count} ticket${count === 1 ? "" : "s"} raised ` +
            `${period === "daily" ? "today" : `this ${period.replace("ly", "")}`} ` +
            `(${startLabel}${startLabel === endLabel ? "" : ` – ${endLabel}`}).`;

    } catch (error) {
        summary.innerHTML = `${escapeHTML(error.message)} <button class="secondary-button retry-load-button" type="button" data-retry-load="ticketReport">Retry</button>`;
    }
}

async function downloadTicketReport() {
    const period = getElement("ticket-report-period").value;
    const button = getElement("download-ticket-report");

    button.disabled = true;

    showFeedback(
        "report-feedback",
        `Preparing ${period} ticket report...`,
        "info"
    );

    try {
        const response = await fetch(
            `${ADMIN_BASE_URL}/reports/tickets?period=${encodeURIComponent(period)}`,
            { credentials: "include" }
        );

        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(
                data.message || `Ticket report download failed (${response.status}).`
            );
        }

        const count = Number(response.headers.get("X-Ticket-Count") || 0);
        const blob = await response.blob();

        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);

        link.download =
            response.headers.get("Content-Disposition")
                ?.match(/filename="?([^";]+)"?/)?.[1] ||
            `dicss-tickets-${period}.csv`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        URL.revokeObjectURL(link.href);

        showFeedback(
            "report-feedback",
            `Downloaded ${period} ticket report (${count} tickets).`,
            "success"
        );

    } catch (error) {
        showFeedback("report-feedback", error.message, "error");
    } finally {
        button.disabled = false;
    }
}

async function downloadReport(type) {
    showFeedback("report-feedback", `Preparing ${type} report...`, "info");

    try {
        const response = await fetch(
            `${ADMIN_BASE_URL}/reports/${encodeURIComponent(type)}`,
            { credentials: "include" }
        );

        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(
                data.message || `Report download failed (${response.status}).`
            );
        }

        const blob = await response.blob();

        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `dicss-${type}-report.csv`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        URL.revokeObjectURL(link.href);

        showFeedback(
            "report-feedback",
            `${type} CSV report downloaded.`,
            "success"
        );

    } catch (error) {
        showFeedback("report-feedback", error.message, "error");
    }
}

/* =========================================================
   SETTINGS
========================================================= */

async function changeAdminPassword(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));

    if (fields.new_password !== fields.confirm_password) {
        return showFeedback(
            "password-feedback",
            "New password and confirmation do not match.",
            "error"
        );
    }

    try {
        const result = await fetchAdmin("/password", {
            method: "POST",
            body: JSON.stringify({
                current_password: fields.current_password,
                new_password: fields.new_password
            })
        });

        form.reset();

        showFeedback("password-feedback", result.message, "success");

    } catch (error) {
        showFeedback("password-feedback", error.message, "error");
    }
}

/* =========================================================
   NAVIGATION
========================================================= */

const pageTitles = {
    dashboard: "Dashboard",
    conversations: "Conversations",
    tickets: "All Tickets",
    escalations: "Escalations",
    assignments: "My Assignments",
    "admin-assignments": "Escalation Assignments",
    customers: "Customers",
    products: "Products",
    agents: "Agent Management",
    reports: "Reports",
    logs: "Logs",
    settings: "Settings"
};

if ("scrollRestoration" in history) {
    history.scrollRestoration = "manual";
}

function closeMobileNavigation() {
    getElement("workspace-sidebar").classList.remove("mobile-open");
    getElement("mobile-nav-toggle").setAttribute("aria-expanded", "false");
    getElement("mobile-nav-toggle").setAttribute("aria-label", "Open navigation");
}

function navigateTo(pageId) {
    const page = getElement(pageId);

    if (!page ||
        (page.classList.contains("admin-only") && currentUser?.role !== "admin")) {
        return;
    }

    document.querySelectorAll(".page").forEach(item => {
        item.classList.toggle("active", item === page);
    });

    document.querySelectorAll(".nav-item").forEach(item => {
        item.classList.toggle("active", item.dataset.page === pageId);
    });

    const resetPageScroll = () => {
        getElement("page-content").scrollTop = 0;
    };

    resetPageScroll();
    requestAnimationFrame(resetPageScroll);

    getElement("page-title").textContent = pageTitles[pageId] || "Dashboard";
    getElement("page-name").textContent = pageTitles[pageId] || "Dashboard";
    closeMobileNavigation();

    if (pageId === "assignments" && currentUser?.role === "agent") {
        loadAssignments();
    }

    if (pageId === "admin-assignments" && currentUser?.role === "admin") {
        loadAdminAssignments();
    }

    if (pageId === "logs" && currentUser?.role === "admin") {
        loadAdminLogs();
    }

    if (pageId === "reports" && currentUser?.role === "admin") {
        loadTicketReportSummary();
    }
}

/* =========================================================
   DASHBOARD COUNTS
========================================================= */

async function loadNewWorkCounts() {
    if (currentUser?.role !== "agent") return;

    try {
        const data = await fetchAPI("/stats");
        const stats = data.stats || {};

        const online = currentUser.availability_status === "online";

        const newConversations = online
            ? Number(stats.new_conversations || 0)
            : 0;

        const newEscalations = online
            ? Number(stats.new_escalations || 0)
            : 0;

        getElement("total-conversations-count").textContent =
            stats.total_conversations || 0;

        getElement("escalated-count").textContent =
            stats.total_escalations || 0;

        getElement("new-conversation-nav-count").textContent = newConversations;
        getElement("new-conversation-nav-count").hidden = !newConversations;

        getElement("new-escalation-nav-count").textContent = newEscalations;
        getElement("new-escalation-nav-count").hidden = !newEscalations;

    } catch (error) {
        console.error("Unable to load new-work counts:", error);
    }
}

async function loadDashboardStats() {
    const target = getElement("dashboard-load-feedback");
    try {
        const data = await fetchAPI("/stats");
        const stats = data.stats || {};
        getElement("total-conversations-count").textContent = stats.total_conversations || 0;
        getElement("open-count").textContent = stats.open_conversations || 0;
        getElement("escalated-count").textContent = stats.escalated_conversations || 0;
        if (currentUser.role === "admin") {
            getElement("total-customers-count").textContent = stats.total_customers || 0;
        }
        target.hidden = true;
        return true;
    } catch (error) {
        target.innerHTML = `${escapeHTML(error.message)} <button class="secondary-button retry-load-button" type="button" data-retry-load="stats">Retry</button>`;
        target.hidden = false;
        return false;
    }
}

async function initializeDashboard() {
    const tasks = [
        ["stats", loadDashboardStats],
        ["conversations", loadConversations],
        ["escalations", loadEscalations]
    ];

    if (currentUser.role === "agent") {
        tasks.push(
            ["newWorkCounts", loadNewWorkCounts],
            ["assignments", loadAssignments]
        );
    }

    if (currentUser.role === "admin") {
        tasks.push(["adminAssignments", loadAdminAssignments]);

        tasks.push(
            ["customers", loadCustomers],
            [
                "products",
                async () => {
                    try {
                        await loadProductCategories();
                    } catch (error) {
                        showFeedback("product-feedback", `Categories could not load: ${error.message}`, "error");
                    }
                    await loadProducts();
                }
            ],
            ["agents", loadAgents],
            ["logs", loadAdminLogs],
            ["ticketReport", loadTicketReportSummary]
        );
    }

    const results = await Promise.allSettled(
        tasks.map(async ([name, task]) => {
            try {
                await task();
            } catch (error) {
                console.error(`Failed to load ${name}:`, error);
            }
        })
    );

    if (results.some(result => result.status === "rejected")) {
        console.warn("Some workspace sections could not load.");
    }
}

/* =========================================================
   TICKET FILTERING
========================================================= */

function filterTickets() {
    const term = getElement("ticket-search").value.toLowerCase().trim();
    const selected = getElement("status-filter").value;

    renderTickets(
        conversations.filter(item =>
            [
                conversationId(item),
                customerName(item),
                item.whatsapp_number,
                item.latest_message
            ].join(" ").toLowerCase().includes(term) &&
            (
                selected === "all" ||
                formatStatus(conversationStatus(item)) === formatStatus(selected)
            )
        ),
        "all-ticket-table"
    );
}

/* =========================================================
   EVENT LISTENERS
========================================================= */

document.addEventListener("DOMContentLoaded", () => {

    /* Authentication */

    getElement("sign-in-form").addEventListener("submit", handleSignIn);
    initForgotPassword();

    document.querySelectorAll(".availability-choice").forEach(button => {
        button.addEventListener("click", () => confirmAvailability(button));
    });

    getElement("availability-sign-out").addEventListener("click", signOut);

    const passwordInput = getElement("sign-in-password");
    const passwordToggle = document.querySelector(".password-visibility-toggle");

    passwordToggle.addEventListener("click", () => {
        const showingPassword = passwordInput.type === "password";

        passwordInput.type = showingPassword ? "text" : "password";

        passwordToggle.setAttribute("aria-pressed", String(showingPassword));

        passwordToggle.setAttribute(
            "aria-label",
            showingPassword ? "Hide password" : "Show password"
        );
    });

    document.querySelectorAll(".sign-out-button").forEach(button => {
        button.addEventListener("click", signOut);
    });

    /* Navigation */

    getElement("mobile-nav-toggle").addEventListener("click", () => {
        const sidebar = getElement("workspace-sidebar");
        const open = sidebar.classList.toggle("mobile-open");
        getElement("mobile-nav-toggle").setAttribute("aria-expanded", String(open));
        getElement("mobile-nav-toggle").setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    });

    document.addEventListener("click", event => {
        const sidebar = getElement("workspace-sidebar");
        if (sidebar.classList.contains("mobile-open") &&
            !sidebar.contains(event.target) &&
            event.target !== getElement("mobile-nav-toggle")) {
            closeMobileNavigation();
        }
    });

    document.querySelectorAll(".nav-item").forEach(button => {
        button.addEventListener("click", () => navigateTo(button.dataset.page));
    });

    document.querySelectorAll("[data-go]").forEach(button => {
        button.addEventListener("click", () => navigateTo(button.dataset.go));
    });

    document.querySelectorAll(".conversation-period-button").forEach(button => {
        button.addEventListener("click", () => {
            activeConversationPeriod = button.dataset.conversationPeriod;

            document.querySelectorAll(".conversation-period-button").forEach(item => {
                item.classList.toggle("active", item === button);
            });

            renderConversationList();
        });
    });

    /* Agent creation */

    getElement("show-agent-form-button").addEventListener("click", () => {
        openAgentForm();
    });

    getElement("cancel-agent-form-button").addEventListener("click", () => {
        const form = getElement("agent-form");
        form.reset();
        editingAgentId = null;
        form.elements.namedItem("password").disabled = false;
        form.elements.namedItem("password").required = true;
        getElement("agent-form-panel").hidden = true;
        getElement("agent-form-title").textContent = "Create agent account";
        getElement("agent-submit-button").textContent = "Create Agent";
    });

    getElement("agent-form").addEventListener("submit", createAgent);

    document.addEventListener("click", event => {
        const retryButton = event.target.closest(".retry-load-button");
        if (retryButton) retryTableLoad(retryButton.dataset.retryLoad);
    });

    getElement("agent-table").addEventListener("click", event => {
        const editButton = event.target.closest(".edit-agent-button");
        if (editButton) {
            const agent = managedAgents.find(item => String(item.id) === editButton.dataset.agentId);
            if (agent) openAgentForm(agent);
            return;
        }

        const button = event.target.closest(".agent-status-toggle");
        if (button) setAgentStatus(button);
    });

    /* Assignment modals */

    getElement("confirm-assignment-button")
        .addEventListener("click", confirmEscalationAssignment);

    getElement("cancel-assignment-button")
        .addEventListener("click", closeAssignmentModal);

    getElement("close-assignment-result-button")
        .addEventListener("click", closeAssignmentResult);

    getElement("assignment-result-modal").addEventListener("click", event => {
        if (event.target === getElement("assignment-result-modal")) {
            closeAssignmentResult();
        }
    });

    getElement("assign-agent-modal").addEventListener("click", event => {
        if (event.target === getElement("assign-agent-modal")) {
            closeAssignmentModal();
        }
    });

    getElement("escalation-table").addEventListener("click", event => {
        const assignButton = event.target.closest(".assign-escalation-button");

        if (assignButton) {
            assignEscalationToAgent(assignButton);
            return;
        }

        const button = event.target.closest(".escalation-conversation-button");

        if (button?.dataset.conversationId) {
            openConversationThread(button.dataset.conversationId);
        }
    });

    getElement("refresh-assignments-button").addEventListener("click", loadAssignments);
    getElement("refresh-admin-assignments-button").addEventListener("click", loadAdminAssignments);

    /* Conversation and ticket tables */

    ["conversation-table", "ticket-table", "all-ticket-table"].forEach(tableId => {
        getElement(tableId).addEventListener("click", event => {
            const markReadButton = event.target.closest(".mark-read-button");

            if (markReadButton) {
                markConversationRead(markReadButton.dataset.markReadId);
                return;
            }

            const button = event.target.closest(".open-conversation-button");

            if (button) {
                openConversationThread(button.dataset.conversationId);
            }
        });
    });

    getElement("conversation-read-filter").addEventListener("change", event => {
        conversationReadFilter = event.target.value;
        renderConversationList();
    });

    getElement("ticket-read-filter").addEventListener("change", event => {
        ticketReadFilter = event.target.value;
        filterTickets();
    });

    getElement("escalation-read-filter").addEventListener("change", event => {
        escalationReadFilter = event.target.value;
        loadEscalations();
    });

    /* Conversation modal */

    const closeConversationModal = () => {
        getElement("conversation-thread-panel").hidden = true;
        document.body.classList.remove("conversation-modal-open");
        activeConversationId = null;
    };

    getElement("close-conversation-thread")
        .addEventListener("click", closeConversationModal);

    getElement("conversation-thread-panel").addEventListener("click", event => {
        if (event.target === getElement("conversation-thread-panel")) {
            closeConversationModal();
        }
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && getElement("workspace-sidebar").classList.contains("mobile-open")) {
            closeMobileNavigation();
        }

        if (
            event.key === "Escape" &&
            !getElement("conversation-thread-panel").hidden
        ) {
            closeConversationModal();
        }

        if (
            event.key === "Escape" &&
            !getElement("assignment-result-modal").hidden
        ) {
            closeAssignmentResult();
        } else if (
            event.key === "Escape" &&
            !getElement("assign-agent-modal").hidden
        ) {
            closeAssignmentModal();
        }
    });

    getElement("agent-reply-form").addEventListener("submit", sendAgentReply);

    /* Logs and reports */

    getElement("refresh-logs-button").addEventListener("click", loadAdminLogs);

    document.querySelectorAll(".report-download").forEach(button => {
        button.addEventListener("click", () => downloadReport(button.dataset.report));
    });

    getElement("ticket-report-period").addEventListener("change", loadTicketReportSummary);
    getElement("download-ticket-report").addEventListener("click", downloadTicketReport);

    /* Settings */

    getElement("change-password-form")
        .addEventListener("submit", changeAdminPassword);

    /* Products */

    getElement("add-product-button").addEventListener("click", () => {
        openProductForm();
    });

    getElement("product-form").addEventListener("submit", saveProduct);

    const seriesSelect = getElement("product-series-select");
    seriesSelect.addEventListener("change", event => {
        if (event.currentTarget.value !== NEW_SERIES_VALUE) {
            event.currentTarget.dataset.previous = event.currentTarget.value;
        }
        handleSeriesChange(event);
    });

    const productImageInput = getElement("product-image-input");

    if (productImageInput) {
        productImageInput.addEventListener("change", handleProductImageChange);
    }

    const removeProductImageButton = getElement("remove-product-image-button");

    if (removeProductImageButton) {
        removeProductImageButton.addEventListener(
            "click",
            clearSelectedProductImage
        );
    }

    getElement("cancel-product-button").addEventListener("click", () => {
        getElement("product-admin-panel").hidden = true;
        getElement("product-form").reset();

        clearProductImagePreview();

        currentProductImageUrl = null;
        editingProductId = null;

        getElement("product-form-title").textContent = "Add Product";
    });

    getElement("product-table").addEventListener("click", event => {
        const button = event.target.closest(".edit-product-button");

        if (button) {
            const product = products.find(
                item => String(item.id) === button.dataset.productId
            );

            if (product) {
                openProductForm(product);
            }
        }
    });

    getElement("product-search").addEventListener("input", event => {
        const term = event.target.value.toLowerCase().trim();

        renderProducts(
            products.filter(item =>
                [
                    item.product_name,
                    item.model_number,
                    item.product_series,
                    item.description,
                    item.category_name
                ].join(" ").toLowerCase().includes(term)
            )
        );
    });

    /* Troubleshooting guides */

    getElement("manage-guides-button").addEventListener("click", () => {
        getElement("guide-admin-panel").hidden = false;
        loadProductGuides();
    });

    getElement("close-guides-button").addEventListener("click", () => {
        getElement("guide-admin-panel").hidden = true;
        getElement("guide-form").hidden = true;
    });

    getElement("guide-product-select").addEventListener("change", loadProductGuides);

    getElement("add-guide-button").addEventListener("click", () => {
        openGuideForm();
    });

    getElement("cancel-guide-button").addEventListener("click", () => {
        getElement("guide-form").reset();
        getElement("guide-form").hidden = true;
    });

    getElement("guide-form").addEventListener("submit", saveTroubleshootingGuide);
    getElement("guide-table").addEventListener("click", handleGuideTableClick);

    /* Search and filters */

    getElement("ticket-search").addEventListener("input", filterTickets);
    getElement("status-filter").addEventListener("change", filterTickets);

    /* Start the dashboard */

    restoreSession();
});