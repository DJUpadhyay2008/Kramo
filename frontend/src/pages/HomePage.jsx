import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { Button } from "../components/ui/Button.jsx";
import { Skeleton } from "../components/ui/Skeleton.jsx";
import { formatWaitEstimate } from "../utils.js";

export default function HomePage() {
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ticketCode, setTicketCode] = useState("");

  useEffect(() => {
    document.title = "Kramo | Barbershop Appointments & Live Queue";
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
            <h1>Book a haircut or join the queue from your phone.</h1>
            <p className="hero-lead">
              Check live waiting times before you leave home. Reserve a time slot or join the walk-in queue, and walk in right when it's your turn.
            </p>

            <div className="hero-actions">
              <Link to="/shops" className="btn btn-primary btn-lg">
                Find a Barbershop <Icon name="arrowRight" className="icon-sm" />
              </Link>
              <Link to="/barber/login" className="btn btn-secondary btn-lg">
                For Shop Owners
              </Link>
            </div>

            <form className="hero-quick-track" onSubmit={handleQuickTrack}>
              <Icon name="ticket" className="icon-sm" />
              <input
                type="text"
                placeholder="Enter ticket code (e.g. KR-1002)"
                aria-label="Enter ticket code to track"
                autoCapitalize="characters"
                value={ticketCode}
                onChange={(e) => setTicketCode(e.target.value)}
              />
              <Button type="submit" variant="dark" size="sm">
                Track
              </Button>
            </form>

            <div className="hero-trust-row">
              <span className="hero-trust-item">
                <Icon name="check" className="icon-sm" />
                Live wait times
              </span>
              <span className="hero-trust-item">
                <Icon name="check" className="icon-sm" />
                No advance payment
              </span>
              <span className="hero-trust-item">
                <Icon name="check" className="icon-sm" />
                Easy reschedule
              </span>
            </div>
          </div>

          <div className="hero-visual-stack">
            <div className="hero-photo-frame">
              <img
                src="/barbershop-hero.jpg"
                alt="A barber cutting a customer's hair in a clean, sunlit local barbershop"
                loading="eager"
              />
            </div>

            <aside className="preview-panel" aria-label="Live shop queue preview">
              <div className="preview-header">
                <span className="preview-title">
                  {snapshot ? "Live shop status" : "Live queue preview"}
                </span>
                <span className="live-indicator">
                  <span className={`live-square ${snapshot ? "" : "offline"}`} />
                  {snapshot ? "Live" : "Ready"}
                </span>
              </div>
              <div className="preview-body">
                {loading ? (
                  <div style={{ padding: "8px 0" }}>
                    <Skeleton width="60%" height="20px" style={{ marginBottom: "8px" }} />
                    <Skeleton width="40%" height="14px" style={{ marginBottom: "16px" }} />
                    <Skeleton width="100%" height="58px" />
                  </div>
                ) : !snapshot ? (
                <div style={{ padding: "12px 4px" }}>
                  <p className="preview-shop-name" style={{ marginBottom: "6px" }}>
                    Know your wait before you go
                  </p>
                  <p style={{ margin: "0 0 16px", fontSize: "0.9rem", color: "var(--ink-secondary)" }}>
                    Browse local barbershops to view service prices, open barbers, and live queue times.
                  </p>
                  <Link to="/shops" className="btn btn-primary btn-sm">
                    Browse Shops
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
                      <span className="preview-metric-label">Barbers on</span>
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
                        <span>No wait right now — chairs are open.</span>
                      </div>
                    ) : (
                      boardRows.map((row, i) => (
                        <div className="preview-row" key={i}>
                          <span>
                            {row.status === "In Service" ? "In chair now" : `Position #${row.position}`}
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
                      Book or Join Queue &rarr;
                    </Link>
                  </div>
                </>
              )}
            </div>
          </aside>
          </div>
        </div>
      </section>

      <section className="section section-subtle" id="how-it-works">
        <div className="container">
          <div className="section-header">
            <h2>How Kramo works</h2>
            <p>Three simple steps — no phone calls, no guessing how long the line is.</p>
          </div>
          <div className="steps-grid">
            <div className="step-card">
              <span className="step-num">1</span>
              <h3>Pick a shop &amp; service</h3>
              <p>See live waiting times, open barbers, and clear prices before leaving home.</p>
            </div>
            <div className="step-card">
              <span className="step-num">2</span>
              <h3>Book a time or join queue</h3>
              <p>Choose an appointment slot or join the walk-in queue. You get a ticket code right away.</p>
            </div>
            <div className="step-card">
              <span className="step-num">3</span>
              <h3>Walk in when it's your turn</h3>
              <p>Follow your position live on your phone. Plans changed? Cancel or reschedule anytime.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="roles-split">
            <div className="role-column">
              <h3>For Customers</h3>
              <p>Skip sitting in crowded waiting areas.</p>
              <ul className="check-list">
                <li><Icon name="check" className="icon-sm" /><span>Live queue count and wait estimates</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Clear service durations and prices upfront</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Book an appointment or join the walk-in queue</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Check in, cancel, or reschedule from your ticket</span></li>
              </ul>
              <Link to="/shops" className="btn btn-primary">Find a Barbershop</Link>
            </div>
            <div className="role-column">
              <h3>For Barbershop Owners</h3>
              <p>Run walk-ins and appointments from one screen.</p>
              <ul className="check-list">
                <li><Icon name="check" className="icon-sm" /><span>Approve or decline incoming requests in one tap</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Manage walk-ins and booked slots together</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Pause the walk-in queue anytime you need a break</span></li>
                <li><Icon name="check" className="icon-sm" /><span>Update services, prices, barbers, and shop hours</span></li>
              </ul>
              <Link to="/barber/login" className="btn btn-secondary">Owner Sign In</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
