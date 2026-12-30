/* Landing page with live database-backed queue preview (zero fake metrics or reviews). */

import { apiRequest } from "../api.js";
import { icon } from "../icons.js";
import { escapeHtml, formatWaitEstimate, statusBadge } from "../utils.js";

export async function renderHome(container) {
  document.title = "Kramo Barber Edition | Less waiting. More certainty.";

  container.innerHTML = `
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <p class="eyebrow">Vadodara, Gujarat &middot; Barber Edition</p>
          <h1>Queue and appointment software for barber shops in Vadodara.</h1>
          <p class="hero-lead">
            Customers see live chair availability, estimated waiting time, and open appointment slots before leaving home. Barbers manage walk-ins and bookings from one screen.
          </p>
          <p class="hero-tagline">Less waiting. More certainty.</p>
          <div class="hero-actions">
            <a href="/shops" data-link class="btn btn-primary btn-lg">
              Browse Vadodara shops ${icon("arrowRight", "icon-sm")}
            </a>
            <a href="/barber/login" data-link class="btn btn-secondary btn-lg">
              Open barber dashboard
            </a>
          </div>
          <p class="hero-meta-note">
            ${icon("info", "icon-sm")}
            Working product demo using sample Vadodara shop records. No mandatory deposits.
          </p>
        </div>

        <aside class="preview-panel" id="home-live-preview" aria-label="Live queue preview from sample database">
          <div class="preview-header">
            <span class="preview-title">Live queue snapshot</span>
            <span class="live-indicator"><span class="live-square"></span>From local DB</span>
          </div>
          <div class="preview-body">
            <div class="loading-state" style="padding: 24px 0;">Loading live queue data...</div>
          </div>
        </aside>
      </div>
    </section>

    <section class="section section-subtle" id="how-it-works">
      <div class="container">
        <div class="section-header">
          <h2>How Kramo handles both walk-ins and appointments</h2>
          <p>
            Barber shops rarely run on bookings alone. Kramo keeps scheduled slots and walk-in queues inside one ordered queue so waiting times reflect what is actually happening at the chairs.
          </p>
        </div>
        <div class="steps-grid">
          <div class="step-col">
            <span class="step-num">01</span>
            <h3>Pick a shop and service</h3>
            <p>Review open hours, active barbers, service durations, and current queue status before heading out.</p>
          </div>
          <div class="step-col">
            <span class="step-num">02</span>
            <h3>Request a slot or queue spot</h3>
            <p>Submit an appointment time or walk-in queue request. Requests stay Pending Approval until the shop admin accepts them.</p>
          </div>
          <div class="step-col">
            <span class="step-num">03</span>
            <h3>Track your ticket code</h3>
            <p>Follow your position and estimated wait using your code (for example KR-1002). Wait times are shown as estimates, not guarantees.</p>
          </div>
          <div class="step-col">
            <span class="step-num">04</span>
            <h3>Check in, reschedule, or cancel</h3>
            <p>Check in when you reach the shop. If plans change, cancel or reschedule directly so the released slot opens for someone else.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-header">
          <h2>Two focused workspaces</h2>
          <p>Built separately for customers checking wait times and shop owners running chairs during busy hours.</p>
        </div>
        <div class="roles-split">
          <div class="role-column">
            <h3>For customers</h3>
            <p>Simple web flow on phone or desktop with no app download required.</p>
            <ul class="check-list">
              <li>${icon("check", "icon-sm")}<span>Browse barber shops by area and current status</span></li>
              <li>${icon("check", "icon-sm")}<span>View services, durations, and transparent prices</span></li>
              <li>${icon("check", "icon-sm")}<span>See live queue count and estimated waiting time</span></li>
              <li>${icon("check", "icon-sm")}<span>Book an appointment or join an open walk-in queue</span></li>
              <li>${icon("check", "icon-sm")}<span>Track position, check in, cancel, or reschedule online</span></li>
            </ul>
            <a href="/shops" data-link class="btn btn-secondary">Browse shops</a>
          </div>
          <div class="role-column">
            <h3>For barbers and shop owners</h3>
            <p>Authenticated dashboard with tenant-isolated shop controls.</p>
            <ul class="check-list">
              <li>${icon("check", "icon-sm")}<span>Approve or decline incoming appointment and queue requests</span></li>
              <li>${icon("check", "icon-sm")}<span>View today's appointments and active queue together</span></li>
              <li>${icon("check", "icon-sm")}<span>Add walk-in customers with instant ticket generation</span></li>
              <li>${icon("check", "icon-sm")}<span>Start service, complete service, or skip absent entries</span></li>
              <li>${icon("check", "icon-sm")}<span>Pause and resume the walk-in queue with a reason</span></li>
              <li>${icon("check", "icon-sm")}<span>Update services, durations, barber status, and hours</span></li>
            </ul>
            <a href="/barber/login" data-link class="btn btn-primary">Sign in to dashboard</a>
          </div>
        </div>
      </div>
    </section>

    <section class="section section-subtle">
      <div class="container policy-grid">
        <div>
          <p class="eyebrow">No-show policy</p>
          <h2 style="margin:0 0 12px; font-size:1.5rem; letter-spacing:-0.02em;">Fair handling for missed slots</h2>
          <p style="margin:0; color:var(--ink-secondary); font-size:0.94rem;">
            Customers sometimes run late or miss a booking unintentionally. Rather than requiring upfront deposits or penalizing users immediately, Kramo relies on clear reminders, flexible rescheduling, and a configurable grace period set by each shop.
          </p>
        </div>
        <div class="policy-points">
          <div class="policy-point">
            <h4>Configurable grace period</h4>
            <p>Each shop sets how long an appointment slot is held after its start time (for example 10 or 15 minutes).</p>
          </div>
          <div class="policy-point">
            <h4>Easy cancel and reschedule</h4>
            <p>Customers can release or move confirmed appointments from their ticket page before the shop marks them absent.</p>
          </div>
          <div class="policy-point">
            <h4>Automatic slot release</h4>
            <p>When a booking is cancelled or marked no-show, the slot becomes available again for the next customer immediately.</p>
          </div>
          <div class="policy-point">
            <h4>Audit history</h4>
            <p>Every transition, skip, cancellation, and slot release is recorded in booking history without assuming intent.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="alert alert-info">
          ${icon("shield", "icon-sm")}
          <div>
            <strong>Demo environment status:</strong> This instance runs locally with SQLite and clearly marked sample barber shops in Alkapuri, Fatehgunj, and Gotri (Vadodara). All queue counts, wait estimates, bookings, and ticket transitions are stored and calculated by the live FastAPI backend. Before any public launch, connect a verified custom domain, configure PostgreSQL/Supabase credentials, and finalize business contact details on the <a href="/privacy" data-link style="text-decoration:underline;">Privacy Policy</a> and <a href="/terms" data-link style="text-decoration:underline;">Terms of Service</a> pages.
          </div>
        </div>
      </div>
    </section>
  `;

  try {
    const data = await apiRequest("/api/shops/alkapuri-blade");
    const slot = document.querySelector("#home-live-preview .preview-body");
    if (!slot) return;

    const queueStatusBadge = !data.is_open
      ? statusBadge("Closed")
      : data.queue_paused
        ? statusBadge("Paused")
        : statusBadge("Open");

    const boardRows = (data.queue.board || []).slice(0, 4);
    slot.innerHTML = `
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:10px;">
        <div>
          <p class="preview-shop-name">${escapeHtml(data.name)}</p>
          <p class="preview-shop-area">${escapeHtml(data.area)}, ${escapeHtml(data.city)} (Sample shop)</p>
        </div>
        ${queueStatusBadge}
      </div>

      <div class="preview-metrics">
        <div class="preview-metric">
          <span class="preview-metric-label">Waiting</span>
          <span class="preview-metric-value">${escapeHtml(data.queue.waiting_count)}</span>
        </div>
        <div class="preview-metric">
          <span class="preview-metric-label">On duty</span>
          <span class="preview-metric-value">${escapeHtml(data.queue.active_barbers_count)}</span>
        </div>
        <div class="preview-metric">
          <span class="preview-metric-label">Next wait</span>
          <span class="preview-metric-value" style="font-size:0.96rem;">${escapeHtml(
            formatWaitEstimate(data.queue.estimated_wait_minutes, data.queue_paused ? "Paused" : "Closed")
          )}</span>
        </div>
      </div>

      <div class="preview-list">
        ${
          boardRows.length === 0
            ? '<div class="preview-row"><span>No customers currently in the queue.</span></div>'
            : boardRows
                .map(
                  (row) => `
                <div class="preview-row">
                  <span>
                    ${row.status === "In Service" ? "Chair active" : `Position #${escapeHtml(row.position)}`}
                    &middot; <span style="color:var(--ink-muted);">${escapeHtml(row.duration_minutes)} min</span>
                  </span>
                  ${statusBadge(row.status)}
                </div>
              `
                )
                .join("")
        }
      </div>

      <div class="preview-footer-note">
        <span>Wait times are estimates only.</span>
        <a href="/shops/${escapeHtml(data.slug)}" data-link style="color:var(--accent); font-weight:600;">View shop</a>
      </div>
    `;
  } catch (err) {
    const slot = document.querySelector("#home-live-preview .preview-body");
    if (slot) {
      slot.innerHTML = `<div class="alert alert-error">${icon("alertCircle", "icon-sm")}<span>Could not load live queue snapshot: ${escapeHtml(err.message)}</span></div>`;
    }
  }
}
