import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest, subscribeEvents } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { formatInr, formatWaitEstimate } from "../utils.js";

export default function ShopsPage() {
  const [area, setArea] = useState("all");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [areas, setAreas] = useState([]);
  const [shops, setShops] = useState(null);
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);

  useEffect(() => {
    document.title = "Barber Shops in Vadodara | Kramo";
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 200);
    return () => window.clearTimeout(t);
  }, [q]);

  const loadShops = useCallback(async () => {
    const params = new URLSearchParams();
    if (area !== "all") params.set("area", area);
    if (status !== "all") params.set("status", status);
    if (debouncedQ.trim()) params.set("q", debouncedQ.trim());

    try {
      const data = await apiRequest(`/api/shops?${params.toString()}`);
      setShops(data.shops || []);
      setError("");
      if (Array.isArray(data.areas) && data.areas.length > 0) {
        setAreas((prev) => (prev.length === 0 ? data.areas : prev));
      }
    } catch (err) {
      setError(err.message);
    }
  }, [area, status, debouncedQ]);

  useEffect(() => {
    loadShops();
  }, [loadShops]);

  useEffect(() => {
    return subscribeEvents(
      "global",
      () => {
        loadShops();
      },
      (connected) => setLive(connected)
    );
  }, [loadShops]);

  const resetFilters = () => {
    setArea("all");
    setStatus("all");
    setQ("");
  };

  return (
    <>
      <div className="page-header">
        <div className="container">
          <div className="breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <span>Shops</span>
          </div>
          <h1>Barber shops in Vadodara</h1>
          <p>Check open chairs, current queue counts, and estimated waiting times before you walk in or book an appointment.</p>
        </div>
      </div>

      <div className="container">
        <div className="toolbar">
          <div className="toolbar-search">
            <Icon name="search" className="icon-sm" />
            <input
              type="search"
              className="input"
              placeholder="Search by shop name or area..."
              aria-label="Search barber shops"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select
            className="select"
            style={{ width: "auto", minWidth: "160px" }}
            aria-label="Filter by area"
            value={area}
            onChange={(e) => setArea(e.target.value)}
          >
            <option value="all">All areas</option>
            {areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select
            className="select"
            style={{ width: "auto", minWidth: "150px" }}
            aria-label="Filter by queue status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="open">Open queue</option>
            <option value="paused">Queue paused</option>
            <option value="closed">Closed</option>
          </select>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadShops}>
            <Icon name="refresh" className="icon-sm" /> Refresh
          </button>
          <span className="live-indicator">
            <span className={`live-square ${live ? "" : "offline"}`} />
            {live ? "Live updates" : "Manual refresh"}
          </span>
        </div>

        <div className="shop-list">
          {error ? (
            <div className="alert alert-error">
              <Icon name="alertCircle" className="icon-sm" />
              <span>Unable to load barber shops: {error}</span>
            </div>
          ) : shops === null ? (
            <div className="loading-state">Loading Vadodara barber shops...</div>
          ) : shops.length === 0 ? (
            <div className="empty-state">
              <h3>No matching shops found</h3>
              <p>Try clearing your search term or selecting a different area or status filter.</p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
                Reset filters
              </button>
            </div>
          ) : (
            shops.map((shop) => {
              const badgeStatus = !shop.is_open ? "Closed" : shop.queue_paused ? "Paused" : "Open";
              const waitText = !shop.is_open
                ? "Closed"
                : shop.queue_paused
                  ? "Paused"
                  : formatWaitEstimate(shop.queue.estimated_wait_minutes, shop.queue.estimate_note);

              return (
                <article className="shop-row-card" key={shop.slug}>
                  <div>
                    <div className="shop-title-line">
                      <h2>
                        <Link to={`/shops/${shop.slug}`}>{shop.name}</Link>
                      </h2>
                      <StatusBadge status={badgeStatus} />
                      {shop.is_demo && <span className="badge">Sample demo</span>}
                    </div>
                    <p className="shop-address">{shop.address}</p>
                    <div className="shop-meta-line">
                      <span>
                        <Icon name="mapPin" className="icon-sm" /> {shop.area}, {shop.city}
                      </span>
                      <span>
                        <Icon name="scissors" className="icon-sm" /> {shop.services_count} services
                        {shop.starting_price_inr !== null ? ` from ${formatInr(shop.starting_price_inr)}` : ""}
                      </span>
                      <span>Grace period: {shop.grace_period_minutes} min</span>
                    </div>
                    {shop.queue_paused && shop.pause_reason && (
                      <p style={{ margin: "8px 0 0", fontSize: "0.82rem", color: "var(--brass)" }}>
                        {shop.pause_reason}
                      </p>
                    )}
                  </div>

                  <div className="shop-stats-inline">
                    <div>
                      <span className="stat-item-label">Waiting</span>
                      <span className="stat-item-value">{shop.queue.waiting_count}</span>
                    </div>
                    <div>
                      <span className="stat-item-label">Barbers on</span>
                      <span className="stat-item-value">{shop.queue.active_barbers_count}</span>
                    </div>
                    <div>
                      <span className="stat-item-label">Wait estimate</span>
                      <span className="stat-item-value" style={{ fontSize: "0.9rem" }}>
                        {waitText}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <Link to={`/shops/${shop.slug}`} className="btn btn-primary">
                      View &amp; book <Icon name="arrowRight" className="icon-sm" />
                    </Link>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
