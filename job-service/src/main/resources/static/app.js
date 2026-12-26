(() => {
  "use strict";

  const STORAGE_KEYS = {
    mode: "jobflow_mode",
    apiUrl: "jobflow_api_url",
    demoJobs: "jobflow_demo_jobs",
    demoMetrics: "jobflow_demo_metrics",
  };

  const CANCELLABLE_STATUSES = new Set(["QUEUED", "SCHEDULED"]);
  const isHttpOrigin = window.location.protocol === "http:" || window.location.protocol === "https:";
  const defaultApiUrl = isHttpOrigin ? window.location.origin : "http://localhost:8081";
  const defaultMode = isHttpOrigin ? "live" : "demo";

  const state = {
    mode: localStorage.getItem(STORAGE_KEYS.mode) || defaultMode,
    apiUrl: localStorage.getItem(STORAGE_KEYS.apiUrl) || defaultApiUrl,
    execMode: "immediate",
    statusFilter: "ALL",
    search: "",
    selectedJobId: null,
    jobs: [],
    stats: { total: 0, maxQueued: 100, counts: {} },
    pollTimer: null,
    demoTimer: null,
    tickerTimer: null,
    searchDebounce: null,
    health: "checking",
  };

  const el = {
    healthDot: document.getElementById("healthDot"),
    healthText: document.getElementById("healthText"),
    modeDemoBtn: document.getElementById("modeDemoBtn"),
    modeLiveBtn: document.getElementById("modeLiveBtn"),
    toggleSettingsBtn: document.getElementById("toggleSettingsBtn"),
    settingsBar: document.getElementById("settingsBar"),
    apiBaseUrl: document.getElementById("apiBaseUrl"),
    saveUrlBtn: document.getElementById("saveUrlBtn"),
    modeBanner: document.getElementById("modeBanner"),
    metricCreated: document.getElementById("metricCreated"),
    metricQueued: document.getElementById("metricQueued"),
    metricRunningMeta: document.getElementById("metricRunningMeta"),
    metricCompleted: document.getElementById("metricCompleted"),
    metricDead: document.getElementById("metricDead"),
    metricSource: document.getElementById("metricSource"),
    capacityLabel: document.getElementById("capacityLabel"),
    capacityTrack: document.getElementById("capacityTrack"),
    capacityFill: document.getElementById("capacityFill"),
    submitJobForm: document.getElementById("submitJobForm"),
    jobType: document.getElementById("jobType"),
    jobPayload: document.getElementById("jobPayload"),
    insertSampleBtn: document.getElementById("insertSampleBtn"),
    payloadError: document.getElementById("payloadError"),
    jobPriority: document.getElementById("jobPriority"),
    priorityValue: document.getElementById("priorityValue"),
    maxAttempts: document.getElementById("maxAttempts"),
    scheduleGroup: document.getElementById("scheduleGroup"),
    scheduledAt: document.getElementById("scheduledAt"),
    idempotencyKey: document.getElementById("idempotencyKey"),
    regenKeyBtn: document.getElementById("regenKeyBtn"),
    submitAlert: document.getElementById("submitAlert"),
    submitBtn: document.getElementById("submitBtn"),
    lookupForm: document.getElementById("lookupForm"),
    lookupJobId: document.getElementById("lookupJobId"),
    autoRefreshToggle: document.getElementById("autoRefreshToggle"),
    refreshNowBtn: document.getElementById("refreshNowBtn"),
    jobsSubtext: document.getElementById("jobsSubtext"),
    statusFilters: document.getElementById("statusFilters"),
    searchInput: document.getElementById("searchInput"),
    jobsTableBody: document.getElementById("jobsTableBody"),
    emptyState: document.getElementById("emptyState"),
    drawerBackdrop: document.getElementById("drawerBackdrop"),
    jobDrawer: document.getElementById("jobDrawer"),
    drawerJobId: document.getElementById("drawerJobId"),
    drawerBody: document.getElementById("drawerBody"),
    closeDrawerBtn: document.getElementById("closeDrawerBtn"),
    drawerRefreshBtn: document.getElementById("drawerRefreshBtn"),
    drawerCancelBtn: document.getElementById("drawerCancelBtn"),
    toastContainer: document.getElementById("toastContainer"),
  };

  /* -------------------- Utilities -------------------- */

  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function shortId(id) {
    if (!id) return "—";
    return id.length > 13 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
  }

  function parseBackendDate(dateStr) {
    if (!dateStr) return null;

    const normalized = /(?:Z|[+-]\d{2}:\d{2})$/i.test(dateStr)
        ? dateStr
        : `${dateStr}Z`;

    const date = new Date(normalized);

    return Number.isNaN(date.getTime()) ? null : date;
}


  function formatRelative(dateStr) {
    if (!dateStr) return "—";
    const date = parseBackendDate(dateStr);
    if (!date) return "—";

    const diffSec = Math.max(
        0,
        Math.floor((Date.now() - date.getTime()) / 1000)
    );
    if (diffSec < 5) return "just now";
    if (diffSec < 60) return `${diffSec}s ago`;
    const min = Math.floor(diffSec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    return `${Math.floor(hr / 24)}d ago`;
  }

  function formatDateTime(dateStr) {
    if (!dateStr) return "—";
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleString();
  }

  function secondsUntil(dateStr) {
    if (!dateStr) return null;
    const ms = new Date(dateStr).getTime() - Date.now();
    if (Number.isNaN(ms)) return null;
    return Math.max(0, Math.round(ms / 1000));
  }

  function prettyJson(str) {
    try {
      return JSON.stringify(JSON.parse(str), null, 2);
    } catch {
      return str;
    }
  }

  function normalizeBaseUrl(url) {
    if (url === "same-origin") return window.location.origin;
    return String(url || "").trim().replace(/\/+$/, "");
  }

  function toast(message, type = "info") {
    const node = document.createElement("div");
    node.className = `toast ${type}`;
    node.textContent = message;
    el.toastContainer.appendChild(node);
    setTimeout(() => node.remove(), 3500);
  }

  function showSubmitAlert(message, type = "success") {
    el.submitAlert.textContent = message;
    el.submitAlert.className = `inline-alert ${type}`;
  }

  function hideSubmitAlert() {
    el.submitAlert.className = "inline-alert hidden";
    el.submitAlert.textContent = "";
  }

  /* -------------------- Demo Store -------------------- */

  function seedDemoData() {
    const savedJobs = localStorage.getItem(STORAGE_KEYS.demoJobs);
    if (savedJobs) {
      try {
        state.jobs = JSON.parse(savedJobs);
        recomputeDemoStats();
        return;
      } catch {
        // reseed below
      }
    }

    const now = Date.now();
    state.jobs = [
      {
        id: uuid(),
        type: "REPORT_GENERATION",
        payload: JSON.stringify({ reportName: "annual-revenue-2026", format: "PDF" }),
        status: "COMPLETED",
        idempotencyKey: "demo-seed-001",
        priority: 9,
        attempts: 1,
        maxAttempts: 3,
        dispatched: true,
        workerId: null,
        leaseExpiresAt: null,
        scheduledAt: null,
        nextRetryAt: null,
        createdAt: new Date(now - 240_000).toISOString(),
        updatedAt: new Date(now - 180_000).toISOString(),
      },
      {
        id: uuid(),
        type: "REPORT_GENERATION",
        payload: JSON.stringify({ reportName: "weekly-kafka-audit", format: "CSV" }),
        status: "RUNNING",
        idempotencyKey: "demo-seed-002",
        priority: 7,
        attempts: 0,
        maxAttempts: 3,
        dispatched: true,
        workerId: "worker-node-1",
        leaseExpiresAt: new Date(now + 30_000).toISOString(),
        scheduledAt: null,
        nextRetryAt: null,
        createdAt: new Date(now - 25_000).toISOString(),
        updatedAt: new Date(now - 10_000).toISOString(),
      },
      {
        id: uuid(),
        type: "EMAIL_DISPATCH",
        payload: JSON.stringify({ template: "invoice-ready", recipients: 42 }),
        status: "QUEUED",
        idempotencyKey: "demo-seed-003",
        priority: 5,
        attempts: 0,
        maxAttempts: 3,
        dispatched: false,
        workerId: null,
        leaseExpiresAt: null,
        scheduledAt: null,
        nextRetryAt: null,
        createdAt: new Date(now - 12_000).toISOString(),
        updatedAt: new Date(now - 12_000).toISOString(),
      },
      {
        id: uuid(),
        type: "DATA_EXPORT",
        payload: JSON.stringify({ table: "orders_archive", region: "ap-south-1" }),
        status: "DEAD",
        idempotencyKey: "demo-seed-004",
        priority: 3,
        attempts: 3,
        maxAttempts: 3,
        dispatched: true,
        workerId: null,
        leaseExpiresAt: null,
        scheduledAt: null,
        nextRetryAt: null,
        createdAt: new Date(now - 600_000).toISOString(),
        updatedAt: new Date(now - 420_000).toISOString(),
      },
    ];
    persistDemoData();
    recomputeDemoStats();
  }

  function recomputeDemoStats() {
    const counts = {};
    for (const job of state.jobs) {
      counts[job.status] = (counts[job.status] || 0) + 1;
    }
    state.stats = {
      total: state.jobs.length,
      maxQueued: 100,
      counts,
    };
  }

  function persistDemoData() {
    localStorage.setItem(STORAGE_KEYS.demoJobs, JSON.stringify(state.jobs));
  }

  function tickDemoSimulation() {
    if (state.mode !== "demo") return;
    const now = Date.now();
    let changed = false;

    for (const job of state.jobs) {
      const elapsedSec = (now - new Date(job.updatedAt).getTime()) / 1000;

      if (job.status === "SCHEDULED" && job.scheduledAt && new Date(job.scheduledAt).getTime() <= now) {
        job.status = "QUEUED";
        job.dispatched = false;
        job.updatedAt = new Date(now).toISOString();
        changed = true;
      } else if (job.status === "RETRYING" && job.nextRetryAt && new Date(job.nextRetryAt).getTime() <= now) {
        job.status = "QUEUED";
        job.dispatched = false;
        job.nextRetryAt = null;
        job.updatedAt = new Date(now).toISOString();
        changed = true;
      } else if (job.status === "QUEUED" && elapsedSec >= 4) {
        job.status = "RUNNING";
        job.dispatched = true;
        job.workerId = `worker-node-${Math.floor(Math.random() * 2) + 1}`;
        job.leaseExpiresAt = new Date(now + 30_000).toISOString();
        job.updatedAt = new Date(now).toISOString();
        changed = true;
      } else if (job.status === "RUNNING") {
        if (job.leaseExpiresAt && new Date(job.leaseExpiresAt).getTime() - now < 15_000) {
          job.leaseExpiresAt = new Date(now + 30_000).toISOString();
          changed = true;
        }
        if (elapsedSec >= 10) {
          const shouldFail = Math.random() < 0.2;
          if (shouldFail) {
            job.attempts += 1;
            job.workerId = null;
            job.leaseExpiresAt = null;
            if (job.attempts >= job.maxAttempts) {
              job.status = "DEAD";
              job.nextRetryAt = null;
            } else {
              job.status = "RETRYING";
              job.nextRetryAt = new Date(now + 6_000).toISOString();
            }
          } else {
            job.status = "COMPLETED";
            job.workerId = null;
            job.leaseExpiresAt = null;
          }
          job.updatedAt = new Date(now).toISOString();
          changed = true;
        }
      }
    }

    if (changed) {
      persistDemoData();
      recomputeDemoStats();
      renderAll();
    }
  }

  /* -------------------- Live API Client -------------------- */

  function apiUrl(path) {
    return `${normalizeBaseUrl(state.apiUrl)}${path}`;
  }

  async function apiFetch(path, options = {}) {
    return fetch(apiUrl(path), options);
  }

  async function refreshLiveData() {
    try {
      const healthRes = await apiFetch("/actuator/health");
      if (!healthRes.ok) throw new Error(`HTTP ${healthRes.status}`);
      const healthData = await healthRes.json();
      const isUp = healthData.status === "UP";
      state.health = isUp ? "up" : "down";
      el.healthDot.className = `dot ${isUp ? "up" : "down"}`;
      el.healthText.textContent = isUp ? "API UP" : `API ${healthData.status || "DOWN"}`;
    } catch {
      state.health = "down";
      el.healthDot.className = "dot down";
      el.healthText.textContent = "API Offline";
      updateModeBanner();
      return;
    }

    const params = new URLSearchParams({ page: "0", size: "50" });
    if (state.statusFilter !== "ALL") params.set("status", state.statusFilter);
    if (state.search.trim()) params.set("search", state.search.trim());

    try {
      const [statsRes, jobsRes] = await Promise.all([
        apiFetch("/jobs/stats"),
        apiFetch(`/jobs?${params.toString()}`),
      ]);

      if (statsRes.ok) {
        state.stats = await statsRes.json();
      }
      if (jobsRes.ok) {
        const page = await jobsRes.json();
        state.jobs = Array.isArray(page.content) ? page.content : [];
      }
    } catch {
      state.health = "down";
    }

    updateModeBanner();
    renderAll();
  }

  /* -------------------- Actions -------------------- */

  async function submitJob(event) {
    event.preventDefault();
    hideSubmitAlert();
    el.payloadError.classList.add("hidden");

    const type = el.jobType.value;
    const rawPayload = el.jobPayload.value.trim();
    const priority = Number(el.jobPriority.value);
    const maxAttempts = Number(el.maxAttempts.value);
    const key = el.idempotencyKey.value.trim() || uuid();

    try {
      JSON.parse(rawPayload);
    } catch {
      el.payloadError.textContent = "Payload must be valid JSON.";
      el.payloadError.classList.remove("hidden");
      return;
    }

    let scheduledAt = null;
    if (state.execMode === "scheduled") {
      if (!el.scheduledAt.value) {
        showSubmitAlert("Please choose a scheduled date and time.", "warn");
        return;
      }
      if (new Date(el.scheduledAt.value).getTime() <= Date.now()) {
        showSubmitAlert("Scheduled time must be in the future.", "warn");
        return;
      }
      scheduledAt = el.scheduledAt.value.length === 16 ? `${el.scheduledAt.value}:00` : el.scheduledAt.value;
    }

    const requestBody = {
      type,
      payload: rawPayload,
      priority,
      maxAttempts,
      scheduledAt,
    };

    el.submitBtn.disabled = true;
    el.submitBtn.textContent = "Submitting...";

    try {
      if (state.mode === "demo") {
        const duplicate = state.jobs.find((j) => j.idempotencyKey === key);
        if (duplicate) {
          showSubmitAlert(`Idempotent replay: returned existing job ${shortId(duplicate.id)}`, "warn");
          toast("Duplicate Idempotency-Key handled — no new job created.", "warn");
          openDrawer(duplicate.id);
          return;
        }

        const queuedCount = state.jobs.filter((j) => j.status === "QUEUED").length;
        if (!scheduledAt && queuedCount >= 100) {
          showSubmitAlert("429 Too Many Requests: Job queue is full (100/100).", "error");
          return;
        }

        const nowIso = new Date().toISOString();
        const newJob = {
          id: uuid(),
          type,
          payload: rawPayload,
          status: scheduledAt ? "SCHEDULED" : "QUEUED",
          idempotencyKey: key,
          priority,
          attempts: 0,
          maxAttempts,
          dispatched: false,
          workerId: null,
          leaseExpiresAt: null,
          scheduledAt,
          nextRetryAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        state.jobs.unshift(newJob);
        persistDemoData();
        recomputeDemoStats();
        renderAll();
        showSubmitAlert(`Created job ${shortId(newJob.id)} (${newJob.status}).`, "success");
        toast("Job submitted in Demo Mode.", "success");
        return;
      }

      const existedBefore = state.jobs.some((j) => j.idempotencyKey === key);
      const res = await apiFetch("/jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify(requestBody),
      });

      if (res.status === 429) {
        showSubmitAlert("429 Too Many Requests: Job queue is full. Try again later.", "error");
        toast("Queue full (admission control triggered).", "error");
        return;
      }

      if (!res.ok) {
        const errText = await res.text();
        showSubmitAlert(`Request failed (${res.status}): ${errText || res.statusText}`, "error");
        return;
      }

      const job = await res.json();
      await refreshLiveData();

      if (existedBefore) {
        showSubmitAlert(`Idempotent replay: returned existing job ${shortId(job.id)}.`, "warn");
        toast("Duplicate Idempotency-Key returned existing job.", "warn");
      } else {
        showSubmitAlert(`Job ${shortId(job.id)} created (${job.status}).`, "success");
        toast("Job submitted to backend!", "success");
      }
    } catch {
      showSubmitAlert("Could not reach backend. Check that job-service is running.", "error");
      toast("Network error calling POST /jobs.", "error");
    } finally {
      el.submitBtn.disabled = false;
      el.submitBtn.textContent = "Submit Job";
    }
  }

  async function lookupJob(event) {
    event.preventDefault();
    const id = el.lookupJobId.value.trim();
    if (!id) return;

    if (state.mode === "demo") {
      const found = state.jobs.find((j) => j.id === id);
      if (!found) {
        toast("Job ID not found in Demo store.", "error");
        return;
      }
      openDrawer(found.id);
      return;
    }

    try {
      const res = await apiFetch(`/jobs/${encodeURIComponent(id)}`);
      if (res.status === 404) {
        toast("Job not found (404).", "error");
        return;
      }
      if (!res.ok) {
        toast(`Lookup failed (HTTP ${res.status}).`, "error");
        return;
      }
      const job = await res.json();
      state.jobs = [job, ...state.jobs.filter((j) => j.id !== job.id)];
      renderTable();
      openDrawer(job.id);
      el.lookupJobId.value = "";
    } catch {
      toast("Network error fetching job.", "error");
    }
  }

  async function cancelJob(jobId) {
    const job = state.jobs.find((j) => j.id === jobId);
    if (!job || !CANCELLABLE_STATUSES.has(job.status)) return;

    if (state.mode === "demo") {
      job.status = "CANCELLED";
      job.updatedAt = new Date().toISOString();
      persistDemoData();
      recomputeDemoStats();
      renderAll();
      toast(`Cancelled job ${shortId(jobId)}.`, "success");
      return;
    }

    try {
      const res = await apiFetch(`/jobs/${encodeURIComponent(jobId)}/cancel`, {
        method: "POST",
      });
      if (res.status === 409) {
        toast("Cannot cancel — job is already running or finished.", "warn");
      } else if (!res.ok) {
        toast(`Cancel failed (HTTP ${res.status}).`, "error");
      } else {
        toast(`Cancelled job ${shortId(jobId)}.`, "success");
      }
      await refreshLiveData();
    } catch {
      toast("Network error cancelling job.", "error");
    }
  }

  /* -------------------- Rendering -------------------- */

  function updateModeBanner() {
    if (state.mode === "demo") {
      el.modeBanner.className = "info-banner";
      el.modeBanner.innerHTML = `
        <span>
          <strong>Demo Mode active</strong> — simulated worker, retries, leases, and metrics run locally in your browser.
        </span>
        <button type="button" class="banner-link" id="quickSwitchLiveBtn">Connect Live API &rarr;</button>
      `;
      document.getElementById("quickSwitchLiveBtn")?.addEventListener("click", () => setMode("live"));
      el.metricSource.textContent = "Simulated counter";
      el.jobsSubtext.textContent = "Simulated jobs auto-transitioning in real time";
    } else if (state.health === "down") {
      el.modeBanner.className = "info-banner error";
      el.modeBanner.innerHTML = `
        <span>
          <strong>Cannot reach ${escapeHtml(normalizeBaseUrl(state.apiUrl))}</strong> — confirm the backend is awake and reachable.
        </span>
        <button type="button" class="banner-link" id="fallbackDemoBtn">Switch to Demo Mode &rarr;</button>
      `;
      document.getElementById("fallbackDemoBtn")?.addEventListener("click", () => setMode("demo"));
      el.metricSource.textContent = "PostgreSQL count";
      el.jobsSubtext.textContent = "Backend unreachable — retry or use Demo Mode";
    } else {
      el.modeBanner.className = "info-banner live";
      el.modeBanner.innerHTML = `
        <span>
          <strong>Connected to Live API</strong> — <code>${escapeHtml(normalizeBaseUrl(state.apiUrl))}</code>
        </span>
        <button type="button" class="banner-link" id="openCfgBtn">API Config</button>
      `;
      document.getElementById("openCfgBtn")?.addEventListener("click", () => {
        el.settingsBar.classList.remove("hidden");
      });
      el.metricSource.textContent = "PostgreSQL count";
      el.jobsSubtext.textContent = "Live data from GET /jobs — auto-refreshing every 3s";
    }
  }

  function renderMetrics() {
    const c = state.stats.counts || {};
    const maxQueued = state.stats.maxQueued || 100;
    const queued = c.QUEUED || 0;
    const scheduled = c.SCHEDULED || 0;
    const running = c.RUNNING || 0;
    const completed = c.COMPLETED || 0;
    const retrying = c.RETRYING || 0;
    const dead = c.DEAD || 0;

    el.metricCreated.textContent = state.stats.total ?? 0;
    el.metricQueued.textContent = queued + scheduled;
    el.metricRunningMeta.textContent = `${running} running now`;
    el.metricCompleted.textContent = completed;
    el.metricDead.textContent = `${retrying} / ${dead}`;

    const pct = Math.min(100, Math.round((queued / maxQueued) * 100));
    el.capacityLabel.textContent = `${queued} / ${maxQueued}`;
    el.capacityFill.style.width = `${pct}%`;
    el.capacityTrack.setAttribute("aria-valuenow", String(queued));
    el.capacityTrack.setAttribute("aria-valuemax", String(maxQueued));
    el.capacityFill.className = "progress-fill";
    if (pct >= 90) el.capacityFill.classList.add("full");
    else if (pct >= 65) el.capacityFill.classList.add("warn");
  }

  function getVisibleJobs() {
    if (state.mode === "live") {
      return state.jobs;
    }
    const q = state.search.trim().toLowerCase();
    return [...state.jobs]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .filter((job) => {
        if (state.statusFilter !== "ALL" && job.status !== state.statusFilter) return false;
        if (!q) return true;
        return (
          String(job.id).toLowerCase().includes(q) ||
          String(job.type).toLowerCase().includes(q) ||
          String(job.idempotencyKey || "").toLowerCase().includes(q)
        );
      });
  }

  function renderTable() {
    const rows = getVisibleJobs();
    el.jobsTableBody.innerHTML = "";

    if (rows.length === 0) {
      el.emptyState.classList.remove("hidden");
      return;
    }
    el.emptyState.classList.add("hidden");

    for (const job of rows) {
      const tr = document.createElement("tr");
      const canCancel = CANCELLABLE_STATUSES.has(job.status);

      tr.innerHTML = `
        <td data-label="Job ID">
          <div class="id-cell">
            <span class="mono">${escapeHtml(shortId(job.id))}</span>
            <button type="button" class="copy-mini" data-copy="${escapeHtml(job.id)}" title="Copy full UUID">Copy</button>
          </div>
        </td>
        <td data-label="Type">
          <span class="mono" style="font-size:12px">${escapeHtml(job.type)}</span>
        </td>
        <td data-label="Status">
          <span class="status-pill status-${escapeHtml(job.status)}">
            <span class="status-dot"></span>
            ${escapeHtml(job.status)}
          </span>
        </td>
        <td data-label="Priority">
          <span class="mono badge-priority">P${escapeHtml(job.priority)}</span>
        </td>
        <td data-label="Attempts">
          <span class="mono">${escapeHtml(job.attempts)} / ${escapeHtml(job.maxAttempts)}</span>
        </td>
        <td data-label="Worker">
          <span class="mono muted-sm">${escapeHtml(job.workerId || "—")}</span>
        </td>
        <td data-label="Updated">
          <span class="muted-sm">${escapeHtml(formatRelative(job.updatedAt))}</span>
        </td>
        <td class="text-right actions-cell">
          <button type="button" class="btn btn-ghost btn-sm" data-inspect="${escapeHtml(job.id)}">Inspect</button>
          ${canCancel ? `<button type="button" class="btn btn-danger btn-sm" data-cancel="${escapeHtml(job.id)}">Cancel</button>` : ""}
        </td>
      `;

      tr.addEventListener("click", (e) => {
        const copyBtn = e.target.closest("[data-copy]");
        if (copyBtn) {
          e.stopPropagation();
          navigator.clipboard?.writeText(copyBtn.dataset.copy);
          toast("Copied Job UUID.", "success");
          return;
        }
        const cancelBtn = e.target.closest("[data-cancel]");
        if (cancelBtn) {
          e.stopPropagation();
          cancelJob(cancelBtn.dataset.cancel);
          return;
        }
        openDrawer(job.id);
      });

      el.jobsTableBody.appendChild(tr);
    }
  }

  function renderDrawer() {
    const job = state.jobs.find((j) => j.id === state.selectedJobId);
    if (!job) {
      closeDrawer();
      return;
    }

    el.drawerJobId.textContent = job.id;
    el.drawerCancelBtn.disabled = !CANCELLABLE_STATUSES.has(job.status);

    const stepState = (step) => {
      if (job.status === "CANCELLED") return step === "QUEUED" ? "error" : "";
      if (job.status === "DEAD" || job.status === "FAILED") {
        return step === "DONE" ? "error" : "done";
      }
      const order = ["CREATED", "QUEUED", "RUNNING", "DONE"];
      const idxMap = { CREATED: 0, SCHEDULED: 0, QUEUED: 1, RETRYING: 1, RUNNING: 2, COMPLETED: 3 };
      const curIdx = idxMap[job.status] ?? 0;
      const stepIdx = order.indexOf(step);
      if (stepIdx < curIdx) return "done";
      if (stepIdx === curIdx) return job.status === "COMPLETED" ? "done" : "current";
      return "";
    };

    let leaseHtml = "";
    if (job.status === "RUNNING") {
      const rem = secondsUntil(job.leaseExpiresAt);
      leaseHtml = `
        <div class="lease-box">
          <strong>Active Worker Lease</strong>
          <p class="mono">Worker: ${escapeHtml(job.workerId || "pending")}</p>
          <p class="mono" id="leaseCountdown">Lease expires in: ${rem !== null ? `${rem}s` : "—"}</p>
        </div>
      `;
    } else if (job.status === "RETRYING" && job.nextRetryAt) {
      const rem = secondsUntil(job.nextRetryAt);
      leaseHtml = `
        <div class="lease-box" style="background:rgba(251,146,60,0.09);border-color:rgba(251,146,60,0.35)">
          <strong style="color:#fdba74">Scheduled for Retry</strong>
          <p class="mono" style="color:#fed7aa" id="retryCountdown">Next retry in: ${rem !== null ? `${rem}s` : "—"}</p>
        </div>
      `;
    }

    const doneLabel = job.status === "DEAD" ? "DEAD" : job.status === "CANCELLED" ? "CANCELLED" : "COMPLETED";

    el.drawerBody.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <span class="status-pill status-${escapeHtml(job.status)}">
          <span class="status-dot"></span>
          ${escapeHtml(job.status)}
        </span>
        <span class="mono badge-priority">Priority ${escapeHtml(job.priority)}</span>
        <span class="badge-mono">${escapeHtml(job.type)}</span>
      </div>

      <div class="stepper">
        <div class="step ${stepState("CREATED")}">CREATED</div>
        <div class="step ${stepState("QUEUED")}">${job.status === "RETRYING" ? "RETRYING" : "QUEUED"}</div>
        <div class="step ${stepState("RUNNING")}">RUNNING</div>
        <div class="step ${stepState("DONE")}">${doneLabel}</div>
      </div>

      ${leaseHtml}

      <div class="meta-grid">
        <div class="meta-box">
          <span>Attempts</span>
          <strong class="mono">${escapeHtml(job.attempts)} / ${escapeHtml(job.maxAttempts)}</strong>
        </div>
        <div class="meta-box">
          <span>Dispatched to Kafka</span>
          <strong class="mono">${job.dispatched ? "Yes" : "Pending"}</strong>
        </div>
        <div class="meta-box" style="grid-column:1 / -1">
          <span>Idempotency Key</span>
          <strong class="mono">${escapeHtml(job.idempotencyKey || "—")}</strong>
        </div>
        <div class="meta-box">
          <span>Created At</span>
          <strong>${escapeHtml(formatDateTime(job.createdAt))}</strong>
        </div>
        <div class="meta-box">
          <span>Updated At</span>
          <strong>${escapeHtml(formatDateTime(job.updatedAt))}</strong>
        </div>
        ${job.scheduledAt ? `
          <div class="meta-box" style="grid-column:1 / -1">
            <span>Scheduled At</span>
            <strong>${escapeHtml(formatDateTime(job.scheduledAt))}</strong>
          </div>` : ""}
      </div>

      <div>
        <div class="label-row">
          <span class="muted-xs" style="margin:0;text-transform:uppercase;font-weight:600">Payload</span>
          <button type="button" class="text-btn" id="copyPayloadBtn">Copy JSON</button>
        </div>
        <pre class="payload-pre">${escapeHtml(prettyJson(job.payload))}</pre>
      </div>
    `;

    document.getElementById("copyPayloadBtn")?.addEventListener("click", () => {
      navigator.clipboard?.writeText(prettyJson(job.payload));
      toast("Payload copied.", "success");
    });
  }

  function openDrawer(jobId) {
    state.selectedJobId = jobId;
    el.drawerBackdrop.classList.remove("hidden");
    el.jobDrawer.classList.remove("hidden");
    el.jobDrawer.setAttribute("aria-hidden", "false");
    renderDrawer();
  }

  function closeDrawer() {
    state.selectedJobId = null;
    el.drawerBackdrop.classList.add("hidden");
    el.jobDrawer.classList.add("hidden");
    el.jobDrawer.setAttribute("aria-hidden", "true");
  }

  function renderAll() {
    renderMetrics();
    renderTable();
    if (state.selectedJobId) renderDrawer();
  }

  /* -------------------- Mode & Polling -------------------- */

  function stopTimers() {
    clearInterval(state.pollTimer);
    clearInterval(state.demoTimer);
    clearInterval(state.tickerTimer);
    state.pollTimer = null;
    state.demoTimer = null;
    state.tickerTimer = null;
  }

  function startTimers() {
    stopTimers();

    if (state.mode === "demo") {
      state.demoTimer = setInterval(() => {
        if (el.autoRefreshToggle.checked) tickDemoSimulation();
      }, 1000);
    } else {
      state.pollTimer = setInterval(() => {
        if (el.autoRefreshToggle.checked) refreshLiveData();
      }, 3000);
    }

    state.tickerTimer = setInterval(() => {
      if (!state.selectedJobId) return;
      const job = state.jobs.find((j) => j.id === state.selectedJobId);
      if (!job) return;
      const leaseEl = document.getElementById("leaseCountdown");
      if (leaseEl && job.leaseExpiresAt) {
        leaseEl.textContent = `Lease expires in: ${secondsUntil(job.leaseExpiresAt) ?? 0}s`;
      }
      const retryEl = document.getElementById("retryCountdown");
      if (retryEl && job.nextRetryAt) {
        retryEl.textContent = `Next retry in: ${secondsUntil(job.nextRetryAt) ?? 0}s`;
      }
    }, 1000);
  }

  async function setMode(mode) {
    state.mode = mode;
    localStorage.setItem(STORAGE_KEYS.mode, mode);
    el.modeDemoBtn.classList.toggle("active", mode === "demo");
    el.modeLiveBtn.classList.toggle("active", mode === "live");
    hideSubmitAlert();
    closeDrawer();

    if (mode === "demo") {
      state.health = "demo";
      el.healthDot.className = "dot demo";
      el.healthText.textContent = "Demo Mode";
      seedDemoData();
      updateModeBanner();
      renderAll();
    } else {
      state.jobs = [];
      state.stats = { total: 0, maxQueued: 100, counts: {} };
      renderAll();
      await refreshLiveData();
    }
    startTimers();
  }

  /* -------------------- Init -------------------- */

  function init() {
    el.apiBaseUrl.value = state.apiUrl;
    el.idempotencyKey.value = uuid();

    el.modeDemoBtn.addEventListener("click", () => setMode("demo"));
    el.modeLiveBtn.addEventListener("click", () => setMode("live"));

    el.toggleSettingsBtn.addEventListener("click", () => {
      const hidden = el.settingsBar.classList.toggle("hidden");
      el.toggleSettingsBtn.setAttribute("aria-expanded", String(!hidden));
    });

    el.saveUrlBtn.addEventListener("click", () => {
      const url = normalizeBaseUrl(el.apiBaseUrl.value);
      if (!url) {
        toast("Enter a valid backend URL.", "warn");
        return;
      }
      state.apiUrl = url;
      localStorage.setItem(STORAGE_KEYS.apiUrl, url);
      if (state.mode !== "live") setMode("live");
      else refreshLiveData();
      toast(`Target API set to ${url}`, "success");
    });

    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.dataset.preset;
        const resolved = preset === "same-origin" ? window.location.origin : preset;
        el.apiBaseUrl.value = resolved;
        state.apiUrl = resolved;
        localStorage.setItem(STORAGE_KEYS.apiUrl, resolved);
        if (state.mode === "live") refreshLiveData();
      });
    });

    el.jobPriority.addEventListener("input", () => {
      el.priorityValue.textContent = el.jobPriority.value;
    });

    el.insertSampleBtn.addEventListener("click", () => {
      const samples = {
        REPORT_GENERATION: { reportName: "q4-revenue-summary", format: "PDF", includeCharts: true },
        EMAIL_DISPATCH: { template: "weekly-digest", recipients: 120 },
        DATA_EXPORT: { table: "audit_logs", windowDays: 30 },
      };
      el.jobPayload.value = JSON.stringify(samples[el.jobType.value] || samples.REPORT_GENERATION, null, 2);
      el.payloadError.classList.add("hidden");
    });

    document.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.execMode = btn.dataset.exec;
        el.scheduleGroup.classList.toggle("hidden", state.execMode !== "scheduled");
      });
    });

    el.regenKeyBtn.addEventListener("click", () => {
      el.idempotencyKey.value = uuid();
    });

    el.submitJobForm.addEventListener("submit", submitJob);
    el.lookupForm.addEventListener("submit", lookupJob);

    el.refreshNowBtn.addEventListener("click", () => {
      if (state.mode === "live") refreshLiveData();
      else tickDemoSimulation();
      toast("Refreshed.", "info");
    });

    el.statusFilters.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-status]");
      if (!btn) return;
      el.statusFilters.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      btn.classList.add("active");
      state.statusFilter = btn.dataset.status;
      if (state.mode === "live") refreshLiveData();
      else renderTable();
    });

    el.searchInput.addEventListener("input", () => {
      state.search = el.searchInput.value;
      if (state.mode === "live") {
        clearTimeout(state.searchDebounce);
        state.searchDebounce = setTimeout(refreshLiveData, 250);
      } else {
        renderTable();
      }
    });

    el.closeDrawerBtn.addEventListener("click", closeDrawer);
    el.drawerBackdrop.addEventListener("click", closeDrawer);
    el.drawerRefreshBtn.addEventListener("click", async () => {
      if (state.mode === "live") await refreshLiveData();
      renderDrawer();
    });
    el.drawerCancelBtn.addEventListener("click", () => {
      if (state.selectedJobId) cancelJob(state.selectedJobId);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && state.selectedJobId) closeDrawer();
    });

    setMode(state.mode);
  }

  init();
})();
