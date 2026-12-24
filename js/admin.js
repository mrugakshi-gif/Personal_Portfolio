const loginSection = document.getElementById("login-section");
const dashboard = document.getElementById("dashboard");
const loginForm = document.getElementById("login-form");
const loginMessage = document.getElementById("login-message");
const dashboardMessage = document.getElementById("dashboard-message");
const enquiryList = document.getElementById("enquiry-list");
const lastUpdatedEl = document.getElementById("last-updated");
const refreshBtn = document.getElementById("refresh");

const modal = document.getElementById("enquiry-modal");
const modalCloseBtn = document.getElementById("modal-close");
const modalStatusSelect = document.getElementById("modal-status-select");

let enquiries = [];
let activeModalId = null;
let lastModalTrigger = null;
let isUpdatingStatus = false;
let autoRefreshTimer = null;

const AUTO_REFRESH_MS = 30000;

const statuses = [
    "New",
    "Contacted",
    "In Progress",
    "Completed",
    "Rejected"
];

const services = {
    "ai-ml": "AI & Machine Learning",
    "rag-nlp": "RAG & Document Intelligence",
    "fullstack": "Full-Stack Development",
    "data-analytics": "Data Analytics & Automation",
    "consulting": "Technical Consulting"
};
function getServiceLabel(enquiry) {

    const serviceName =
        services[enquiry.service] ||
        enquiry.service ||
        "Not specified";

    if (
        enquiry.service === "consulting" &&
        typeof enquiry.service_details === "string" &&
        enquiry.service_details.trim()
    ) {
        return `${serviceName} — ${enquiry.service_details.trim()}`;
    }

    return serviceName;
}

const budgets = {
    "under-15k": "Under ₹15,000",
    "15k-40k": "₹15,000 – ₹40,000",
    "40k-80k": "₹40,000 – ₹80,000",
    "80k-plus": "₹80,000+",
    "flexible": "Flexible / Custom budget",
    "discuss": "To be discussed"
};

function getBudgetLabel(enquiry) {
    const budgetName =
        budgets[enquiry.budget] ||
        enquiry.budget ||
        "Not specified";

    if (enquiry.budget === "flexible" && enquiry.budget_details !== null && enquiry.budget_details !== undefined) {
        if (typeof enquiry.budget_details === "number" && Number.isFinite(enquiry.budget_details)) {
            return `${budgetName} — ₹${enquiry.budget_details.toLocaleString("en-IN")}`;
        }
        const trimmed = String(enquiry.budget_details).trim();
        if (trimmed) {
            return /^\d+$/.test(trimmed)
                ? `${budgetName} — ₹${Number(trimmed).toLocaleString("en-IN")}`
                : `${budgetName} — ${trimmed}`;
        }
    }

    return budgetName;
}

// API communication
async function api(method = "GET", data) {
    const options = {
        method,
        credentials: "same-origin",
        cache: "no-store"
    };

    if (data) {
        options.headers = {
            "Content-Type": "application/json"
        };
        options.body = JSON.stringify(data);
    }

    const response = await fetch("/api/admin", options);
    const result = await response.json();

    if (!response.ok) {
        const error = new Error(result.error || "Request failed");
        error.status = response.status;
        throw error;
    }

    return result;
}

function setDashboardMessage(text = "", state = "") {
    if (!text) {
        dashboardMessage.hidden = true;
        dashboardMessage.textContent = "";
        dashboardMessage.removeAttribute("data-state");
        return;
    }
    dashboardMessage.textContent = text;
    if (state) {
        dashboardMessage.setAttribute("data-state", state);
    } else {
        dashboardMessage.removeAttribute("data-state");
    }
    dashboardMessage.hidden = false;
}

function formatDate(value) {
    if (!value) return "Not specified";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
    return d.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric"
    });
}

function formatDateTime(value) {
    if (!value) return "Not specified";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

// Login
loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const button = loginForm.querySelector("button[type='submit']");
    button.disabled = true;
    loginMessage.textContent = "";

    try {
        await api("POST", {
            action: "login",
            password: document.getElementById("password").value
        });

        loginForm.reset();
        loginMessage.textContent = "";

        await loadEnquiries();
    } catch (error) {
        loginMessage.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

// Return to login screen
function showLogin() {
    stopAutoRefresh();
    if (modal && modal.open) modal.close();
    enquiries = [];
    enquiryList.replaceChildren();
    setDashboardMessage("");
    dashboard.hidden = true;
    loginSection.hidden = false;
}

// Retrieve enquiries
async function loadEnquiries({ silent = false } = {}) {
    if (!silent && !dashboard.hidden) {
        setDashboardMessage("Loading enquiries...", "loading");
    }
    if (refreshBtn) refreshBtn.disabled = true;

    try {
        const result = await api();
        enquiries = result.enquiries || [];

        loginSection.hidden = true;
        dashboard.hidden = false;

        if (!silent) {
            setDashboardMessage("");
        }

        if (lastUpdatedEl) {
            lastUpdatedEl.textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
        }

        render();
        startAutoRefresh();
    } catch (error) {
        if (error.status === 401) {
            showLogin();
        } else if (dashboard.hidden) {
            loginMessage.textContent = error.message;
        } else {
            setDashboardMessage(error.message, "error");
        }
    } finally {
        if (refreshBtn) refreshBtn.disabled = false;
    }
}

function isUserInteracting() {
    if (document.hidden || isUpdatingStatus) return true;
    if (modal && modal.open) return true;
    const active = document.activeElement;
    if (!active) return false;
    return active.matches("input, select, textarea");
}

function startAutoRefresh() {
    if (autoRefreshTimer) return;
    autoRefreshTimer = setInterval(() => {
        if (!dashboard.hidden && !isUserInteracting()) {
            loadEnquiries({ silent: true });
        }
    }, AUTO_REFRESH_MS);
}

function stopAutoRefresh() {
    if (autoRefreshTimer) {
        clearInterval(autoRefreshTimer);
        autoRefreshTimer = null;
    }
}

async function updateEnquiryStatus(enquiry, nextStatus, selectEl) {
    const previousStatus = enquiry.status;
    isUpdatingStatus = true;
    if (selectEl) selectEl.disabled = true;

    try {
        await api("PATCH", {
            id: enquiry.id,
            status: nextStatus
        });

        enquiry.status = nextStatus;
        setDashboardMessage(`Updated "${enquiry.name}" to ${nextStatus}.`, "success");
        render();

        if (modal && modal.open && activeModalId === enquiry.id) {
            populateModal(enquiry);
        }
    } catch (error) {
        if (selectEl) selectEl.value = previousStatus;

        if (error.status === 401) {
            showLogin();
        } else {
            setDashboardMessage(error.message, "error");
        }
    } finally {
        isUpdatingStatus = false;
        if (selectEl) selectEl.disabled = false;
    }
}

function createStatusPill(status) {
    const pill = document.createElement("span");
    pill.className = "status-pill";
    pill.setAttribute("data-status", status);
    pill.textContent = status;
    return pill;
}

function createStatusSelect(enquiry) {
    const select = document.createElement("select");
    select.className = "status-select";
    select.setAttribute("aria-label", `Status for enquiry ${enquiry.id}`);

    statuses.forEach(status => {
        const option = document.createElement("option");
        option.value = status;
        option.textContent = status;
        option.selected = status === enquiry.status;
        select.appendChild(option);
    });

    select.addEventListener("change", () => {
        updateEnquiryStatus(enquiry, select.value, select);
    });

    return select;
}

function populateModal(enquiry) {
    activeModalId = enquiry.id;
    document.getElementById("modal-service").textContent =
        getServiceLabel(enquiry);

    const statusBadge = document.getElementById("modal-status");
    statusBadge.textContent = enquiry.status;
    statusBadge.setAttribute("data-status", enquiry.status);

    document.getElementById("modal-email").textContent = enquiry.email || "Not provided";
    document.getElementById("modal-phone").textContent = enquiry.phone || "Not provided";
    document.getElementById("modal-org").textContent = enquiry.organisation || "Not provided";
    document.getElementById("modal-service").textContent = services[enquiry.service] || enquiry.service || "Not specified";
    document.getElementById("modal-budget").textContent = getBudgetLabel(enquiry);
    document.getElementById("modal-deadline").textContent = enquiry.deadline ? formatDate(String(enquiry.deadline).slice(0, 10)) : "Not specified";
    document.getElementById("modal-created").textContent = formatDateTime(enquiry.created_at);
    document.getElementById("modal-description").textContent = enquiry.description || "No description provided.";

    if (modalStatusSelect) {
        modalStatusSelect.value = enquiry.status;
    }
}

function openModal(enquiry, trigger) {
    lastModalTrigger = trigger || null;
    populateModal(enquiry);
    if (typeof modal.showModal === "function") {
        modal.showModal();
    } else {
        modal.setAttribute("open", "");
    }
}

// Render dashboard
function render() {
    document.getElementById("total-count").textContent = enquiries.length;
    document.getElementById("new-count").textContent = enquiries.filter(e => e.status === "New").length;
    document.getElementById("contacted-count").textContent = enquiries.filter(e => e.status === "Contacted").length;
    document.getElementById("in-progress-count").textContent = enquiries.filter(e => e.status === "In Progress").length;
    document.getElementById("completed-count").textContent = enquiries.filter(e => e.status === "Completed").length;
    document.getElementById("rejected-count").textContent = enquiries.filter(e => e.status === "Rejected").length;

    const search = document.getElementById("search").value.toLowerCase().trim();
    const filter = document.getElementById("status-filter").value;

    const filtered = enquiries.filter(e => {
        const searchable = [
            e.name,
            e.email,
            getServiceLabel(e),
            e.service_details || "",
            getBudgetLabel(e),
            e.budget_details || "",
            e.organisation
        ].join(" ").toLowerCase();

        return searchable.includes(search) && (!filter || e.status === filter);
    });

    enquiryList.replaceChildren();

    if (!filtered.length) {
        const empty = document.createElement("p");
        empty.className = "empty-state";
        empty.textContent = enquiries.length
            ? "No enquiries match your current search or filter."
            : "No enquiries received yet.";
        enquiryList.appendChild(empty);
        return;
    }

    const table = document.createElement("table");
    table.className = "enquiry-table";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    ["Client", "Service", "Budget", "Deadline", "Submitted", "Status", "Details"].forEach(label => {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = label;
        headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    filtered.forEach(enquiry => {
        const tr = document.createElement("tr");

        // Client
        const clientTd = document.createElement("td");
        clientTd.setAttribute("data-label", "Client");
        const clientWrap = document.createElement("div");
        clientWrap.className = "client-cell";
        const nameSpan = document.createElement("span");
        nameSpan.className = "client-name";
        nameSpan.textContent = enquiry.name;
        const subSpan = document.createElement("span");
        subSpan.className = "client-sub";
        subSpan.textContent = enquiry.organisation || enquiry.email;
        clientWrap.appendChild(nameSpan);
        clientWrap.appendChild(subSpan);
        clientTd.appendChild(clientWrap);
        tr.appendChild(clientTd);

        // Service
        const serviceTd = document.createElement("td");
        serviceTd.setAttribute("data-label", "Service");
        serviceTd.textContent = getServiceLabel(enquiry);
        tr.appendChild(serviceTd);

        // Budget
        const budgetTd = document.createElement("td");
        budgetTd.setAttribute("data-label", "Budget");
        budgetTd.textContent = getBudgetLabel(enquiry);
        tr.appendChild(budgetTd);

        // Deadline
        const deadlineTd = document.createElement("td");
        deadlineTd.setAttribute("data-label", "Deadline");
        deadlineTd.textContent = enquiry.deadline ? formatDate(String(enquiry.deadline).slice(0, 10)) : "Not specified";
        tr.appendChild(deadlineTd);

        // Submitted
        const submittedTd = document.createElement("td");
        submittedTd.setAttribute("data-label", "Submitted");
        submittedTd.textContent = formatDate(enquiry.created_at);
        tr.appendChild(submittedTd);

        // Status
        const statusTd = document.createElement("td");
        statusTd.setAttribute("data-label", "Status");
        const statusWrap = document.createElement("div");
        statusWrap.className = "status-cell";
        statusWrap.appendChild(createStatusPill(enquiry.status));
        statusWrap.appendChild(createStatusSelect(enquiry));
        statusTd.appendChild(statusWrap);
        tr.appendChild(statusTd);

        // Action
        const actionTd = document.createElement("td");
        actionTd.setAttribute("data-label", "Details");
        const viewBtn = document.createElement("button");
        viewBtn.type = "button";
        viewBtn.className = "btn light small";
        viewBtn.textContent = "View Details";
        viewBtn.addEventListener("click", () => openModal(enquiry, viewBtn));
        actionTd.appendChild(viewBtn);
        tr.appendChild(actionTd);

        tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    enquiryList.appendChild(table);
}

// Modal events
if (modalCloseBtn) {
    modalCloseBtn.addEventListener("click", () => modal.close());
}

if (modal) {
    modal.addEventListener("click", event => {
        if (event.target === modal) {
            const rect = modal.getBoundingClientRect();
            const outside =
                event.clientX < rect.left ||
                event.clientX > rect.right ||
                event.clientY < rect.top ||
                event.clientY > rect.bottom;
            if (outside) modal.close();
        }
    });

    modal.addEventListener("close", () => {
        activeModalId = null;
        lastModalTrigger?.focus();
    });
}

if (modalStatusSelect) {
    modalStatusSelect.addEventListener("change", () => {
        const enquiry = enquiries.find(e => e.id === activeModalId);
        if (enquiry) {
            updateEnquiryStatus(enquiry, modalStatusSelect.value, modalStatusSelect);
        }
    });
}

// Search and filter
document.getElementById("search").addEventListener("input", render);
document.getElementById("status-filter").addEventListener("change", render);
refreshBtn.addEventListener("click", () => loadEnquiries());

// Logout
document.getElementById("logout").addEventListener("click", async () => {
    try {
        await api("POST", {
            action: "logout"
        });

        showLogin();
    } catch (error) {
        setDashboardMessage(error.message, "error");
    }
});

// Restore valid session on page refresh
loadEnquiries();
