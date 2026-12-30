/* Digital ticket lookup and live tracker: position, estimate, check-in, cancel, reschedule. */

import { apiRequest, subscribeEvents } from "../api.js";
import { icon } from "../icons.js";
import {
  escapeHtml,
  formatDateLabel,
  formatInr,
  formatTimestamp,
  formatWaitEstimate,
  getSavedTickets,
  openModal,
  saveTicketRef,
  showToast,
  statusBadge,
} from "../utils.js";

export async function renderTicket(container, params, navigate) {
  const codeParam = (params.code || "").trim().toUpperCase();
  document.title = codeParam ? `Ticket ${codeParam} | Kramo` : "Track Ticket | Kramo";

  if (!codeParam) {
    renderLookupView(container, navigate);
    return;
  }

  container.innerHTML = `<div class="container loading-state">Loading ticket ${escapeHtml(codeParam)}...</div>`;

  let ticket = null;
  let meta = null;

  async function loadTicket() {
    ticket = await apiRequest(`/api/tickets/${encodeURIComponent(codeParam)}`);
    saveTicketRef(ticket);
    if (!meta) {
      meta = await apiRequest("/api/meta");
    }
    drawTicket();
  }

  function drawTicket() {
    const appt = ticket.appointment;
    const isActiveQueue = ticket.queue.in_queue && ticket.status !== "In Service";

    container.innerHTML = `
      <div class="page-header">
        <div class="container container-narrow">
          <div class="breadcrumb">
            <a href="/" data-link>Home</a>
            <span>/</span>
            <a href="/ticket" data-link>Track ticket</a>
            <span>/</span>
            <span class="mono">${escapeHtml(ticket.ticket_code)}</span>
          </div>
          <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
            <h1 style="margin:0;">Digital queue ticket</h1>
            <span class="live-indicator" id="ticket-live-indicator"><span class="live-square offline"></span>Connecting...</span>
          </div>
        </div>
      </div>

      <div class="container container-narrow" style="padding-top:28px; padding-bottom:56px;">
        <div id="ticket-error-slot"></div>
        <article class="ticket-card">
          <div class="ticket-top">
            <div>
              <span class="stat-item-label">Ticket code</span>
              <div class="ticket-code-big">${escapeHtml(ticket.ticket_code)}</div>
            </div>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              ${statusBadge(ticket.status)}
              <button type="button" class="btn btn-secondary btn-sm" id="ticket-refresh-btn">${icon("refresh", "icon-sm")} Refresh</button>
            </div>
          </div>

          <div class="ticket-body">
            ${
              ticket.status === "Pending Approval"
                ? `<div class="alert alert-warning" style="margin-bottom:18px;">${icon("clock", "icon-sm")}<span><strong>Pending admin approval:</strong> Your request has been sent to the shop admin. You will be able to check in once it is approved. This page updates automatically.</span></div>`
                : ""
            }
            ${
              ticket.status === "Declined"
                ? `<div class="alert alert-error" style="margin-bottom:18px;">${icon("alertCircle", "icon-sm")}<span><strong>Request declined:</strong> ${escapeHtml(ticket.status_reason || "The shop admin could not accept this request.")} You can choose another time or shop anytime.</span></div>`
                : ""
            }
            ${
              ticket.branch.queue_paused && isActiveQueue
                ? `<div class="alert alert-warning" style="margin-bottom:18px;">${icon("pause", "icon-sm")}<span><strong>Shop queue paused:</strong> ${escapeHtml(ticket.branch.pause_reason || "Updates will resume shortly.")}</span></div>`
                : ""
            }

            <div class="ticket-kpi-strip">
              <div class="ticket-kpi">
                <span class="ticket-kpi-label">${ticket.status === "Pending Approval" ? "Approval status" : ticket.kind === "appointment" && !ticket.queue.in_queue ? "Scheduled slot" : "Queue position"}</span>
                <span class="ticket-kpi-val">${
                  ticket.status === "Pending Approval"
                    ? "Pending"
                    : ticket.status === "In Service"
                      ? "In chair"
                      : ticket.queue.position
                        ? `#${escapeHtml(ticket.queue.position)}`
                        : appt
                          ? escapeHtml(appt.scheduled_time)
                          : "N/A"
                }</span>
              </div>
              <div class="ticket-kpi">
                <span class="ticket-kpi-label">People ahead</span>
                <span class="ticket-kpi-val">${
                  ticket.queue.customers_ahead !== null && ticket.queue.customers_ahead !== undefined
                    ? escapeHtml(ticket.queue.customers_ahead)
                    : "N/A"
                }</span>
              </div>
              <div class="ticket-kpi">
                <span class="ticket-kpi-label">Wait estimate</span>
                <span class="ticket-kpi-val" style="font-size:1.05rem;">${escapeHtml(
                  ticket.status === "Pending Approval"
                    ? "After approval"
                    : ticket.status === "In Service"
                      ? "Now serving"
                      : ticket.status === "Completed"
                        ? "Completed"
                        : ticket.status === "Cancelled" || ticket.status === "Declined" || ticket.status === "No-show"
                          ? "Closed"
                          : ticket.queue.in_queue
                            ? formatWaitEstimate(ticket.queue.estimated_wait_minutes, ticket.queue.estimate_note)
                            : appt
                              ? formatDateLabel(appt.scheduled_date)
                              : "N/A"
                )}</span>
              </div>
            </div>

            <div class="kv-list">
              <span class="kv-label">Shop</span>
              <span class="kv-value"><a href="/shops/${escapeHtml(ticket.branch.slug)}" data-link style="color:var(--accent); text-decoration:underline;">${escapeHtml(ticket.branch.name)}</a> (${escapeHtml(ticket.branch.area)})</span>

              <span class="kv-label">Address</span>
              <span class="kv-value">${escapeHtml(ticket.branch.address)}</span>

              <span class="kv-label">Customer</span>
              <span class="kv-value">${escapeHtml(ticket.customer_name)} (${escapeHtml(ticket.customer_phone_masked)})</span>

              <span class="kv-label">Service</span>
              <span class="kv-value">${escapeHtml(ticket.service.name)} &middot; ${escapeHtml(ticket.service.duration_minutes)} min &middot; ${escapeHtml(formatInr(ticket.service.price_inr))}</span>

              <span class="kv-label">Barber</span>
              <span class="kv-value">${escapeHtml(ticket.assigned_barber || ticket.preferred_barber)}</span>

              ${
                appt
                  ? `
                  <span class="kv-label">Appointment time</span>
                  <span class="kv-value mono">${escapeHtml(appt.scheduled_date)} at ${escapeHtml(appt.scheduled_time)} IST</span>
                  <span class="kv-label">Grace period</span>
                  <span class="kv-value">${escapeHtml(ticket.branch.grace_period_minutes)} min${appt.grace_expires_at ? ` (held until ${escapeHtml(formatTimestamp(appt.grace_expires_at))})` : ""}</span>
                  <span class="kv-label">Deposit</span>
                  <span class="kv-value">None required</span>
                `
                  : ""
              }

              <span class="kv-label">Type</span>
              <span class="kv-value">${ticket.kind === "appointment" ? "Booked appointment" : "Walk-in queue ticket"}</span>
            </div>

            <p class="form-hint" style="margin:0 0 20px;">
              Estimated waiting times are calculated from customers ahead, service durations, and barbers on duty. They are estimates, not guaranteed start times.
            </p>

            <div style="display:flex; flex-wrap:wrap; gap:10px;">
              ${
                ticket.actions.can_check_in
                  ? `<button type="button" class="btn btn-primary" id="btn-check-in">${icon("check", "icon-sm")} I have arrived (check in)</button>`
                  : ""
              }
              ${
                ticket.actions.can_reschedule
                  ? `<button type="button" class="btn btn-secondary" id="btn-reschedule">${icon("calendar", "icon-sm")} Reschedule slot</button>`
                  : ""
              }
              ${
                ticket.actions.can_cancel
                  ? `<button type="button" class="btn btn-danger" id="btn-cancel-ticket">Cancel ticket</button>`
                  : ""
              }
              <a href="/shops/${escapeHtml(ticket.branch.slug)}" data-link class="btn btn-secondary">Back to shop</a>
            </div>
          </div>
        </article>
      </div>
    `;

    document.getElementById("ticket-refresh-btn")?.addEventListener("click", () => loadTicket().catch((e) => showToast(e.message, true)));

    document.getElementById("btn-check-in")?.addEventListener("click", async (e) => {
      e.target.disabled = true;
      try {
        ticket = await apiRequest(`/api/tickets/${encodeURIComponent(codeParam)}/check-in`, { method: "POST" });
        saveTicketRef(ticket);
        showToast("Checked in. The barber can see you have arrived.");
        drawTicket();
      } catch (err) {
        showToast(err.message, true);
        e.target.disabled = false;
      }
    });

    document.getElementById("btn-cancel-ticket")?.addEventListener("click", () => {
      openModal(
        `Cancel ${ticket.ticket_code}`,
        `
          <p style="margin-top:0; font-size:0.9rem; color:var(--ink-secondary);">
            Cancelling releases your slot immediately so another customer can use it.
          </p>
          <div class="form-group">
            <label class="form-label" for="cancel-reason-input">Reason (optional)</label>
            <input type="text" id="cancel-reason-input" class="input" placeholder="Plans changed" maxlength="200" />
          </div>
          <div style="display:flex; gap:10px; justify-content:flex-end;">
            <button type="button" class="btn btn-secondary" id="keep-ticket-btn">Keep ticket</button>
            <button type="button" class="btn btn-danger" id="confirm-cancel-btn">Confirm cancellation</button>
          </div>
        `,
        (close) => {
          document.getElementById("keep-ticket-btn")?.addEventListener("click", close);
          document.getElementById("confirm-cancel-btn")?.addEventListener("click", async (ev) => {
            ev.target.disabled = true;
            try {
              const reason = document.getElementById("cancel-reason-input").value.trim() || "Cancelled by customer";
              ticket = await apiRequest(`/api/tickets/${encodeURIComponent(codeParam)}/cancel`, {
                method: "POST",
                body: { reason },
              });
              saveTicketRef(ticket);
              close();
              showToast("Ticket cancelled and slot released.");
              drawTicket();
            } catch (err) {
              showToast(err.message, true);
              ev.target.disabled = false;
            }
          });
        }
      );
    });

    document.getElementById("btn-reschedule")?.addEventListener("click", () => {
      openRescheduleModal();
    });
  }

  function openRescheduleModal() {
    let chosenDate = ticket.appointment?.scheduled_date || meta.today_ist;
    let chosenTime = "";

    openModal(
      `Reschedule ${ticket.ticket_code}`,
      `
        <div class="form-group">
          <label class="form-label" for="resched-date">New date</label>
          <select id="resched-date" class="select">
            ${(meta.bookable_dates || [])
              .map(
                (d) => `<option value="${escapeHtml(d)}" ${d === chosenDate ? "selected" : ""}>${escapeHtml(formatDateLabel(d))}</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Available slots (IST)</label>
          <div id="resched-slots"><span class="form-hint">Loading slots...</span></div>
        </div>
        <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:16px;">
          <button type="button" class="btn btn-primary" id="resched-confirm-btn">Save new time</button>
        </div>
      `,
      (close) => {
        async function fetchSlots() {
          const box = document.getElementById("resched-slots");
          box.innerHTML = `<span class="form-hint">Checking open slots...</span>`;
          try {
            const data = await apiRequest(
              `/api/shops/${encodeURIComponent(ticket.branch.slug)}/slots?date=${encodeURIComponent(chosenDate)}&service_id=${encodeURIComponent(ticket.service.id)}`
            );
            const open = (data.slots || []).filter((s) => s.available);
            if (open.length === 0) {
              chosenTime = "";
              box.innerHTML = `<div class="alert alert-warning" style="padding:8px 10px; font-size:0.82rem;">${escapeHtml(data.reason || "No open slots on this date.")}</div>`;
              return;
            }
            chosenTime = open[0].time;
            box.innerHTML = `
              <div class="slot-grid">
                ${data.slots
                  .map(
                    (s) => `
                    <button type="button" class="slot-btn ${chosenTime === s.time ? "selected" : ""}" data-rs-time="${escapeHtml(s.time)}" ${s.available ? "" : "disabled"}>
                      ${escapeHtml(s.time)}
                    </button>
                  `
                  )
                  .join("")}
              </div>
            `;
            box.querySelectorAll("[data-rs-time]").forEach((btn) => {
              btn.addEventListener("click", () => {
                chosenTime = btn.getAttribute("data-rs-time");
                box.querySelectorAll(".slot-btn").forEach((b) => b.classList.remove("selected"));
                btn.classList.add("selected");
              });
            });
          } catch (err) {
            box.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
          }
        }

        document.getElementById("resched-date").addEventListener("change", (e) => {
          chosenDate = e.target.value;
          fetchSlots();
        });
        document.getElementById("resched-confirm-btn").addEventListener("click", async (ev) => {
          if (!chosenTime) {
            showToast("Select an open time slot first.", true);
            return;
          }
          ev.target.disabled = true;
          try {
            ticket = await apiRequest(`/api/tickets/${encodeURIComponent(codeParam)}/reschedule`, {
              method: "POST",
              body: {
                scheduled_date: chosenDate,
                scheduled_time: chosenTime,
              },
            });
            saveTicketRef(ticket);
            close();
            showToast(`Rescheduled to ${chosenDate} at ${chosenTime}.`);
            drawTicket();
          } catch (err) {
            showToast(err.message, true);
            ev.target.disabled = false;
          }
        });

        fetchSlots();
      }
    );
  }

  try {
    await loadTicket();
  } catch (err) {
    container.innerHTML = `
      <div class="container container-narrow" style="padding:48px 24px;">
        <div class="alert alert-error" style="margin-bottom:16px;">${icon("alertCircle", "icon-sm")}<span>${escapeHtml(err.message)}</span></div>
        <a href="/ticket" data-link class="btn btn-secondary">Try another ticket code</a>
      </div>
    `;
    return;
  }

  const unsubTicket = subscribeEvents(
    `ticket:${codeParam}`,
    () => {
      loadTicket().catch(() => {});
    },
    (connected) => {
      const el = document.getElementById("ticket-live-indicator");
      if (el) {
        el.innerHTML = connected
          ? '<span class="live-square"></span>Live updates'
          : '<span class="live-square offline"></span>Manual refresh';
      }
    }
  );
  const unsubBranch = subscribeEvents(`branch:${ticket.branch.slug}`, () => {
    loadTicket().catch(() => {});
  });

  return () => {
    unsubTicket();
    unsubBranch();
  };
}

function renderLookupView(container, navigate) {
  const saved = getSavedTickets();

  container.innerHTML = `
    <div class="page-header">
      <div class="container container-narrow">
        <div class="breadcrumb">
          <a href="/" data-link>Home</a>
          <span>/</span>
          <span>Track ticket</span>
        </div>
        <h1>Track your ticket</h1>
        <p>Enter your digital ticket code to view live queue position, estimated wait time, check in, or cancel/reschedule.</p>
      </div>
    </div>

    <div class="container container-narrow" style="padding-top:32px; padding-bottom:64px;">
      <section class="panel">
        <form id="ticket-lookup-form" style="display:flex; gap:10px; flex-wrap:wrap; align-items:flex-end;">
          <div class="form-group" style="flex:1 1 240px; margin-bottom:0;">
            <label class="form-label" for="lookup-code-input">Ticket code</label>
            <input type="text" id="lookup-code-input" class="input mono" placeholder="e.g. KR-1002" required />
          </div>
          <button type="submit" class="btn btn-primary">Look up ticket</button>
        </form>
        <p class="form-hint" style="margin:12px 0 0;">
          Demo sample tickets to try: <a href="/ticket/KR-1002" data-link class="mono" style="color:var(--accent); text-decoration:underline;">KR-1002</a> (walk-in queue), <a href="/ticket/KR-2001" data-link class="mono" style="color:var(--accent); text-decoration:underline;">KR-2001</a> (confirmed appointment), <a href="/ticket/KR-3001" data-link class="mono" style="color:var(--accent); text-decoration:underline;">KR-3001</a> (pending admin approval).
        </p>
      </section>

      ${
        saved.length > 0
          ? `
          <section class="panel">
            <div class="panel-header">
              <h2>Recent tickets in this browser</h2>
            </div>
            <div class="saved-ticket-list">
              ${saved
                .map(
                  (t) => `
                  <a href="/ticket/${escapeHtml(t.ticket_code)}" data-link class="saved-ticket-row">
                    <div>
                      <span class="mono" style="font-weight:700;">${escapeHtml(t.ticket_code)}</span>
                      <span style="margin-left:8px; color:var(--ink-secondary); font-size:0.86rem;">${escapeHtml(t.shop_name)}</span>
                    </div>
                    ${statusBadge(t.status || "Saved")}
                  </a>
                `
                )
                .join("")}
            </div>
          </section>
        `
          : ""
      }
    </div>
  `;

  document.getElementById("ticket-lookup-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = document.getElementById("lookup-code-input").value.trim().toUpperCase();
    if (!raw) return;
    navigate(`/ticket/${encodeURIComponent(raw)}`);
  });
}
