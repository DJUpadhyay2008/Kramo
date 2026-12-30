/* Shop detail page: services, barbers, hours, anonymized queue board, book appointment, and join walk-in queue. */

import { apiRequest, subscribeEvents } from "../api.js";
import { icon } from "../icons.js";
import {
  escapeHtml,
  formatDateLabel,
  formatInr,
  formatWaitEstimate,
  saveTicketRef,
  showToast,
  statusBadge,
} from "../utils.js";

export async function renderShopDetail(container, params, navigate) {
  const slug = params.slug;
  container.innerHTML = `<div class="container loading-state">Loading shop details...</div>`;

  let meta;
  let shop;
  try {
    [meta, shop] = await Promise.all([
      apiRequest("/api/meta"),
      apiRequest(`/api/shops/${encodeURIComponent(slug)}`),
    ]);
  } catch (err) {
    container.innerHTML = `
      <div class="container" style="padding:48px 24px;">
        <div class="alert alert-error">${icon("alertCircle", "icon-sm")}<span>${escapeHtml(err.message)}</span></div>
        <p style="margin-top:16px;"><a href="/shops" data-link class="btn btn-secondary">Back to all shops</a></p>
      </div>
    `;
    return;
  }

  document.title = `${shop.name} | Kramo Barber Edition`;

  const state = {
    mode: "appointment", // appointment | queue
    selectedServiceId: shop.services[0]?.id || null,
    selectedBarberId: "",
    selectedDate: meta.bookable_dates?.[0] || meta.today_ist,
    selectedTime: "",
    slotsData: null,
  };

  function renderPage() {
    const queueBadge = !shop.is_open
      ? statusBadge("Closed")
      : shop.queue_paused
        ? statusBadge("Paused")
        : statusBadge("Open");

    const selectedService = shop.services.find((s) => s.id === state.selectedServiceId) || shop.services[0];
    const walkinAvailable = shop.is_open && shop.allow_walkins && !shop.queue_paused;

    container.innerHTML = `
      <div class="page-header">
        <div class="container">
          <div class="breadcrumb">
            <a href="/" data-link>Home</a>
            <span>/</span>
            <a href="/shops" data-link>Shops</a>
            <span>/</span>
            <span>${escapeHtml(shop.name)}</span>
          </div>
          <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:16px; flex-wrap:wrap;">
            <div>
              <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:6px;">
                <h1 style="margin:0;">${escapeHtml(shop.name)}</h1>
                ${queueBadge}
                ${shop.is_demo ? '<span class="badge">Sample demo data</span>' : ""}
              </div>
              <p>${escapeHtml(shop.address)}</p>
              <div class="shop-meta-line" style="margin-top:10px;">
                <span>${icon("phone", "icon-sm")} ${escapeHtml(shop.phone)}</span>
                <span>${icon("clock", "icon-sm")} Grace period: ${escapeHtml(shop.grace_period_minutes)} min</span>
                <span class="live-indicator" id="detail-live-indicator"><span class="live-square offline"></span>Connecting...</span>
              </div>
            </div>
            <div style="text-align:right;">
              <span class="stat-item-label">Current wait estimate</span>
              <div style="font-size:1.35rem; font-weight:700; font-variant-numeric:tabular-nums;">
                ${escapeHtml(
                  !shop.is_open
                    ? "Closed"
                    : shop.queue_paused
                      ? "Queue paused"
                      : formatWaitEstimate(shop.queue.estimated_wait_minutes, shop.queue.estimate_note)
                )}
              </div>
              <span class="form-hint">Estimate only, not guaranteed</span>
            </div>
          </div>
          ${
            shop.queue_paused
              ? `<div class="alert alert-warning" style="margin-top:16px;">${icon("pause", "icon-sm")}<div><strong>Walk-in queue is paused:</strong> ${escapeHtml(shop.pause_reason || "The shop is temporarily pausing new walk-in tickets.")} Advance appointments are still open.</div></div>`
              : ""
          }
        </div>
      </div>

      <div class="container detail-layout">
        <div>
          <section class="panel">
            <div class="panel-header">
              <h2>Services and durations</h2>
              <span class="form-hint">Click a service to select it</span>
            </div>
            <div class="service-list" id="service-list">
              ${
                shop.services.length === 0
                  ? '<div class="empty-state">No services are listed right now.</div>'
                  : shop.services
                      .map(
                        (s) => `
                      <div class="service-row ${s.id === state.selectedServiceId ? "selected" : ""}" data-service-id="${escapeHtml(s.id)}" role="button" tabindex="0">
                        <div>
                          <div class="service-name">${escapeHtml(s.name)}</div>
                          <div class="service-desc">${escapeHtml(s.description)}</div>
                        </div>
                        <div class="service-right">
                          <div class="service-price">${escapeHtml(formatInr(s.price_inr))}</div>
                          <div class="service-dur">${escapeHtml(s.duration_minutes)} min</div>
                        </div>
                      </div>
                    `
                      )
                      .join("")
              }
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <h2>Barbers</h2>
              <span class="form-hint">${escapeHtml(shop.queue.active_barbers_count)} on duty</span>
            </div>
            <div class="barber-strip">
              ${shop.barbers
                .map(
                  (b) => `
                  <div class="barber-item">
                    <div class="barber-item-name">${escapeHtml(b.name)}</div>
                    <div class="barber-item-spec">${escapeHtml(b.specialty)}</div>
                    ${statusBadge(b.status.replace("_", " "))}
                  </div>
                `
                )
                .join("")}
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <h2>Current queue board</h2>
              <span class="form-hint">Customer names hidden for privacy</span>
            </div>
            <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin-bottom:14px;">
              <div style="border:1px solid var(--border); padding:10px 12px; border-radius:3px;">
                <span class="stat-item-label">In service</span>
                <span class="stat-item-value">${escapeHtml(shop.queue.in_service_count)}</span>
              </div>
              <div style="border:1px solid var(--border); padding:10px 12px; border-radius:3px;">
                <span class="stat-item-label">Waiting</span>
                <span class="stat-item-value">${escapeHtml(shop.queue.waiting_count)}</span>
              </div>
              <div style="border:1px solid var(--border); padding:10px 12px; border-radius:3px;">
                <span class="stat-item-label">Available now</span>
                <span class="stat-item-value">${escapeHtml(shop.queue.available_barbers_count)}</span>
              </div>
            </div>
            <div class="preview-list" style="margin-bottom:0;">
              ${
                (shop.queue.board || []).length === 0
                  ? '<p class="form-hint" style="margin:4px 0;">Queue is currently empty.</p>'
                  : shop.queue.board
                      .map(
                        (row) => `
                      <div class="preview-row">
                        <span>
                          ${row.status === "In Service" ? "Chair occupied" : `Queue #${escapeHtml(row.position)}`}
                          &middot; <span style="color:var(--ink-muted);">${escapeHtml(row.entry_type === "appointment" ? "Appointment" : "Walk-in")}, ${escapeHtml(row.duration_minutes)} min</span>
                        </span>
                        <span style="display:flex; align-items:center; gap:8px;">
                          ${
                            row.status !== "In Service"
                              ? `<span class="form-hint mono">${escapeHtml(formatWaitEstimate(row.estimated_wait_minutes, "Paused"))}</span>`
                              : ""
                          }
                          ${statusBadge(row.status)}
                        </span>
                      </div>
                    `
                      )
                      .join("")
              }
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <h2>Opening hours</h2>
            </div>
            <table class="hours-table">
              <tbody>
                ${shop.hours
                  .map(
                    (h) => `
                    <tr>
                      <td>${escapeHtml(h.day_name)}</td>
                      <td>${h.is_closed ? "Closed" : `${escapeHtml(h.open_time)} to ${escapeHtml(h.close_time)}`}</td>
                    </tr>
                  `
                  )
                  .join("")}
              </tbody>
            </table>
          </section>
        </div>

        <aside class="panel" style="position:sticky; top:82px;">
          <div class="tabs" role="tablist">
            <button type="button" class="tab-btn ${state.mode === "appointment" ? "active" : ""}" id="tab-appointment" role="tab" aria-selected="${state.mode === "appointment"}">
              ${icon("calendar", "icon-sm")} Book appointment
            </button>
            <button type="button" class="tab-btn ${state.mode === "queue" ? "active" : ""}" id="tab-queue" role="tab" aria-selected="${state.mode === "queue"}">
              ${icon("users", "icon-sm")} Join walk-in queue
            </button>
          </div>

          <div id="booking-form-error"></div>

          ${
            selectedService
              ? `<div style="background:var(--surface-subtle); border:1px solid var(--border); border-radius:3px; padding:10px 12px; margin-bottom:14px; font-size:0.86rem; display:flex; justify-content:space-between; gap:10px;">
                  <span><strong>${escapeHtml(selectedService.name)}</strong> (${escapeHtml(selectedService.duration_minutes)} min)</span>
                  <span class="mono" style="font-weight:600;">${escapeHtml(formatInr(selectedService.price_inr))}</span>
                </div>`
              : ""
          }

          ${
            state.mode === "appointment"
              ? renderAppointmentForm(shop, meta, state)
              : renderQueueForm(shop, state, walkinAvailable)
          }
        </aside>
      </div>
    `;

    bindEvents();
    if (state.mode === "appointment" && state.selectedServiceId) {
      loadSlots();
    }
  }

  function renderAppointmentForm(shopData, metaData, st) {
    return `
      <form id="appointment-form" novalidate>
        <div class="form-group">
          <label class="form-label" for="appt-barber">Preferred barber</label>
          <select id="appt-barber" class="select">
            <option value="">Any available barber</option>
            ${shopData.barbers
              .map(
                (b) => `<option value="${escapeHtml(b.id)}" ${String(st.selectedBarberId) === String(b.id) ? "selected" : ""}>${escapeHtml(b.name)} (${escapeHtml(b.status.replace("_", " "))})</option>`
              )
              .join("")}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label" for="appt-date">Date</label>
          <select id="appt-date" class="select">
            ${(metaData.bookable_dates || [])
              .map(
                (d, idx) => `<option value="${escapeHtml(d)}" ${st.selectedDate === d ? "selected" : ""}>${idx === 0 ? "Today, " : idx === 1 ? "Tomorrow, " : ""}${escapeHtml(formatDateLabel(d))}</option>`
              )
              .join("")}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label">Available time slots (IST)</label>
          <div id="slots-container">
            <span class="form-hint">Loading open slots...</span>
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label" for="appt-name">Full name</label>
            <input type="text" id="appt-name" class="input" required placeholder="e.g. Aarav Patel" />
          </div>
          <div class="form-group">
            <label class="form-label" for="appt-phone">Phone number</label>
            <input type="tel" id="appt-phone" class="input" required placeholder="+91 98250 12345" />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="appt-email">Email (optional, for reminders)</label>
          <input type="email" id="appt-email" class="input" placeholder="you@example.com" />
        </div>

        <div class="form-group">
          <label class="form-label" for="appt-notes">Notes (optional)</label>
          <input type="text" id="appt-notes" class="input" maxlength="300" placeholder="Short trim preference, etc." />
        </div>

        <p class="form-hint" style="margin:0 0 14px;">
          No deposit required. All appointment requests remain <strong>Pending Approval</strong> until accepted by the shop admin. Once approved, please check in within the ${escapeHtml(shopData.grace_period_minutes)}-minute grace period.
        </p>

        <button type="submit" class="btn btn-primary btn-full btn-lg" id="appt-submit-btn">
          Request appointment
        </button>
      </form>
    `;
  }

  function renderQueueForm(shopData, _st, walkinAvailable) {
    if (!walkinAvailable) {
      return `
        <div class="alert alert-warning" style="margin-bottom:14px;">
          ${icon("alertCircle", "icon-sm")}
          <span>${
            !shopData.is_open
              ? "This shop is currently closed. Book an appointment for an upcoming open day instead."
              : shopData.queue_paused
                ? escapeHtml(shopData.pause_reason || "The walk-in queue is temporarily paused.")
                : "Walk-in queue is currently disabled for this shop."
          }</span>
        </div>
        <button type="button" class="btn btn-secondary btn-full" id="switch-to-appt-btn">Book an appointment instead</button>
      `;
    }

    return `
      <form id="queue-form" novalidate>
        <p class="form-hint" style="margin:0 0 14px;">
          Estimated wait if approved now: <strong>${escapeHtml(formatWaitEstimate(shopData.queue.estimated_wait_minutes, shopData.queue.estimate_note))}</strong>. All walk-in requests require shop admin approval before entering the live queue.
        </p>

        <div class="form-group">
          <label class="form-label" for="queue-barber">Preferred barber</label>
          <select id="queue-barber" class="select">
            <option value="">Any available barber</option>
            ${shopData.barbers
              .filter((b) => b.status !== "off_duty")
              .map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.name)} (${escapeHtml(b.status)})</option>`)
              .join("")}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label" for="queue-name">Your name</label>
          <input type="text" id="queue-name" class="input" required placeholder="e.g. Aarav Patel" />
        </div>

        <div class="form-group">
          <label class="form-label" for="queue-phone">Phone number</label>
          <input type="tel" id="queue-phone" class="input" required placeholder="+91 98250 12345" />
          <span class="form-hint">Masked on all public screens and used only to prevent duplicate active tickets.</span>
        </div>

        <button type="submit" class="btn btn-primary btn-full btn-lg" id="queue-submit-btn">
          Request queue ticket
        </button>
      </form>
    `;
  }

  async function loadSlots() {
    const slotBox = document.getElementById("slots-container");
    if (!slotBox || !state.selectedServiceId) return;
    slotBox.innerHTML = `<span class="form-hint">Checking open slots...</span>`;

    const params = new URLSearchParams({
      date: state.selectedDate,
      service_id: String(state.selectedServiceId),
    });
    if (state.selectedBarberId) params.set("barber_id", String(state.selectedBarberId));

    try {
      const data = await apiRequest(`/api/shops/${encodeURIComponent(slug)}/slots?${params.toString()}`);
      state.slotsData = data;
      const openSlots = (data.slots || []).filter((s) => s.available);
      if (openSlots.length === 0) {
        state.selectedTime = "";
        slotBox.innerHTML = `<div class="alert alert-warning" style="padding:9px 11px; font-size:0.82rem;">${escapeHtml(data.reason || "No available slots for this selection.")}</div>`;
        return;
      }
      if (!openSlots.some((s) => s.time === state.selectedTime)) {
        state.selectedTime = openSlots[0].time;
      }
      slotBox.innerHTML = `
        <div class="slot-grid">
          ${data.slots
            .map(
              (s) => `
              <button
                type="button"
                class="slot-btn ${state.selectedTime === s.time ? "selected" : ""}"
                data-slot-time="${escapeHtml(s.time)}"
                ${s.available ? "" : "disabled"}
                title="${s.available ? `${s.spots_left} chair spot available` : "Booked"}"
              >${escapeHtml(s.time)}</button>
            `
            )
            .join("")}
        </div>
      `;
      slotBox.querySelectorAll("[data-slot-time]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.selectedTime = btn.getAttribute("data-slot-time");
          slotBox.querySelectorAll(".slot-btn").forEach((b) => b.classList.remove("selected"));
          btn.classList.add("selected");
        });
      });
    } catch (err) {
      slotBox.innerHTML = `<div class="alert alert-error" style="padding:9px 11px; font-size:0.82rem;">${escapeHtml(err.message)}</div>`;
    }
  }

  function showFormError(message) {
    const errSlot = document.getElementById("booking-form-error");
    if (!errSlot) return;
    errSlot.innerHTML = message
      ? `<div class="alert alert-error" style="margin-bottom:14px;">${icon("alertCircle", "icon-sm")}<span>${escapeHtml(message)}</span></div>`
      : "";
  }

  function bindEvents() {
    document.querySelectorAll(".service-row").forEach((row) => {
      const selectSvc = () => {
        state.selectedServiceId = Number(row.getAttribute("data-service-id"));
        renderPage();
      };
      row.addEventListener("click", selectSvc);
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectSvc();
        }
      });
    });

    document.getElementById("tab-appointment")?.addEventListener("click", () => {
      state.mode = "appointment";
      renderPage();
    });
    document.getElementById("tab-queue")?.addEventListener("click", () => {
      state.mode = "queue";
      renderPage();
    });
    document.getElementById("switch-to-appt-btn")?.addEventListener("click", () => {
      state.mode = "appointment";
      renderPage();
    });

    document.getElementById("appt-barber")?.addEventListener("change", (e) => {
      state.selectedBarberId = e.target.value;
      loadSlots();
    });
    document.getElementById("appt-date")?.addEventListener("change", (e) => {
      state.selectedDate = e.target.value;
      loadSlots();
    });

    document.getElementById("appointment-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      showFormError("");
      if (!state.selectedTime) {
        showFormError("Please select an available time slot.");
        return;
      }
      const btn = document.getElementById("appt-submit-btn");
      btn.disabled = true;
      btn.textContent = "Submitting request...";
      try {
        const emailVal = document.getElementById("appt-email").value.trim();
        const ticket = await apiRequest(`/api/shops/${encodeURIComponent(slug)}/appointments`, {
          method: "POST",
          body: {
            service_id: state.selectedServiceId,
            preferred_barber_id: state.selectedBarberId ? Number(state.selectedBarberId) : null,
            scheduled_date: state.selectedDate,
            scheduled_time: state.selectedTime,
            customer_name: document.getElementById("appt-name").value,
            customer_phone: document.getElementById("appt-phone").value,
            customer_email: emailVal || null,
            notes: document.getElementById("appt-notes").value,
          },
        });
        saveTicketRef(ticket);
        showToast(`Request submitted (pending approval): ${ticket.ticket_code}`);
        navigate(`/ticket/${encodeURIComponent(ticket.ticket_code)}`);
      } catch (err) {
        showFormError(err.message);
        btn.disabled = false;
        btn.textContent = "Request appointment";
      }
    });

    document.getElementById("queue-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      showFormError("");
      const btn = document.getElementById("queue-submit-btn");
      btn.disabled = true;
      btn.textContent = "Submitting request...";
      try {
        const barberVal = document.getElementById("queue-barber").value;
        const ticket = await apiRequest(`/api/shops/${encodeURIComponent(slug)}/queue`, {
          method: "POST",
          body: {
            service_id: state.selectedServiceId,
            preferred_barber_id: barberVal ? Number(barberVal) : null,
            customer_name: document.getElementById("queue-name").value,
            customer_phone: document.getElementById("queue-phone").value,
          },
        });
        saveTicketRef(ticket);
        showToast(`Queue request sent (pending approval): ${ticket.ticket_code}`);
        navigate(`/ticket/${encodeURIComponent(ticket.ticket_code)}`);
      } catch (err) {
        showFormError(err.message);
        btn.disabled = false;
        btn.textContent = "Request queue ticket";
      }
    });
  }

  renderPage();

  const unsubscribe = subscribeEvents(
    `branch:${slug}`,
    async () => {
      try {
        shop = await apiRequest(`/api/shops/${encodeURIComponent(slug)}`);
        // Preserve active form input values if user is mid-typing by only refreshing queue if needed
        const activeTag = document.activeElement?.tagName;
        if (activeTag !== "INPUT" && activeTag !== "TEXTAREA") {
          renderPage();
        }
      } catch {
        // ignore transient refresh error
      }
    },
    (connected) => {
      const el = document.getElementById("detail-live-indicator");
      if (el) {
        el.innerHTML = connected
          ? '<span class="live-square"></span>Live queue'
          : '<span class="live-square offline"></span>Manual refresh';
      }
    }
  );

  return unsubscribe;
}
