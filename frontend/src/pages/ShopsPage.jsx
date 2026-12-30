import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest, subscribeEvents } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { Alert } from "../components/ui/Alert.jsx";
import { Button } from "../components/ui/Button.jsx";
import { EmptyState } from "../components/ui/EmptyState.jsx";
import { ShopCardSkeleton } from "../components/ui/Skeleton.jsx";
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
    document.title = "Find a Barbershop | Kramo";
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

  const hasFilters = area !== "all" || status !== "all" || q.trim() !== "";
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
          <h1>Barbershops in Vadodara</h1>
          <p>Check live wait times, prices, and open chairs before you walk in or book a slot.</p>
        </div>
      </div>

      <div className="container">
        <div className="toolbar">
          <div className="toolbar-search">
            <Icon name="search" className="icon-sm" />
            <input
              type="search"
              className="input"
              placeholder="Search shop name or area..."
              aria-label="Search barbershops"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select
            className="select"
            style={{ width: "auto", minWidth: "145px" }}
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
            style={{ width: "auto", minWidth: "140px" }}
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="open">Open now</option>
            <option value="paused">Queue paused</option>
            <option value="closed">Closed</option>
          </select>
          <Button variant="secondary" size="sm" onClick={loadShops}>
            <Icon name="refresh" className="icon-sm" /> Refresh
          </Button>
          <span className="live-indicator">
            <span className={`live-square ${live ? "" : "offline"}`} />
            {live ? "Live" : "Connecting"}
          </span>
        </div>

        <div className="shop-list">
          {error ? (
            <Alert variant="error">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                <span>Couldn't load shops right now. {error}</span>
                <Button variant="secondary" size="sm" onClick={loadShops}>
                  Try again
                </Button>
              </div>
            </Alert>
          ) : shops === null ? (
            <>
              <ShopCardSkeleton />
              <ShopCardSkeleton />
              <ShopCardSkeleton />
            </>
          ) : shops.length === 0 ? (
            <EmptyState
              title={hasFilters ? "No shops match your search" : "No shops available yet"}
              description={
                hasFilters
                  ? "Try clearing your search or choosing a different area or status."
                  : "Check back soon as local barbershops come online."
              }
              action={
                hasFilters && (
                  <Button variant="secondary" size="sm" onClick={resetFilters}>
                    Clear filters
                  </Button>
                )
              }
            />
          ) : (
            shops.map((shop) => {
              const badgeStatus = !shop.is_open ? "Closed" : shop.queue_paused ? "Paused" : "Open";
              const waitText = !shop.is_open
                ? "Closed"
                : shop.queue_paused
                  ? "Paused"
                  : formatWaitEstimate(shop.queue.estimated_wait_minutes, shop.queue.estimate_note);

              const ctaText = !shop.is_open
                ? "View Hours & Book"
                : shop.queue_paused || !shop.allow_walkins
                  ? "Book Time Slot"
                  : "Book or Join Queue";
              const isSecondaryCta = !shop.is_open || shop.queue_paused;

              return (
                <Link to={`/shops/${shop.slug}`} className="shop-row-card" key={shop.slug}>
                  <div>
                    <div className="shop-title-line">
                      <h2 className="shop-title-text">{shop.name}</h2>
                      <StatusBadge status={badgeStatus} />
                      {shop.is_demo && <span className="badge">Demo</span>}
                    </div>
                    <p className="shop-address">{shop.address}</p>
                    <div className="shop-meta-line">
                      <span>
                        <Icon name="mapPin" className="icon-sm" /> {shop.area}, {shop.city}
                      </span>
                      <span>
                        <Icon name="scissors" className="icon-sm" /> {shop.services_count} services
                        {shop.starting_price_inr !== null && (
                          <>
                            {" \u00b7 "}
                            <span className="shop-price-highlight">From {formatInr(shop.starting_price_inr)}</span>
                          </>
                        )}
                      </span>
                    </div>
                    {shop.queue_paused && shop.pause_reason && (
                      <p style={{ margin: "8px 0 0", fontSize: "0.84rem", color: "var(--warning)" }}>
                        Queue paused: {shop.pause_reason}
                      </p>
                    )}
                    {!shop.is_open && (
                      <p style={{ margin: "8px 0 0", fontSize: "0.84rem", color: "var(--danger)" }}>
                        Currently closed for walk-ins. You can still book an upcoming slot.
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
                      <span className="stat-item-label">Est. wait</span>
                      <span className="stat-item-value" style={{ fontSize: "0.94rem" }}>
                        {waitText}
                      </span>
                    </div>
                  </div>

                  <div>
                    <span className={`shop-cta-label ${isSecondaryCta ? "secondary" : ""}`}>
                      {ctaText} <Icon name="arrowRight" className="icon-sm" />
                    </span>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
