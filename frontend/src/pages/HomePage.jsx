import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { formatWaitEstimate } from "../utils.js";

export default function HomePage() {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Kramo Barber Edition | Less waiting. More certainty.";
    let active = true;
    apiRequest("/api/shops/alkapuri-blade")
      .then((data) => {
        if (active) setSnapshot(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);

  const boardRows = snapshot ? (snapshot.queue.board || []).slice(0, 4) : [];

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <p className="eyebrow">Vadodara, Gujarat &middot; Barber Edition</p>
            <h1>Queue and appointment software for barber shops in Vadodara.</h1>
            <p className="hero-lead">
              Customers see live chair availability, estimated waiting time, and open appointment slots before leaving home. Barbers manage walk-ins and bookings from one screen.
            </p>
            <p className="hero-tagline">Less waiting. More certainty.</p>
            <div className="hero-actions">
              <Link to="/shops" className="btn btn-primary btn-lg">
                Browse Vadodara shops <Icon name="arrowRight" className="icon-sm" />
              </Link>
              <Link to="/barber/login" className="btn btn-secondary btn-lg">
                Open barber dashboard
              </Link>
            </div>
            <p className="hero-meta-note">
              <Icon name="info" className="icon-sm" />
              Working product demo using sample Vadodara shop records. Installable as a PWA. No mandatory deposits.
            </p>
          </div>

          <aside className="preview-panel" aria-label="Live queue preview from sample database">
            <div className="preview-header">
              <span className="preview-title">Live queue snapshot</span>
              <span className="live-indicator">
                <span className="live-square" />
                Live API
              </span>
            </div>
            <div className="preview-body">
              {error ? (
                <div className="alert alert-error">
                  <Icon name="alertCircle" className="icon-sm" />
                  <span>Could not load live queue snapshot: {error}</span>
                </div>
              ) : !snapshot ? (
                <div className="loading-state" style={{ padding: "24px 0" }}>
                  Loading live queue data...
                </div>
              ) : (
                <>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "10px" }}>
                    <div>
                      <p className="preview-shop-name">{snapshot.name}</p>
                      <p className="preview-shop-area">
                        {snapshot.area}, {snapshot.city} (Sample shop)
                      </p>
                    </div>
                    <StatusBadge
                      status={!snapshot.is_open ? "Closed" : snapshot.queue_paused ? "Paused" : "Open"}
                    />
                  </div>

                  <div className="preview-metrics">
                    <div className="preview-metric">
                      <span className="preview-metric-label">Waiting</span>
                      <span className="preview-metric-value">{snapshot.queue.waiting_count}</span>
                    </div>
                    <div className="preview-metric">
                      <span className="preview-metric-label">On duty</span>
                      <span className="preview-metric-value">{snapshot.queue.active_barbers_count}</span>
                    </div>
                    <div className="preview-metric">
                      <span className="preview-metric-label">Next wait</span>
                      <span className="preview-metric-value" style={{ fontSize: "0.96rem" }}>
                        {formatWaitEstimate(
                          snapshot.queue.estimated_wait_minutes,
                          snapshot.queue_paused ? "Paused" : "Closed"
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="preview-list">
                    {boardRows.length === 0 ? (
                      <div className="preview-row">
                        <span>No customers currently in the queue.</span>
                      </div>
                    ) : (
                      boardRows.map((row, i) => (
                        <div className="preview-row" key={i}>
                          <span>
                            {row.status === "In Service" ? "Chair active" : `Position #${row.position}`}
                            {" \u00b7 "}
                            <span style={{ color: "var(--ink-muted)" }}>{row.duration_minutes} min</span>
                          </span>
                          <StatusBadge status={row.status} />
                        </div>
                      ))
                    )}
                  </div>

                  <div className="preview-footer-note">
                    <span>Wait times are estimates only.</span>
                    <Link to={`/shops/${snapshot.slug}`} style={{ color: "var(--accent)", fontWeight: 600 }}>
                      View shop
                    </Link>
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      </section>

      <section className="section section-subtle" id="how-it-works">
        <div className="container">
          <div className="section-header">
            <h2>How Kramo handles both walk-ins and appointments</h2>
            <p>
              Barber shops rarely run on bookings alone. Kramo keeps scheduled slots and walk-in queues inside one ordered queue so waiting times reflect what is actually happening at the chairs.
            </p>
          </div>
          <div className="steps-grid">
            <div className="step-col">
              <span className="step-num">01</span>
              <h3>Pick a shop and service</h3>
              <p>Review open hours, active barbers, service durations, and current queue status before heading out.</p>
            </div>
            <div className="step-col">
              <span className="step-num">02</span>
              <h3>Request a slot or queue spot</h3>
              <p>Submit an appointment time or walk-in queue request. Requests stay Pending Approval until the shop admin accepts them.</p>
            </div>
            <div className="step-col">
              <span className="step-num">03</span>
              <h3>Track your ticket code</h3>
              <p>Follow your position and estimated wait using your code (for example KR-1002). Wait times are shown as estimates, not guarantees.</p>
            </div>
            <div className="step-col">
              <span className="step-num">04</span>
              <h3>Check in, reschedule, or cancel</h3>
              <p>Check in when you reach the shop. If plans change, cancel or reschedule directly so the released slot opens for someone else.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-header">
            <h2>Two focused workspaces</h2>
            <p>Built separately for customers checking wait times and shop owners running chairs during busy hours.</p>
          </div>
          <div className="roles-split">
            <div className="role-column">
              <h3>For customers</h3>
              <p>Simple web flow on phone or desktop — installable as a PWA with no app store needed.</p>
              <ul className="check-list">
                <li><Icon name="check" className="icon-sm" /><span>Browse barber shops by area and current status</span></li>
                <li><Icon name="check" className="icon-sm" /><span>View services, durations, and transparent prices</span></li>
                <li><Icon name="check" className="icon-sm" /><span>See live queue count and estimated waiting time</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Book an appointment or join an open walk-in queue</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Track position, check in, cancel, or reschedule online</span></li>
              </ul>
              <Link to="/shops" className="btn btn-secondary">Browse shops</Link>
            </div>
            <div className="role-column">
              <h3>For barbers and shop owners</h3>
              <p>Authenticated dashboard with tenant-isolated shop controls.</p>
              <ul className="check-list">
                <li><Icon name="check" className="icon-sm" /><span>Approve or decline incoming appointment and queue requests</span></li>
                <li><Icon name="check" className="icon-sm" /><span>View today's appointments and active queue together</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Add walk-in customers with instant ticket generation</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Start service, complete service, or skip absent entries</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Pause and resume the walk-in queue with a reason</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Update services, durations, barber status, and hours</span></li>
              </ul>
              <Link to="/barber/login" className="btn btn-primary">Sign in to dashboard</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section section-subtle">
        <div className="container policy-grid">
          <div>
            <p className="eyebrow">No-show policy</p>
            <h2 style={{ margin: "0 0 12px", fontSize: "1.5rem", letterSpacing: "-0.02em" }}>
              Fair handling for missed slots
            </h2>
            <p style={{ margin: 0, color: "var(--ink-secondary)", fontSize: "0.94rem" }}>
              Customers sometimes run late or miss a booking unintentionally. Rather than requiring upfront deposits or penalizing users immediately, Kramo relies on clear reminders, flexible rescheduling, and a configurable grace period set by each shop.
            </p>
          </div>
          <div className="policy-points">
            <div className="policy-point">
              <h4>Configurable grace period</h4>
              <p>Each shop sets how long an appointment slot is held after its start time (for example 10 or 15 minutes).</p>
            </div>
            <div className="policy-point">
              <h4>Easy cancel and reschedule</h4>
              <p>Customers can release or move confirmed appointments from their ticket page before the shop marks them absent.</p>
            </div>
            <div className="policy-point">
              <h4>Automatic slot release</h4>
              <p>When a booking is cancelled or marked no-show, the slot becomes available again for the next customer immediately.</p>
            </div>
            <div className="policy-point">
              <h4>Audit history</h4>
              <p>Every transition, skip, cancellation, and slot release is recorded in booking history without assuming intent.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="alert alert-info">
            <Icon name="shield" className="icon-sm" />
            <div>
              <strong>Environment status:</strong> Kramo is built with a React + Vite PWA frontend and a FastAPI backend supporting SQLite (local demo) or Supabase PostgreSQL (production). Before public launch, configure your custom domain and finalize business contact details on the{" "}
              <Link to="/privacy" style={{ textDecoration: "underline" }}>Privacy Policy</Link> and{" "}
              <Link to="/terms" style={{ textDecoration: "underline" }}>Terms of Service</Link> pages.
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
