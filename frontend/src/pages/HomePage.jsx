import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { formatWaitEstimate } from "../utils.js";

export default function HomePage() {
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ticketCode, setTicketCode] = useState("");

  useEffect(() => {
    document.title = "Kramo | Skip the barber shop wait";
    let active = true;
    apiRequest("/api/shops")
      .then(async (list) => {
        if (!active) return;
        const firstSlug = list?.shops?.[0]?.slug;
        if (!firstSlug) {
          setSnapshot(null);
          return;
        }
        const detail = await apiRequest(`/api/shops/${encodeURIComponent(firstSlug)}`);
        if (active) setSnapshot(detail);
      })
      .catch(() => {
        if (active) setSnapshot(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleQuickTrack = (e) => {
    e.preventDefault();
    const cleaned = ticketCode.trim().toUpperCase();
    if (!cleaned) return;
    navigate(`/ticket/${encodeURIComponent(cleaned)}`);
  };

  const boardRows = snapshot ? (snapshot.queue.board || []).slice(0, 4) : [];

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <p className="eyebrow">
              <Icon name="mapPin" className="icon-sm" />
              Vadodara, Gujarat
            </p>
            <h1>Skip the wait at your barber shop.</h1>
            <p className="hero-lead">
              Check live wait times before you step out. Book a time slot or join the walk-in queue from your phone — and walk in right when it's your turn.
            </p>

            <div className="hero-actions">
              <Link to="/shops" className="btn btn-primary btn-lg">
                Find a barber shop <Icon name="arrowRight" className="icon-sm" />
              </Link>
              <Link to="/barber/login" className="btn btn-secondary btn-lg">
                I run a shop
              </Link>
            </div>

            <form className="hero-quick-track" onSubmit={handleQuickTrack}>
              <Icon name="ticket" className="icon-sm" />
              <input
                type="text"
                placeholder="Have a ticket code? e.g. KR-1002"
                aria-label="Enter ticket code to track"
                value={ticketCode}
                onChange={(e) => setTicketCode(e.target.value)}
              />
              <button type="submit" className="btn btn-dark btn-sm">
                Track
              </button>
            </form>

            <div className="hero-trust-row">
              <span className="hero-trust-item">
                <Icon name="check" className="icon-sm" />
                Live wait times
              </span>
              <span className="hero-trust-item">
                <Icon name="check" className="icon-sm" />
                No deposit needed
              </span>
              <span className="hero-trust-item">
                <Icon name="check" className="icon-sm" />
                Easy reschedule
              </span>
            </div>
          </div>

          <aside className="preview-panel" aria-label="Live shop queue preview">
            <div className="preview-header">
              <span className="preview-title">
                {snapshot ? "Live right now" : "Live queue preview"}
              </span>
              <span className="live-indicator">
                <span className={`live-square ${snapshot ? "" : "offline"}`} />
                {snapshot ? "Updating live" : "Ready"}
              </span>
            </div>
            <div className="preview-body">
              {loading ? (
                <div className="loading-state" style={{ padding: "28px 0" }}>
                  Checking open shops...
                </div>
              ) : !snapshot ? (
                <div style={{ textAlign: "center", padding: "18px 8px" }}>
                  <div className="step-icon-box" style={{ margin: "0 auto 12px" }}>
                    <Icon name="scissors" />
                  </div>
                  <p className="preview-shop-name" style={{ marginBottom: "6px" }}>
                    Know before you go
                  </p>
                  <p style={{ margin: "0 0 18px", fontSize: "0.88rem", color: "var(--ink-secondary)" }}>
                    As soon as shops open for the day, their live queue counts and wait estimates appear right here.
                  </p>
                  <Link to="/shops" className="btn btn-primary btn-sm">
                    Explore shops
                  </Link>
                </div>
              ) : (
                <>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "10px" }}>
                    <div>
                      <p className="preview-shop-name">{snapshot.name}</p>
                      <p className="preview-shop-area">
                        {snapshot.area}, {snapshot.city}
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
                      <span className="preview-metric-label">Barbers</span>
                      <span className="preview-metric-value">{snapshot.queue.active_barbers_count}</span>
                    </div>
                    <div className="preview-metric">
                      <span className="preview-metric-label">Est. wait</span>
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
                        <span>No wait right now — chairs are open!</span>
                      </div>
                    ) : (
                      boardRows.map((row, i) => (
                        <div className="preview-row" key={i}>
                          <span>
                            {row.status === "In Service" ? "In chair now" : `#${row.position} in line`}
                            {" \u00b7 "}
                            <span style={{ color: "var(--ink-muted)" }}>{row.duration_minutes} min</span>
                          </span>
                          <StatusBadge status={row.status} />
                        </div>
                      ))
                    )}
                  </div>

                  <div className="preview-footer-note">
                    <span>Wait times are estimates.</span>
                    <Link to={`/shops/${snapshot.slug}`} style={{ color: "var(--accent)", fontWeight: 600 }}>
                      Book this shop &rarr;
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
            <h2>How it works</h2>
            <p>Three quick steps — no phone calls, no guessing how long the line is.</p>
          </div>
          <div className="steps-grid">
            <div className="step-card">
              <div className="step-icon-box">
                <Icon name="search" />
              </div>
              <h3>1. Pick a shop &amp; service</h3>
              <p>See live waiting times, open barbers, and transparent prices before leaving home.</p>
            </div>
            <div className="step-card">
              <div className="step-icon-box">
                <Icon name="calendar" />
              </div>
              <h3>2. Book or join the queue</h3>
              <p>Reserve a time slot or request a walk-in spot. You'll get a simple ticket code right away.</p>
            </div>
            <div className="step-card">
              <div className="step-icon-box">
                <Icon name="clock" />
              </div>
              <h3>3. Walk in on time</h3>
              <p>Track your place live on your phone. Plans changed? Cancel or reschedule in one tap.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="roles-split">
            <div className="role-column">
              <h3>For customers</h3>
              <p>Spend less time sitting in waiting chairs and more time doing your thing.</p>
              <ul className="check-list">
                <li><Icon name="check" className="icon-sm" /><span>See live queue counts &amp; wait estimates</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Clear service durations and prices upfront</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Book ahead or join as a walk-in</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Check in, cancel, or reschedule online</span></li>
              </ul>
              <Link to="/shops" className="btn btn-primary">Find a barber shop</Link>
            </div>
            <div className="role-column">
              <h3>For barber shops</h3>
              <p>Manage walk-ins, bookings, and chairs calmly from one simple screen.</p>
              <ul className="check-list">
                <li><Icon name="check" className="icon-sm" /><span>Approve or decline incoming requests in one tap</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Keep walk-ins and appointments in one queue</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Pause the queue anytime you need a break</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Update services, prices, and hours in seconds</span></li>
              </ul>
              <Link to="/barber/login" className="btn btn-secondary">Shop owner sign in</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
