import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest, subscribeEvents } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { useToast } from "../components/Toast.jsx";
import { formatDateLabel, formatInr, formatWaitEstimate, saveTicketRef } from "../utils.js";

export default function ShopDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const showToast = useToast();

  const [meta, setMeta] = useState(null);
  const [shop, setShop] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [live, setLive] = useState(false);

  const [mode, setMode] = useState("appointment");
  const [selectedServiceId, setSelectedServiceId] = useState(null);
  const [selectedBarberId, setSelectedBarberId] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [slotsData, setSlotsData] = useState(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState("");

  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");

  const loadShop = useCallback(async () => {
    const data = await apiRequest(`/api/shops/${encodeURIComponent(slug)}`);
    setShop(data);
    document.title = `${data.name} | Kramo Barber Edition`;
    setSelectedServiceId((prev) => prev || data.services[0]?.id || null);
  }, [slug]);

  useEffect(() => {
    let active = true;
    Promise.all([apiRequest("/api/meta"), apiRequest(`/api/shops/${encodeURIComponent(slug)}`)])
      .then(([m, s]) => {
        if (!active) return;
        setMeta(m);
        setShop(s);
        document.title = `${s.name} | Kramo Barber Edition`;
        setSelectedServiceId(s.services[0]?.id || null);
        setSelectedDate(m.bookable_dates?.[0] || m.today_ist);
      })
      .catch((err) => {
        if (active) setLoadError(err.message);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!slug) return undefined;
    return subscribeEvents(
      `branch:${slug}`,
      () => {
        loadShop().catch(() => {});
      },
      (connected) => setLive(connected)
    );
  }, [slug, loadShop]);

  useEffect(() => {
    if (mode !== "appointment" || !selectedServiceId || !selectedDate) return undefined;
    let active = true;
    setSlotsLoading(true);
    setSlotsError("");
    const params = new URLSearchParams({
      date: selectedDate,
      service_id: String(selectedServiceId),
    });
    if (selectedBarberId) params.set("barber_id", String(selectedBarberId));

    apiRequest(`/api/shops/${encodeURIComponent(slug)}/slots?${params.toString()}`)
      .then((data) => {
        if (!active) return;
        setSlotsData(data);
        const openSlots = (data.slots || []).filter((s) => s.available);
        setSelectedTime((prev) => (openSlots.some((s) => s.time === prev) ? prev : openSlots[0]?.time || ""));
      })
      .catch((err) => {
        if (active) setSlotsError(err.message);
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, mode, selectedServiceId, selectedBarberId, selectedDate]);

  if (loadError) {
    return (
      <div className="container" style={{ padding: "48px 24px" }}>
        <div className="alert alert-error">
          <Icon name="alertCircle" className="icon-sm" />
          <span>{loadError}</span>
        </div>
        <p style={{ marginTop: "16px" }}>
          <Link to="/shops" className="btn btn-secondary">Back to all shops</Link>
        </p>
      </div>
    );
  }

  if (!shop || !meta) {
    return <div className="container loading-state">Loading shop details...</div>;
  }

  const queueStatus = !shop.is_open ? "Closed" : shop.queue_paused ? "Paused" : "Open";
  const selectedService = shop.services.find((s) => s.id === selectedServiceId) || shop.services[0];
  const walkinAvailable = shop.is_open && shop.allow_walkins && !shop.queue_paused;

  const handleAppointmentSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!selectedTime) {
      setFormError("Please select an available time slot.");
      return;
    }
    setSubmitting(true);
    try {
      const ticket = await apiRequest(`/api/shops/${encodeURIComponent(slug)}/appointments`, {
        method: "POST",
        body: {
          service_id: selectedServiceId,
          preferred_barber_id: selectedBarberId ? Number(selectedBarberId) : null,
          scheduled_date: selectedDate,
          scheduled_time: selectedTime,
          customer_name: name,
          customer_phone: phone,
          customer_email: email.trim() || null,
          notes,
        },
      });
      saveTicketRef(ticket);
      showToast(`Request submitted (pending approval): ${ticket.ticket_code}`);
      navigate(`/ticket/${encodeURIComponent(ticket.ticket_code)}`);
    } catch (err) {
      setFormError(err.message);
      setSubmitting(false);
    }
  };

  const handleQueueSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      const ticket = await apiRequest(`/api/shops/${encodeURIComponent(slug)}/queue`, {
        method: "POST",
        body: {
          service_id: selectedServiceId,
          preferred_barber_id: selectedBarberId ? Number(selectedBarberId) : null,
          customer_name: name,
          customer_phone: phone,
        },
      });
      saveTicketRef(ticket);
      showToast(`Queue request sent (pending approval): ${ticket.ticket_code}`);
      navigate(`/ticket/${encodeURIComponent(ticket.ticket_code)}`);
    } catch (err) {
      setFormError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="container">
          <div className="breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <Link to="/shops">Shops</Link>
            <span>/</span>
            <span>{shop.name}</span>
          </div>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px", flexWrap: "wrap" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "6px" }}>
                <h1 style={{ margin: 0 }}>{shop.name}</h1>
                <StatusBadge status={queueStatus} />
                {shop.is_demo && <span className="badge">Sample demo data</span>}
              </div>
              <p>{shop.address}</p>
              <div className="shop-meta-line" style={{ marginTop: "10px" }}>
                <span><Icon name="phone" className="icon-sm" /> {shop.phone}</span>
                <span><Icon name="clock" className="icon-sm" /> Grace period: {shop.grace_period_minutes} min</span>
                <span className="live-indicator">
                  <span className={`live-square ${live ? "" : "offline"}`} />
                  {live ? "Live queue" : "Manual refresh"}
                </span>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <span className="stat-item-label">Current wait estimate</span>
              <div style={{ fontSize: "1.35rem", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                {!shop.is_open
                  ? "Closed"
                  : shop.queue_paused
                    ? "Queue paused"
                    : formatWaitEstimate(shop.queue.estimated_wait_minutes, shop.queue.estimate_note)}
              </div>
              <span className="form-hint">Estimate only, not guaranteed</span>
            </div>
          </div>
          {shop.queue_paused && (
            <div className="alert alert-warning" style={{ marginTop: "16px" }}>
              <Icon name="pause" className="icon-sm" />
              <div>
                <strong>Walk-in queue is paused:</strong>{" "}
                {shop.pause_reason || "The shop is temporarily pausing new walk-in tickets."} Advance appointments are still open.
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="container detail-layout">
        <div>
          <section className="panel">
            <div className="panel-header">
              <h2>Services and durations</h2>
              <span className="form-hint">Click a service to select it</span>
            </div>
            <div className="service-list">
              {shop.services.length === 0 ? (
                <div className="empty-state">No services are listed right now.</div>
              ) : (
                shop.services.map((s) => (
                  <div
                    key={s.id}
                    className={`service-row ${s.id === selectedServiceId ? "selected" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedServiceId(s.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedServiceId(s.id);
                      }
                    }}
                  >
                    <div>
                      <div className="service-name">{s.name}</div>
                      <div className="service-desc">{s.description}</div>
                    </div>
                    <div className="service-right">
                      <div className="service-price">{formatInr(s.price_inr)}</div>
                      <div className="service-dur">{s.duration_minutes} min</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>Barbers</h2>
              <span className="form-hint">{shop.queue.active_barbers_count} on duty</span>
            </div>
            <div className="barber-strip">
              {shop.barbers.map((b) => (
                <div className="barber-item" key={b.id}>
                  <div className="barber-item-name">{b.name}</div>
                  <div className="barber-item-spec">{b.specialty}</div>
                  <StatusBadge status={b.status.replace("_", " ")} />
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>Current queue board</h2>
              <span className="form-hint">Customer names hidden for privacy</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "12px", marginBottom: "14px" }}>
              <div style={{ border: "1px solid var(--border)", padding: "10px 12px", borderRadius: "3px" }}>
                <span className="stat-item-label">In service</span>
                <span className="stat-item-value">{shop.queue.in_service_count}</span>
              </div>
              <div style={{ border: "1px solid var(--border)", padding: "10px 12px", borderRadius: "3px" }}>
                <span className="stat-item-label">Waiting</span>
                <span className="stat-item-value">{shop.queue.waiting_count}</span>
              </div>
              <div style={{ border: "1px solid var(--border)", padding: "10px 12px", borderRadius: "3px" }}>
                <span className="stat-item-label">Available now</span>
                <span className="stat-item-value">{shop.queue.available_barbers_count}</span>
              </div>
            </div>
            <div className="preview-list" style={{ marginBottom: 0 }}>
              {(shop.queue.board || []).length === 0 ? (
                <p className="form-hint" style={{ margin: "4px 0" }}>Queue is currently empty.</p>
              ) : (
                shop.queue.board.map((row, idx) => (
                  <div className="preview-row" key={idx}>
                    <span>
                      {row.status === "In Service" ? "Chair occupied" : `Queue #${row.position}`}
                      {" \u00b7 "}
                      <span style={{ color: "var(--ink-muted)" }}>
                        {row.entry_type === "appointment" ? "Appointment" : "Walk-in"}, {row.duration_minutes} min
                      </span>
                    </span>
                    <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      {row.status !== "In Service" && (
                        <span className="form-hint mono">{formatWaitEstimate(row.estimated_wait_minutes, "Paused")}</span>
                      )}
                      <StatusBadge status={row.status} />
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>Opening hours</h2>
            </div>
            <table className="hours-table">
              <tbody>
                {shop.hours.map((h) => (
                  <tr key={h.day_of_week}>
                    <td>{h.day_name}</td>
                    <td>{h.is_closed ? "Closed" : `${h.open_time} to ${h.close_time}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <aside className="panel" style={{ position: "sticky", top: "82px" }}>
          <div className="tabs" role="tablist">
            <button
              type="button"
              className={`tab-btn ${mode === "appointment" ? "active" : ""}`}
              role="tab"
              aria-selected={mode === "appointment"}
              onClick={() => {
                setMode("appointment");
                setFormError("");
              }}
            >
              <Icon name="calendar" className="icon-sm" /> Book appointment
            </button>
            <button
              type="button"
              className={`tab-btn ${mode === "queue" ? "active" : ""}`}
              role="tab"
              aria-selected={mode === "queue"}
              onClick={() => {
                setMode("queue");
                setFormError("");
              }}
            >
              <Icon name="users" className="icon-sm" /> Join walk-in queue
            </button>
          </div>

          {formError && (
            <div className="alert alert-error" style={{ marginBottom: "14px" }}>
              <Icon name="alertCircle" className="icon-sm" />
              <span>{formError}</span>
            </div>
          )}

          {selectedService && (
            <div
              style={{
                background: "var(--surface-subtle)",
                border: "1px solid var(--border)",
                borderRadius: "3px",
                padding: "10px 12px",
                marginBottom: "14px",
                fontSize: "0.86rem",
                display: "flex",
                justifyContent: "space-between",
                gap: "10px",
              }}
            >
              <span>
                <strong>{selectedService.name}</strong> ({selectedService.duration_minutes} min)
              </span>
              <span className="mono" style={{ fontWeight: 600 }}>
                {formatInr(selectedService.price_inr)}
              </span>
            </div>
          )}

          {mode === "appointment" ? (
            <form onSubmit={handleAppointmentSubmit} noValidate>
              <div className="form-group">
                <label className="form-label" htmlFor="appt-barber">Preferred barber</label>
                <select
                  id="appt-barber"
                  className="select"
                  value={selectedBarberId}
                  onChange={(e) => setSelectedBarberId(e.target.value)}
                >
                  <option value="">Any available barber</option>
                  {shop.barbers.map((b) => (
                    <option key={b.id} value={String(b.id)}>
                      {b.name} ({b.status.replace("_", " ")})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="appt-date">Date</label>
                <select
                  id="appt-date"
                  className="select"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                >
                  {(meta.bookable_dates || []).map((d, idx) => (
                    <option key={d} value={d}>
                      {idx === 0 ? "Today, " : idx === 1 ? "Tomorrow, " : ""}
                      {formatDateLabel(d)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Available time slots (IST)</label>
                {slotsLoading ? (
                  <span className="form-hint">Checking open slots...</span>
                ) : slotsError ? (
                  <div className="alert alert-error" style={{ padding: "9px 11px", fontSize: "0.82rem" }}>
                    {slotsError}
                  </div>
                ) : !slotsData || (slotsData.slots || []).every((s) => !s.available) ? (
                  <div className="alert alert-warning" style={{ padding: "9px 11px", fontSize: "0.82rem" }}>
                    {slotsData?.reason || "No available slots for this selection."}
                  </div>
                ) : (
                  <div className="slot-grid">
                    {slotsData.slots.map((s) => (
                      <button
                        key={s.time}
                        type="button"
                        className={`slot-btn ${selectedTime === s.time ? "selected" : ""}`}
                        disabled={!s.available}
                        title={s.available ? `${s.spots_left} chair spot available` : "Booked"}
                        onClick={() => setSelectedTime(s.time)}
                      >
                        {s.time}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label className="form-label" htmlFor="appt-name">Full name</label>
                  <input type="text" id="appt-name" className="input" required placeholder="e.g. Aarav Patel" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="appt-phone">Phone number</label>
                  <input type="tel" id="appt-phone" className="input" required placeholder="+91 98250 12345" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="appt-email">Email (optional, for reminders)</label>
                <input type="email" id="appt-email" className="input" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="appt-notes">Notes (optional)</label>
                <input type="text" id="appt-notes" className="input" maxLength={300} placeholder="Short trim preference, etc." value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>

              <p className="form-hint" style={{ margin: "0 0 14px" }}>
                No deposit required. All appointment requests remain <strong>Pending Approval</strong> until accepted by the shop admin. Grace period: {shop.grace_period_minutes} minutes.
              </p>

              <button type="submit" className="btn btn-primary btn-full btn-lg" disabled={submitting}>
                {submitting ? "Submitting request..." : "Request appointment"}
              </button>
            </form>
          ) : !walkinAvailable ? (
            <>
              <div className="alert alert-warning" style={{ marginBottom: "14px" }}>
                <Icon name="alertCircle" className="icon-sm" />
                <span>
                  {!shop.is_open
                    ? "This shop is currently closed. Book an appointment for an upcoming open day instead."
                    : shop.queue_paused
                      ? shop.pause_reason || "The walk-in queue is temporarily paused."
                      : "Walk-in queue is currently disabled for this shop."}
                </span>
              </div>
              <button type="button" className="btn btn-secondary btn-full" onClick={() => setMode("appointment")}>
                Book an appointment instead
              </button>
            </>
          ) : (
            <form onSubmit={handleQueueSubmit} noValidate>
              <p className="form-hint" style={{ margin: "0 0 14px" }}>
                Estimated wait if approved now:{" "}
                <strong>{formatWaitEstimate(shop.queue.estimated_wait_minutes, shop.queue.estimate_note)}</strong>.
                All walk-in requests require shop admin approval before entering the live queue.
              </p>

              <div className="form-group">
                <label className="form-label" htmlFor="queue-barber">Preferred barber</label>
                <select
                  id="queue-barber"
                  className="select"
                  value={selectedBarberId}
                  onChange={(e) => setSelectedBarberId(e.target.value)}
                >
                  <option value="">Any available barber</option>
                  {shop.barbers
                    .filter((b) => b.status !== "off_duty")
                    .map((b) => (
                      <option key={b.id} value={String(b.id)}>
                        {b.name} ({b.status})
                      </option>
                    ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="queue-name">Your name</label>
                <input type="text" id="queue-name" className="input" required placeholder="e.g. Aarav Patel" value={name} onChange={(e) => setName(e.target.value)} />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="queue-phone">Phone number</label>
                <input type="tel" id="queue-phone" className="input" required placeholder="+91 98250 12345" value={phone} onChange={(e) => setPhone(e.target.value)} />
                <span className="form-hint">Masked on all public screens and used only to prevent duplicate active tickets.</span>
              </div>

              <button type="submit" className="btn btn-primary btn-full btn-lg" disabled={submitting}>
                {submitting ? "Submitting request..." : "Request queue ticket"}
              </button>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}
