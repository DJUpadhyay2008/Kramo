/* Authenticated barber / shop-owner operational dashboard. */

import { apiRequest, setToken, subscribeEvents } from "../api.js";
import { icon } from "../icons.js";
import {
  escapeHtml,
  formatInr,
  formatTimestamp,
  formatWaitEstimate,
  openModal,
  showToast,
  statusBadge,
} from "../utils.js";

export async function renderBarberDashboard(container, _params, navigate) {
  document.title = "Barber Dashboard | Kramo";
  container.innerHTML = `<div class="container loading-state">Loading shop dashboard...</div>`;

  let me;
  try {
    me = await apiRequest("/api/auth/me");
  } catch {
    setToken("");
    navigate("/barber/login");
    return;
  }

  if (!me?.branches || me.branches.length === 0) {
    container.innerHTML = `
      <div class="container" style="padding:48px 24px;">
        <div class="alert alert-error">No barber shop is assigned to this account.</div>
      </div>
    `;
    return;
  }

  const state = {
    slug: me.branches[0].slug,
    activeTab: "approvals", // approvals | queue | appointments | barbers | services | settings | history
    apptFilter: "all", // all | today
    dash: null,
    liveConnected: false,
    initializedTab: false,
  };

  async function loadDashboard() {
    try {
      state.dash = await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/dashboard`);
      if (!state.initializedTab) {
        state.initializedTab = true;
        if ((state.dash.summary?.pending_approval_count || 0) === 0) {
          state.activeTab = "queue";
        }
      }
      render();
    } catch (err) {
      if (err.status === 401) {
        setToken("");
        navigate("/barber/login");
        return;
      }
      container.innerHTML = `
        <div class="container" style="padding:48px 24px;">
          <div class="alert alert-error">${icon("alertCircle", "icon-sm")}<span>${escapeHtml(err.message)}</span></div>
        </div>
      `;
    }
  }

  function render() {
    const d = state.dash;
    const b = d.branch;
    const s = d.summary;

    container.innerHTML = `
      <div class="dash-header-bar">
        <div class="container dash-header-inner">
          <div>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <h1 style="margin:0; font-size:1.35rem; letter-spacing:-0.015em;">${escapeHtml(b.name)}</h1>
              ${!b.is_open ? statusBadge("Closed") : b.queue_paused ? statusBadge("Paused") : statusBadge("Open")}
              ${b.is_demo ? '<span class="badge">Demo shop</span>' : ""}
              <span class="badge">${escapeHtml(d.data_source === "live_supabase_postgres" ? "Supabase DB" : d.data_source === "live_postgres" ? "PostgreSQL" : "Local SQLite")}</span>
            </div>
            <div style="font-size:0.82rem; color:var(--ink-muted); margin-top:4px; display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
              <span>Signed in as ${escapeHtml(me.user.full_name)} (${escapeHtml(me.user.role)})</span>
              <span>${escapeHtml(b.area)}, Vadodara</span>
              <span class="live-indicator" id="dash-live-indicator">
                <span class="live-square ${state.liveConnected ? "" : "offline"}"></span>
                ${state.liveConnected ? "Live updates" : "Manual refresh"}
              </span>
            </div>
          </div>

          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="btn-add-walkin">${icon("plus", "icon-sm")} Add walk-in</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-pause">
              ${b.queue_paused ? `${icon("play", "icon-sm")} Resume queue` : `${icon("pause", "icon-sm")} Pause queue`}
            </button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-open">
              ${b.is_open ? "Close shop" : "Open shop"}
            </button>
            <a href="/shops/${escapeHtml(b.slug)}" data-link class="btn btn-secondary btn-sm">Customer view</a>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-logout">${icon("logOut", "icon-sm")} Sign out</button>
          </div>
        </div>
      </div>

      <div class="container" style="padding-bottom:56px;">
        ${
          b.queue_paused
            ? `<div class="alert alert-warning" style="margin-top:18px;">${icon("pause", "icon-sm")}<span><strong>Queue is paused:</strong> ${escapeHtml(b.pause_reason || "New walk-in tickets are temporarily blocked.")} Click "Resume queue" when ready.</span></div>`
            : ""
        }

        ${
          d.pending_approvals && d.pending_approvals.length > 0
            ? `<section class="panel" style="margin-top:18px; margin-bottom:0; border-color:var(--brass-border); background:var(--brass-soft);" aria-label="Pending admin approval requests">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:12px;">
                  <div style="display:flex; align-items:center; gap:8px;">
                    ${icon("clock", "icon-sm")}
                    <strong style="font-size:0.95rem; color:#5a3918;">${escapeHtml(d.pending_approvals.length)} pending request${d.pending_approvals.length === 1 ? "" : "s"} waiting for your decision</strong>
                  </div>
                  ${state.activeTab !== "approvals" ? '<button type="button" class="btn btn-secondary btn-sm" id="btn-jump-approvals">Open Approvals tab</button>' : ""}
                </div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                  ${d.pending_approvals
                    .slice(0, 5)
                    .map(
                      (item) => `
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; background:var(--surface); border:1px solid var(--brass-border); border-radius:3px; padding:10px 12px;">
                        <div style="font-size:0.86rem;">
                          <span class="mono" style="font-weight:700;">${escapeHtml(item.ticket_code)}</span>
                          &middot; <strong>${escapeHtml(item.customer_name)}</strong>
                          &middot; ${escapeHtml(item.kind === "appointment" ? `Appointment (${item.scheduled_date} at ${item.scheduled_time} IST)` : "Walk-in queue")}
                          &middot; <span style="color:var(--ink-secondary);">${escapeHtml(item.service_name)} (${escapeHtml(item.duration_minutes)} min)</span>
                        </div>
                        <div style="display:flex; gap:8px; flex-shrink:0;">
                          <button type="button" class="btn btn-primary btn-sm" data-app-kind="${escapeHtml(item.kind)}" data-app-id="${escapeHtml(item.id)}" data-app-code="${escapeHtml(item.ticket_code)}" ${d.can_approve ? "" : "disabled"}>Accept</button>
                          <button type="button" class="btn btn-danger btn-sm" data-dec-kind="${escapeHtml(item.kind)}" data-dec-id="${escapeHtml(item.id)}" data-dec-code="${escapeHtml(item.ticket_code)}" ${d.can_approve ? "" : "disabled"}>Decline</button>
                        </div>
                      </div>
                    `
                    )
                    .join("")}
                </div>
              </section>`
            : ""
        }

        <div class="dash-metric-rail">
          <div class="dash-metric">
            <div class="dash-metric-label">Pending approval</div>
            <div class="dash-metric-num">${escapeHtml(s.pending_approval_count)}</div>
            <div class="dash-metric-sub">Awaiting admin review</div>
          </div>
          <div class="dash-metric">
            <div class="dash-metric-label">Waiting in queue</div>
            <div class="dash-metric-num">${escapeHtml(s.waiting_count)}</div>
            <div class="dash-metric-sub">${escapeHtml(formatWaitEstimate(s.estimated_wait_minutes, s.estimate_note))}</div>
          </div>
          <div class="dash-metric">
            <div class="dash-metric-label">In service</div>
            <div class="dash-metric-num">${escapeHtml(s.in_service_count)}</div>
            <div class="dash-metric-sub">Active chairs right now</div>
          </div>
          <div class="dash-metric">
            <div class="dash-metric-label">Appointments today</div>
            <div class="dash-metric-num">${escapeHtml(s.confirmed_today_count)}</div>
            <div class="dash-metric-sub">Confirmed or arrived (${escapeHtml(d.today_ist)})</div>
          </div>
          <div class="dash-metric">
            <div class="dash-metric-label">Barbers on duty</div>
            <div class="dash-metric-num">${escapeHtml(s.active_barbers_count)}</div>
            <div class="dash-metric-sub">${escapeHtml(s.available_barbers_count)} available now</div>
          </div>
        </div>

        <div class="tabs" role="tablist">
          ${[
            ["approvals", `Approvals (${s.pending_approval_count})`],
            ["queue", `Live queue (${d.queue.length})`],
            ["appointments", `Appointments (${d.appointments.length})`],
            ["barbers", "Barbers"],
            ["services", "Services"],
            ["settings", "Hours & policy"],
            ["history", "History & logs"],
          ]
            .map(
              ([key, label]) => `
              <button type="button" class="tab-btn ${state.activeTab === key ? "active" : ""}" data-dash-tab="${key}">
                ${escapeHtml(label)}
              </button>
            `
            )
            .join("")}
        </div>

        <div id="dash-tab-panel">
          ${renderTabContent(d)}
        </div>
      </div>
    `;

    bindEvents(d);
  }

  function renderTabContent(d) {
    if (state.activeTab === "approvals") return renderApprovalsTab(d);
    if (state.activeTab === "queue") return renderQueueTab(d);
    if (state.activeTab === "appointments") return renderAppointmentsTab(d);
    if (state.activeTab === "barbers") return renderBarbersTab(d);
    if (state.activeTab === "services") return renderServicesTab(d);
    if (state.activeTab === "settings") return renderSettingsTab(d);
    return renderHistoryTab(d);
  }

  function renderApprovalsTab(d) {
    const items = d.pending_approvals || [];
    if (items.length === 0) {
      return `
        <div class="empty-state">
          <h3>No pending requests</h3>
          <p>All customer appointment requests and walk-in queue requests have been reviewed.</p>
        </div>
      `;
    }

    return `
      <div class="panel" style="padding:0; overflow:hidden;">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Type</th>
                <th>Customer</th>
                <th>Service</th>
                <th>Requested slot / time</th>
                <th>Barber</th>
                <th>Notes</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              ${items
                .map(
                  (item) => `
                  <tr>
                    <td class="mono" style="font-weight:600;">${escapeHtml(item.ticket_code)}</td>
                    <td>${item.kind === "appointment" ? "Appointment" : "Walk-in queue"}</td>
                    <td>
                      <div style="font-weight:500;">${escapeHtml(item.customer_name)}</div>
                      <div class="mono" style="font-size:0.75rem; color:var(--ink-muted);">${escapeHtml(item.customer_phone_masked)}</div>
                    </td>
                    <td>
                      <div>${escapeHtml(item.service_name)}</div>
                      <div style="font-size:0.75rem; color:var(--ink-muted);">${escapeHtml(item.duration_minutes)} min${item.price_inr !== null ? ` &middot; ${escapeHtml(formatInr(item.price_inr))}` : ""}</div>
                    </td>
                    <td class="mono" style="font-size:0.8rem;">
                      ${
                        item.kind === "appointment"
                          ? `<div>${escapeHtml(item.scheduled_date)}</div><div style="font-weight:700;">${escapeHtml(item.scheduled_time)} IST</div>`
                          : `<div>${escapeHtml(formatTimestamp(item.requested_at))}</div><div style="color:var(--ink-muted);">Live queue</div>`
                      }
                    </td>
                    <td>${escapeHtml(item.preferred_barber_name)}</td>
                    <td style="font-size:0.8rem; color:var(--ink-secondary); max-width:180px;">${escapeHtml(item.notes || "-")}</td>
                    <td>
                      <div class="table-actions">
                        <button type="button" class="btn btn-primary btn-sm" data-app-kind="${escapeHtml(item.kind)}" data-app-id="${escapeHtml(item.id)}" data-app-code="${escapeHtml(item.ticket_code)}" ${d.can_approve ? "" : "disabled"}>Accept</button>
                        <button type="button" class="btn btn-danger btn-sm" data-dec-kind="${escapeHtml(item.kind)}" data-dec-id="${escapeHtml(item.id)}" data-dec-code="${escapeHtml(item.ticket_code)}" ${d.can_approve ? "" : "disabled"}>Decline</button>
                      </div>
                    </td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
      ${
        !d.can_approve
          ? '<p class="form-hint" style="margin-top:10px;">Only the shop owner/admin account can approve or decline customer requests.</p>'
          : ""
      }
    `;
  }

  function renderQueueTab(d) {
    if (d.queue.length === 0) {
      return `
        <div class="empty-state">
          <h3>Live queue is clear</h3>
          <p>Walk-in customers and checked-in appointments will appear here in real time.</p>
          <button type="button" class="btn btn-primary btn-sm" id="empty-add-walkin">Add walk-in customer</button>
        </div>
      `;
    }

    return `
      <div class="panel" style="padding:0; overflow:hidden;">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Pos</th>
                <th>Ticket</th>
                <th>Customer</th>
                <th>Service</th>
                <th>Barber</th>
                <th>Est. wait</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${d.queue
                .map(
                  (q) => `
                  <tr>
                    <td class="mono">${q.status === "In Service" ? "Chair" : `#${escapeHtml(q.position)}`}</td>
                    <td class="mono" style="font-weight:600;">${escapeHtml(q.ticket_code)}</td>
                    <td>
                      <div style="font-weight:500;">${escapeHtml(q.customer_name)}</div>
                      <div class="mono" style="font-size:0.75rem; color:var(--ink-muted);">${escapeHtml(q.customer_phone_masked)} &middot; ${escapeHtml(q.entry_type === "appointment" ? "Appt" : "Walk-in")}</div>
                    </td>
                    <td>
                      <div>${escapeHtml(q.service_name)}</div>
                      <div style="font-size:0.75rem; color:var(--ink-muted);">${escapeHtml(q.duration_minutes)} min</div>
                    </td>
                    <td>${escapeHtml(q.assigned_barber_name || q.preferred_barber_name || "Any")}</td>
                    <td class="mono" style="font-size:0.8rem;">${q.status === "In Service" ? "Serving" : escapeHtml(formatWaitEstimate(q.estimated_wait_minutes, "N/A"))}</td>
                    <td>${statusBadge(q.status)}</td>
                    <td>
                      <div class="table-actions">
                        ${q.status === "Waiting" ? `<button type="button" class="btn btn-secondary btn-sm" data-q-arrive="${q.id}">Arrived</button>` : ""}
                        ${q.status === "Waiting" || q.status === "Arrived" ? `<button type="button" class="btn btn-primary btn-sm" data-q-start="${q.id}">Start</button>` : ""}
                        ${q.status === "In Service" ? `<button type="button" class="btn btn-primary btn-sm" data-q-complete="${q.id}">Complete</button>` : ""}
                        ${q.status === "Waiting" || q.status === "Arrived" ? `<button type="button" class="btn btn-danger btn-sm" data-q-skip="${q.id}" data-q-code="${escapeHtml(q.ticket_code)}">Skip</button>` : ""}
                      </div>
                    </td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAppointmentsTab(d) {
    const filtered = state.apptFilter === "today" ? d.appointments.filter((a) => a.is_today) : d.appointments;
    return `
      <div style="display:flex; gap:8px; margin-bottom:14px; align-items:center;">
        <button type="button" class="btn btn-sm ${state.apptFilter === "all" ? "btn-dark" : "btn-secondary"}" id="filter-appt-all">All appointments (${d.appointments.length})</button>
        <button type="button" class="btn btn-sm ${state.apptFilter === "today" ? "btn-dark" : "btn-secondary"}" id="filter-appt-today">Today (${escapeHtml(d.today_ist)})</button>
      </div>
      ${
        filtered.length === 0
          ? `<div class="empty-state"><h3>No appointments in this view</h3><p>Switch to "All appointments" to inspect upcoming days.</p></div>`
          : `
        <div class="panel" style="padding:0; overflow:hidden;">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Date / Time</th>
                  <th>Ticket</th>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Barber</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map(
                    (a) => `
                    <tr>
                      <td class="mono">
                        <div>${escapeHtml(a.scheduled_date)}</div>
                        <div style="font-weight:700;">${escapeHtml(a.scheduled_time)} IST</div>
                      </td>
                      <td class="mono" style="font-weight:600;">${escapeHtml(a.ticket_code)}</td>
                      <td>
                        <div style="font-weight:500;">${escapeHtml(a.customer_name)}</div>
                        <div class="mono" style="font-size:0.75rem; color:var(--ink-muted);">${escapeHtml(a.customer_phone_masked)}</div>
                      </td>
                      <td>
                        <div>${escapeHtml(a.service_name)}</div>
                        <div style="font-size:0.75rem; color:var(--ink-muted);">${escapeHtml(a.duration_minutes)} min &middot; ${escapeHtml(formatInr(a.price_inr))}</div>
                      </td>
                      <td>${escapeHtml(a.assigned_barber_name || a.preferred_barber_name)}</td>
                      <td>${statusBadge(a.status)}</td>
                      <td>
                        <div class="table-actions">
                          ${a.status === "Pending Approval" ? `<button type="button" class="btn btn-primary btn-sm" data-app-kind="appointment" data-app-id="${a.id}" data-app-code="${escapeHtml(a.ticket_code)}" ${d.can_approve ? "" : "disabled"}>Accept</button>` : ""}
                          ${a.status === "Pending Approval" ? `<button type="button" class="btn btn-danger btn-sm" data-dec-kind="appointment" data-dec-id="${a.id}" data-dec-code="${escapeHtml(a.ticket_code)}" ${d.can_approve ? "" : "disabled"}>Decline</button>` : ""}
                          ${a.status === "Confirmed" ? `<button type="button" class="btn btn-secondary btn-sm" data-a-status="Arrived" data-a-id="${a.id}">Check in</button>` : ""}
                          ${a.status === "Confirmed" || a.status === "Arrived" ? `<button type="button" class="btn btn-primary btn-sm" data-a-status="In Service" data-a-id="${a.id}">Start</button>` : ""}
                          ${a.status === "In Service" ? `<button type="button" class="btn btn-primary btn-sm" data-a-status="Completed" data-a-id="${a.id}">Complete</button>` : ""}
                          ${a.status === "Confirmed" || a.status === "Arrived" ? `<button type="button" class="btn btn-danger btn-sm" data-a-status="No-show" data-a-id="${a.id}" data-a-code="${escapeHtml(a.ticket_code)}">No-show</button>` : ""}
                        </div>
                      </td>
                    </tr>
                  `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      `
      }
    `;
  }

  function renderBarbersTab(d) {
    return `
      <div class="panel">
        <div class="panel-header">
          <h2>Barber chair availability</h2>
          <span class="form-hint">Wait estimates recalculate immediately when statuses change</span>
        </div>
        <div class="barber-strip" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr));">
          ${d.barbers
            .map(
              (br) => `
              <div class="barber-item">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:8px;">
                  <div>
                    <div class="barber-item-name">${escapeHtml(br.name)}</div>
                    <div class="barber-item-spec" style="margin-bottom:0;">${escapeHtml(br.specialty)}</div>
                  </div>
                  ${statusBadge(br.status.replace("_", " "))}
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:10px;">
                  <button type="button" class="btn btn-sm ${br.status === "available" ? "btn-primary" : "btn-secondary"}" data-barber-id="${br.id}" data-barber-status="available">Available</button>
                  <button type="button" class="btn btn-sm ${br.status === "busy" ? "btn-dark" : "btn-secondary"}" data-barber-id="${br.id}" data-barber-status="busy">Busy</button>
                  <button type="button" class="btn btn-sm ${br.status === "off_duty" ? "btn-danger" : "btn-secondary"}" data-barber-id="${br.id}" data-barber-status="off_duty">Off duty</button>
                </div>
              </div>
            `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function renderServicesTab(d) {
    return `
      <div class="panel">
        <div class="panel-header">
          <h2>Services and durations</h2>
          <button type="button" class="btn btn-primary btn-sm" id="btn-add-service">${icon("plus", "icon-sm")} Add service</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Duration</th>
                <th>Price</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${d.services
                .map(
                  (svc) => `
                  <tr>
                    <td>
                      <div style="font-weight:600;">${escapeHtml(svc.name)}</div>
                      <div style="font-size:0.78rem; color:var(--ink-muted);">${escapeHtml(svc.description)}</div>
                    </td>
                    <td class="mono">${escapeHtml(svc.duration_minutes)} min</td>
                    <td class="mono">${escapeHtml(formatInr(svc.price_inr))}</td>
                    <td>${svc.is_active ? statusBadge("Open") : statusBadge("Closed")}</td>
                    <td>
                      <div class="table-actions">
                        <button type="button" class="btn btn-secondary btn-sm" data-svc-edit="${svc.id}">Edit</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-svc-toggle="${svc.id}" data-svc-active="${svc.is_active}">
                          ${svc.is_active ? "Disable" : "Enable"}
                        </button>
                      </div>
                    </td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderSettingsTab(d) {
    const b = d.branch;
    return `
      <div class="roles-split">
        <section class="panel" style="margin-bottom:0;">
          <div class="panel-header"><h2>Queue and no-show policy</h2></div>
          <form id="shop-settings-form">
            <div class="form-group">
              <label class="form-label" for="setting-grace">Appointment grace period (minutes)</label>
              <input type="number" id="setting-grace" class="input" min="5" max="60" value="${escapeHtml(b.grace_period_minutes)}" />
              <span class="form-hint">Time held after scheduled start before barber may mark absent and release slot.</span>
            </div>
            <div class="form-group">
              <label class="form-label" for="setting-interval">Slot interval (minutes)</label>
              <select id="setting-interval" class="select">
                ${[15, 20, 30, 45, 60]
                  .map((m) => `<option value="${m}" ${b.default_slot_interval_minutes === m ? "selected" : ""}>Every ${m} minutes</option>`)
                  .join("")}
              </select>
            </div>
            <div class="form-group">
              <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:0.9rem;">
                <input type="checkbox" id="setting-walkins" ${b.allow_walkins ? "checked" : ""} />
                Allow customers to join walk-in queue online
              </label>
            </div>
            <button type="submit" class="btn btn-primary">Save policy settings</button>
          </form>
        </section>

        <section class="panel" style="margin-bottom:0;">
          <div class="panel-header"><h2>Opening hours</h2></div>
          <form id="shop-hours-form">
            ${d.hours
              .map(
                (h) => `
                <div style="display:grid; grid-template-columns:100px 1fr 1fr auto; gap:8px; align-items:center; margin-bottom:10px; font-size:0.86rem;">
                  <strong>${escapeHtml(h.day_name)}</strong>
                  <input type="time" class="input" style="padding:6px 8px;" data-hr-open="${h.day_of_week}" value="${escapeHtml(h.open_time)}" ${h.is_closed ? "disabled" : ""} />
                  <input type="time" class="input" style="padding:6px 8px;" data-hr-close="${h.day_of_week}" value="${escapeHtml(h.close_time)}" ${h.is_closed ? "disabled" : ""} />
                  <label style="display:flex; align-items:center; gap:5px; white-space:nowrap;">
                    <input type="checkbox" data-hr-closed="${h.day_of_week}" ${h.is_closed ? "checked" : ""} /> Closed
                  </label>
                </div>
              `
              )
              .join("")}
            <button type="submit" class="btn btn-primary" style="margin-top:8px;">Save opening hours</button>
          </form>
        </section>
      </div>
    `;
  }

  function renderHistoryTab(d) {
    return `
      <div class="panel">
        <div class="panel-header">
          <h2>Booking history and audit log</h2>
          <span class="form-hint">Tracks bookings, check-ins, skips, and released slots</span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Ticket</th>
                <th>Event</th>
                <th>Transition</th>
                <th>Actor</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              ${d.history
                .map(
                  (h) => `
                  <tr>
                    <td class="mono" style="font-size:0.78rem; white-space:nowrap;">${escapeHtml(formatTimestamp(h.created_at))}</td>
                    <td class="mono" style="font-weight:600;">${escapeHtml(h.ticket_code)}</td>
                    <td>${escapeHtml(h.event_type)}</td>
                    <td style="font-size:0.8rem;">${h.previous_status ? `${escapeHtml(h.previous_status)} -> ` : ""}${escapeHtml(h.new_status)}</td>
                    <td style="font-size:0.8rem;">${escapeHtml(h.actor_name)}</td>
                    <td style="font-size:0.8rem; color:var(--ink-secondary);">${escapeHtml(h.details)}</td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h2>Reminder notification log (simulated)</h2>
          <span class="badge">Demo log only</span>
        </div>
        <p class="form-hint" style="margin-top:0;">No SMS or WhatsApp gateway is connected in this local demo. Notifications are recorded here for workflow verification.</p>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Ticket</th>
                <th>Recipient</th>
                <th>Message</th>
              </tr>
            </thead>
            <tbody>
              ${
                d.notifications.length === 0
                  ? '<tr><td colspan="4" style="color:var(--ink-muted);">No notification logs yet.</td></tr>'
                  : d.notifications
                      .map(
                        (n) => `
                        <tr>
                          <td class="mono" style="font-size:0.78rem; white-space:nowrap;">${escapeHtml(formatTimestamp(n.created_at))}</td>
                          <td class="mono">${escapeHtml(n.ticket_code || "-")}</td>
                          <td class="mono" style="font-size:0.8rem;">${escapeHtml(n.recipient_masked)}</td>
                          <td style="font-size:0.82rem;">${escapeHtml(n.message)}</td>
                        </tr>
                      `
                      )
                      .join("")
              }
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function openWalkInModal(d) {
    const activeServices = d.services.filter((svc) => svc.is_active);
    openModal(
      "Add walk-in customer",
      `
        <form id="walkin-modal-form">
          <div class="form-group">
            <label class="form-label" for="wi-name">Customer name</label>
            <input type="text" id="wi-name" class="input" required placeholder="e.g. Nikhil Rao" />
          </div>
          <div class="form-group">
            <label class="form-label" for="wi-phone">Phone number</label>
            <input type="tel" id="wi-phone" class="input" required placeholder="+91 98250 12345" />
          </div>
          <div class="form-group">
            <label class="form-label" for="wi-service">Service</label>
            <select id="wi-service" class="select">
              ${activeServices.map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (${escapeHtml(s.duration_minutes)} min, ${escapeHtml(formatInr(s.price_inr))})</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="wi-barber">Preferred barber</label>
            <select id="wi-barber" class="select">
              <option value="">Any available barber</option>
              ${d.barbers.map((br) => `<option value="${br.id}">${escapeHtml(br.name)} (${escapeHtml(br.status.replace("_", " "))})</option>`).join("")}
            </select>
          </div>
          <div style="display:flex; gap:10px; justify-content:flex-end;">
            <button type="submit" class="btn btn-primary">Add to queue</button>
          </div>
        </form>
      `,
      (close) => {
        document.getElementById("walkin-modal-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          try {
            const barberVal = document.getElementById("wi-barber").value;
            const res = await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/walk-in`, {
              method: "POST",
              body: {
                customer_name: document.getElementById("wi-name").value,
                customer_phone: document.getElementById("wi-phone").value,
                service_id: Number(document.getElementById("wi-service").value),
                preferred_barber_id: barberVal ? Number(barberVal) : null,
              },
            });
            close();
            showToast(`Walk-in added: ${res.ticket_code}`);
            await loadDashboard();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      }
    );
  }

  function openServiceModal(svc = null) {
    openModal(
      svc ? `Edit service: ${svc.name}` : "Add new service",
      `
        <form id="service-modal-form">
          <div class="form-group">
            <label class="form-label" for="svc-name">Service name</label>
            <input type="text" id="svc-name" class="input" required value="${escapeHtml(svc?.name || "")}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="svc-desc">Description</label>
            <input type="text" id="svc-desc" class="input" value="${escapeHtml(svc?.description || "")}" />
          </div>
          <div class="form-row-2">
            <div class="form-group">
              <label class="form-label" for="svc-dur">Duration (minutes)</label>
              <input type="number" id="svc-dur" class="input" min="5" max="240" required value="${escapeHtml(svc?.duration_minutes || 30)}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="svc-price">Price (INR)</label>
              <input type="number" id="svc-price" class="input" min="0" max="50000" required value="${escapeHtml(svc?.price_inr ?? 200)}" />
            </div>
          </div>
          <div style="display:flex; justify-content:flex-end;">
            <button type="submit" class="btn btn-primary">${svc ? "Save changes" : "Create service"}</button>
          </div>
        </form>
      `,
      (close) => {
        document.getElementById("service-modal-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          const body = {
            name: document.getElementById("svc-name").value,
            description: document.getElementById("svc-desc").value,
            duration_minutes: Number(document.getElementById("svc-dur").value),
            price_inr: Number(document.getElementById("svc-price").value),
          };
          try {
            if (svc) {
              await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/services/${svc.id}`, {
                method: "PATCH",
                body,
              });
            } else {
              await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/services`, {
                method: "POST",
                body,
              });
            }
            close();
            showToast(svc ? "Service updated." : "Service added.");
            await loadDashboard();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      }
    );
  }

  function bindEvents(d) {
    document.querySelectorAll("[data-dash-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.getAttribute("data-dash-tab");
        render();
      });
    });

    document.getElementById("btn-jump-approvals")?.addEventListener("click", () => {
      state.activeTab = "approvals";
      render();
    });

    container.querySelectorAll("[data-app-kind]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const kind = btn.dataset.appKind;
        const id = btn.dataset.appId;
        const code = btn.dataset.appCode;
        btn.disabled = true;
        const path = kind === "appointment"
          ? `/api/barber/shops/${encodeURIComponent(state.slug)}/appointments/${id}/approve`
          : `/api/barber/shops/${encodeURIComponent(state.slug)}/queue/${id}/approve`;
        try {
          await apiRequest(path, { method: "POST" });
          showToast(kind === "appointment" ? `Accepted appointment ${code}.` : `Accepted queue request ${code}.`);
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
          btn.disabled = false;
        }
      });
    });

    container.querySelectorAll("[data-dec-kind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kind = btn.dataset.decKind;
        const id = btn.dataset.decId;
        const code = btn.dataset.decCode;
        openModal(
          `Decline request ${code}`,
          `
            <p style="margin-top:0; font-size:0.88rem; color:var(--ink-secondary);">
              ${kind === "appointment" ? "Declining releases this appointment slot immediately so another customer can request it." : "This customer will not be added to the live queue."}
            </p>
            <div class="form-group">
              <label class="form-label" for="decline-reason-input">Reason (shown to customer)</label>
              <input type="text" id="decline-reason-input" class="input" maxlength="240" value="No barber available at the requested time" />
            </div>
            <div style="display:flex; gap:10px; justify-content:flex-end;">
              <button type="button" class="btn btn-secondary" id="decline-cancel-btn">Cancel</button>
              <button type="button" class="btn btn-danger" id="decline-confirm-btn">Decline request</button>
            </div>
          `,
          (close) => {
            document.getElementById("decline-cancel-btn")?.addEventListener("click", close);
            document.getElementById("decline-confirm-btn")?.addEventListener("click", async (ev) => {
              ev.target.disabled = true;
              const reason = document.getElementById("decline-reason-input").value.trim() || "Request declined by shop admin";
              const path = kind === "appointment"
                ? `/api/barber/shops/${encodeURIComponent(state.slug)}/appointments/${id}/decline`
                : `/api/barber/shops/${encodeURIComponent(state.slug)}/queue/${id}/decline`;
              try {
                await apiRequest(path, { method: "POST", body: { reason } });
                close();
                showToast(`Declined request ${code}.`);
                await loadDashboard();
              } catch (err) {
                showToast(err.message, true);
                ev.target.disabled = false;
              }
            });
          }
        );
      });
    });

    document.getElementById("btn-add-walkin")?.addEventListener("click", () => openWalkInModal(d));
    document.getElementById("empty-add-walkin")?.addEventListener("click", () => openWalkInModal(d));

    document.getElementById("btn-logout")?.addEventListener("click", async () => {
      try {
        await apiRequest("/api/auth/logout", { method: "POST" });
      } catch {
        // ignore
      }
      setToken("");
      navigate("/barber/login");
    });

    document.getElementById("btn-toggle-pause")?.addEventListener("click", async () => {
      if (d.branch.queue_paused) {
        try {
          await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/queue-toggle`, {
            method: "PATCH",
            body: { queue_paused: false, pause_reason: "" },
          });
          showToast("Queue resumed.");
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
        }
      } else {
        openModal(
          "Pause walk-in queue",
          `
            <p style="margin-top:0; font-size:0.88rem; color:var(--ink-secondary);">Customers will see this note and new walk-in tickets will be temporarily paused. Existing bookings stay active.</p>
            <div class="form-group">
              <label class="form-label" for="pause-reason-input">Reason (shown to customers)</label>
              <input type="text" id="pause-reason-input" class="input" value="Short break. Reopening shortly." maxlength="200" />
            </div>
            <div style="display:flex; justify-content:flex-end;">
              <button type="button" class="btn btn-dark" id="confirm-pause-btn">Pause queue</button>
            </div>
          `,
          (close) => {
            document.getElementById("confirm-pause-btn").addEventListener("click", async () => {
              try {
                await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/queue-toggle`, {
                  method: "PATCH",
                  body: {
                    queue_paused: true,
                    pause_reason: document.getElementById("pause-reason-input").value,
                  },
                });
                close();
                showToast("Queue paused.");
                await loadDashboard();
              } catch (err) {
                showToast(err.message, true);
              }
            });
          }
        );
      }
    });

    document.getElementById("btn-toggle-open")?.addEventListener("click", async () => {
      try {
        await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/settings`, {
          method: "PATCH",
          body: { is_open: !d.branch.is_open },
        });
        showToast(d.branch.is_open ? "Shop marked closed." : "Shop marked open.");
        await loadDashboard();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Queue actions
    container.querySelectorAll("[data-q-arrive]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/queue/${btn.dataset.qArrive}/arrive`, { method: "POST" });
          showToast("Marked customer arrived.");
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    container.querySelectorAll("[data-q-start]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const entryId = btn.dataset.qStart;
        const onDuty = d.barbers.filter((br) => br.status !== "off_duty");
        openModal(
          "Start service",
          `
            <div class="form-group">
              <label class="form-label" for="start-barber-select">Assign barber</label>
              <select id="start-barber-select" class="select">
                <option value="">Auto-assign available barber</option>
                ${onDuty.map((br) => `<option value="${br.id}">${escapeHtml(br.name)} (${escapeHtml(br.status)})</option>`).join("")}
              </select>
            </div>
            <div style="display:flex; justify-content:flex-end;">
              <button type="button" class="btn btn-primary" id="confirm-start-btn">Start now</button>
            </div>
          `,
          (close) => {
            document.getElementById("confirm-start-btn").addEventListener("click", async () => {
              const val = document.getElementById("start-barber-select").value;
              try {
                await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/queue/${entryId}/start`, {
                  method: "POST",
                  body: { barber_id: val ? Number(val) : null },
                });
                close();
                showToast("Service started.");
                await loadDashboard();
              } catch (err) {
                showToast(err.message, true);
              }
            });
          }
        );
      });
    });

    container.querySelectorAll("[data-q-complete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/queue/${btn.dataset.qComplete}/complete`, { method: "POST" });
          showToast("Service completed.");
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    container.querySelectorAll("[data-q-skip]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openModal(
          `Skip ${btn.dataset.qCode}`,
          `
            <p style="margin-top:0; font-size:0.88rem; color:var(--ink-secondary);">Record why this entry is skipped without assuming intent. Any linked appointment slot will be released.</p>
            <div class="form-group">
              <label class="form-label" for="skip-status">Mark as</label>
              <select id="skip-status" class="select">
                <option value="No-show">No-show (absent when called)</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="skip-reason">Note</label>
              <input type="text" id="skip-reason" class="input" value="Customer not present after grace period" />
            </div>
            <div style="display:flex; justify-content:flex-end;">
              <button type="button" class="btn btn-danger" id="confirm-skip-btn">Confirm</button>
            </div>
          `,
          (close) => {
            document.getElementById("confirm-skip-btn").addEventListener("click", async () => {
              try {
                await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/queue/${btn.dataset.qSkip}/skip`, {
                  method: "POST",
                  body: {
                    mark_as: document.getElementById("skip-status").value,
                    reason: document.getElementById("skip-reason").value,
                  },
                });
                close();
                showToast("Entry updated and logged.");
                await loadDashboard();
              } catch (err) {
                showToast(err.message, true);
              }
            });
          }
        );
      });
    });

    // Appointments tab
    document.getElementById("filter-appt-today")?.addEventListener("click", () => {
      state.apptFilter = "today";
      render();
    });
    document.getElementById("filter-appt-all")?.addEventListener("click", () => {
      state.apptFilter = "all";
      render();
    });

    container.querySelectorAll("[data-a-status]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const target = btn.dataset.aStatus;
        const apptId = btn.dataset.aId;
        try {
          await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/appointments/${apptId}/status`, {
            method: "PATCH",
            body: {
              status: target,
              reason: target === "No-show" ? "Marked absent after grace period; slot released." : "",
            },
          });
          showToast(target === "No-show" ? "Marked no-show and slot released." : `Appointment updated to ${target}.`);
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    // Barber availability
    container.querySelectorAll("[data-barber-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/barbers/${btn.dataset.barberId}`, {
            method: "PATCH",
            body: { status: btn.dataset.barberStatus },
          });
          showToast("Barber status updated.");
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    // Services
    document.getElementById("btn-add-service")?.addEventListener("click", () => openServiceModal(null));
    container.querySelectorAll("[data-svc-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const svc = d.services.find((s) => s.id === Number(btn.dataset.svcEdit));
        if (svc) openServiceModal(svc);
      });
    });
    container.querySelectorAll("[data-svc-toggle]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const isActive = btn.dataset.svcActive === "true";
        try {
          await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/services/${btn.dataset.svcToggle}`, {
            method: "PATCH",
            body: { is_active: !isActive },
          });
          showToast(isActive ? "Service disabled." : "Service enabled.");
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    // Policy settings
    document.getElementById("shop-settings-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/settings`, {
          method: "PATCH",
          body: {
            grace_period_minutes: Number(document.getElementById("setting-grace").value),
            default_slot_interval_minutes: Number(document.getElementById("setting-interval").value),
            allow_walkins: document.getElementById("setting-walkins").checked,
          },
        });
        showToast("Policy settings saved.");
        await loadDashboard();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Hours
    container.querySelectorAll("[data-hr-closed]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const day = chk.dataset.hrClosed;
        const openEl = container.querySelector(`[data-hr-open="${day}"]`);
        const closeEl = container.querySelector(`[data-hr-close="${day}"]`);
        if (openEl) openEl.disabled = chk.checked;
        if (closeEl) closeEl.disabled = chk.checked;
      });
    });

    document.getElementById("shop-hours-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const hours = d.hours.map((h) => {
        const closed = container.querySelector(`[data-hr-closed="${h.day_of_week}"]`).checked;
        return {
          day_of_week: h.day_of_week,
          open_time: container.querySelector(`[data-hr-open="${h.day_of_week}"]`).value || h.open_time,
          close_time: container.querySelector(`[data-hr-close="${h.day_of_week}"]`).value || h.close_time,
          is_closed: closed,
        };
      });
      try {
        await apiRequest(`/api/barber/shops/${encodeURIComponent(state.slug)}/hours`, {
          method: "PUT",
          body: { hours },
        });
        showToast("Opening hours updated.");
        await loadDashboard();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  await loadDashboard();

  const unsubscribe = subscribeEvents(
    `branch:${state.slug}`,
    (evt) => {
      if (evt?.type === "appointment_requested" || evt?.type === "queue_requested") {
        const code = evt.payload?.ticket_code || "";
        const label = evt.type === "appointment_requested" ? "appointment" : "walk-in queue";
        showToast(`New ${label} request ${code}. Accept or decline in the Approvals panel.`);
      }
      // Avoid overwriting an open modal or active text input
      if (!document.getElementById("active-modal-backdrop") && state.activeTab !== "settings") {
        loadDashboard();
      }
    },
    (connected) => {
      state.liveConnected = connected;
      const el = document.getElementById("dash-live-indicator");
      if (el) {
        el.innerHTML = connected
          ? '<span class="live-square"></span>Live updates'
          : '<span class="live-square offline"></span>Manual refresh';
      }
    }
  );

  return unsubscribe;
}
