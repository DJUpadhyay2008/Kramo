import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { apiRequest, getToken, subscribeEvents } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { useToast } from "../components/Toast.jsx";
import { Alert } from "../components/ui/Alert.jsx";
import { Button } from "../components/ui/Button.jsx";
import { Input } from "../components/ui/Input.jsx";
import { LoadingState } from "../components/ui/LoadingState.jsx";
import { Select } from "../components/ui/Select.jsx";
import { formatDateLabel, formatInr, formatWaitEstimate, saveTicketRef } from "../utils.js";

export default function ShopDetailPage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const showToast = useToast();

  const [meta, setMeta] = useState(null);
  const [shop, setShop] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [live, setLive] = useState(false);

  const [mode, setMode] = useState(() => (searchParams.get("mode") === "queue" ? "queue" : "appointment")); // appointment | queue
  const [selectedServiceId, setSelectedServiceId] = useState(null);
  const [selectedBarberId, setSelectedBarberId] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [slotsData, setSlotsData] = useState(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState("");

  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mobileInfoTab, setMobileInfoTab] = useState("services"); // services | queue | info

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");

  const loadShop = useCallback(async () => {
    const data = await apiRequest(`/api/shops/${encodeURIComponent(slug)}`);
    setShop(data);
    document.title = `${data.name} | Kramo`;
    setSelectedServiceId((prev) => prev || data.services[0]?.id || null);
  }, [slug]);

  useEffect(() => {
    let active = true;
    if (getToken()) {
      apiRequest("/api/auth/me")
        .then((me) => {
          if (!active || !me?.user || me.user.role !== "customer") return;
          setName((prev) => prev || me.user.full_name || "");
          setPhone((prev) => prev || me.user.phone || "");
          if (me.user.email && !me.user.email.endsWith("@phone.kramo.local")) {
            setEmail((prev) => prev || me.user.email);
          }
        })
        .catch(() => {});
    }
    Promise.all([apiRequest("/api/meta"), apiRequest(`/api/shops/${encodeURIComponent(slug)}`)])
      .then(([m, s]) => {
        if (!active) return;
        setMeta(m);
        setShop(s);
        document.title = `${s.name} | Kramo`;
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
        <Alert variant="error">{loadError}</Alert>
        <p style={{ marginTop: "16px" }}>
          <Link to="/shops" className="btn btn-secondary">Back to all shops</Link>
        </p>
      </div>
    );
  }

  if (!shop || !meta) {
    return <LoadingState message="Loading shop details..." />;
  }

  const queueStatus = !shop.is_open ? "Closed" : shop.queue_paused ? "Paused" : "Open";
  const selectedService = shop.services.find((s) => s.id === selectedServiceId) || shop.services[0];
  const walkinAvailable = shop.is_open && shop.allow_walkins && !shop.queue_paused;

  const handleAppointmentSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!selectedServiceId) {
      setFormError("Please choose a service first.");
      return;
    }
    if (!selectedTime) {
      setFormError("Please pick an available time slot.");
      return;
    }
    if (!name.trim()) {
      setFormError("Please enter your name.");
      return;
    }
    if (!phone.trim()) {
      setFormError("Please enter your phone number.");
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
          customer_name: name.trim(),
          customer_phone: phone.trim(),
          customer_email: email.trim() || null,
          notes: notes.trim(),
        },
      });
      saveTicketRef(ticket);
      showToast(`Booking requested! Ticket ${ticket.ticket_code}`);
      navigate(`/ticket/${encodeURIComponent(ticket.ticket_code)}`);
    } catch (err) {
      setFormError(err.message);
      setSubmitting(false);
    }
  };

  const handleQueueSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!selectedServiceId) {
      setFormError("Please choose a service first.");
      return;
    }
    if (!name.trim()) {
      setFormError("Please enter your name.");
      return;
    }
    if (!phone.trim()) {
      setFormError("Please enter your phone number.");
      return;
    }
    setSubmitting(true);
    try {
      const ticket = await apiRequest(`/api/shops/${encodeURIComponent(slug)}/queue`, {
        method: "POST",
        body: {
          service_id: selectedServiceId,
          preferred_barber_id: selectedBarberId ? Number(selectedBarberId) : null,
          customer_name: name.trim(),
          customer_phone: phone.trim(),
        },
      });
      saveTicketRef(ticket);
      showToast(`Queue request sent! Ticket ${ticket.ticket_code}`);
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
                {shop.is_demo && <span className="badge">Demo</span>}
              </div>
              <p>{shop.address}</p>
              <div className="shop-meta-line" style={{ marginTop: "10px" }}>
                <span><Icon name="phone" className="icon-sm" /> {shop.phone}</span>
                <span><Icon name="clock" className="icon-sm" /> Grace period: {shop.grace_period_minutes} min</span>
                <span className="live-indicator">
                  <span className={`live-square ${live ? "" : "offline"}`} />
                  {live ? "Live queue" : "Connecting"}
                </span>
              </div>
            </div>
            <div>
              <span className="stat-item-label">Current wait</span>
              <div style={{ fontSize: "1.3rem", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                {!shop.is_open
                  ? "Closed"
                  : shop.queue_paused
                    ? "Queue paused"
                    : formatWaitEstimate(shop.queue.estimated_wait_minutes, shop.queue.estimate_note)}
              </div>
              <span className="form-hint">Estimate only</span>
            </div>
          </div>
          {shop.queue_paused && (
            <Alert variant="warning" style={{ marginTop: "16px" }}>
              <strong>Walk-in queue is paused:</strong>{" "}
              {shop.pause_reason || "New walk-in tickets are temporarily paused."} You can still book an advance appointment.
            </Alert>
          )}
        </div>
      </div>

      <div className="container detail-layout">
        <div className="detail-info-col">
          <div className="mobile-info-tabs tabs" role="tablist" aria-label="Shop information">
            <button
              type="button"
              className={`tab-btn ${mobileInfoTab === "services" ? "active" : ""}`}
              onClick={() => setMobileInfoTab("services")}
            >
              Services ({shop.services.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${mobileInfoTab === "queue" ? "active" : ""}`}
              onClick={() => setMobileInfoTab("queue")}
            >
              Live Queue ({shop.queue.waiting_count})
            </button>
            <button
              type="button"
              className={`tab-btn ${mobileInfoTab === "info" ? "active" : ""}`}
              onClick={() => setMobileInfoTab("info")}
            >
              Barbers &amp; Hours
            </button>
          </div>

          <section className={`panel ${mobileInfoTab !== "services" ? "mobile-tab-hidden" : ""}`}>
            <div className="panel-header">
              <h2>Services &amp; Prices</h2>
              <span className="form-hint">Tap to select</span>
            </div>
            <div className="service-list">
              {shop.services.length === 0 ? (
                <p className="form-hint">No services are listed right now.</p>
              ) : (
                shop.services.map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    className={`service-row ${s.id === selectedServiceId ? "selected" : ""}`}
                    onClick={() => setSelectedServiceId(s.id)}
                  >
                    <div>
                      <div className="service-name">{s.name}</div>
                      {s.description && <div className="service-desc">{s.description}</div>}
                    </div>
                    <div className="service-right">
                      <div className="service-price">{formatInr(s.price_inr)}</div>
                      <div className="service-dur">{s.duration_minutes} min</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>

          <section className={`panel ${mobileInfoTab !== "info" ? "mobile-tab-hidden" : ""}`}>
            <div className="panel-header">
              <h2>Barbers on duty</h2>
              <span className="form-hint">{shop.queue.active_barbers_count} active</span>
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

          <section className={`panel ${mobileInfoTab !== "queue" ? "mobile-tab-hidden" : ""}`}>
            <div className="panel-header">
              <h2>Live Queue</h2>
              <span className="form-hint">Names hidden</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "10px", marginBottom: "14px" }}>
              <div className="preview-metric">
                <span className="stat-item-label">In chair</span>
                <span className="stat-item-value">{shop.queue.in_service_count}</span>
              </div>
              <div className="preview-metric">
                <span className="stat-item-label">Waiting</span>
                <span className="stat-item-value">{shop.queue.waiting_count}</span>
              </div>
              <div className="preview-metric">
                <span className="stat-item-label">Free barbers</span>
                <span className="stat-item-value">{shop.queue.available_barbers_count}</span>
              </div>
            </div>
            <div className="preview-list" style={{ marginBottom: 0 }}>
              {(shop.queue.board || []).length === 0 ? (
                <p className="form-hint" style={{ margin: "4px 0" }}>No one is waiting right now.</p>
              ) : (
                shop.queue.board.map((row, idx) => (
                  <div className="preview-row" key={idx}>
                    <span style={{ minWidth: 0 }}>
                      <strong>{row.status === "In Service" ? "In chair" : `#${row.position}`}</strong>
                      {" \u00b7 "}
                      <span style={{ color: "var(--ink-muted)" }}>
                        {row.entry_type === "appointment" ? "Booked" : "Walk-in"} ({row.duration_minutes}m)
                      </span>
                    </span>
                    <StatusBadge status={row.status} />
                  </div>
                ))
              )}
            </div>
          </section>

          <section className={`panel ${mobileInfoTab !== "info" ? "mobile-tab-hidden" : ""}`}>
            <div className="panel-header">
              <h2>Opening hours</h2>
            </div>
            <table className="hours-table">
              <tbody>
                {shop.hours.map((h) => (
                  <tr key={h.day_of_week}>
                    <td>{h.day_name}</td>
                    <td>{h.is_closed ? "Closed" : `${h.open_time} – ${h.close_time}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <aside className="panel detail-booking-col">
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
              <Icon name="calendar" className="icon-sm" /> Book Slot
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
              <Icon name="users" className="icon-sm" /> Join Queue
            </button>
          </div>

          {formError && (
            <Alert variant="error" style={{ marginBottom: "14px" }}>
              {formError}
            </Alert>
          )}

          {shop.services.length > 0 && (
            <Select
              id="booking-service-select"
              label="Selected service"
              value={selectedServiceId || ""}
              onChange={(e) => setSelectedServiceId(Number(e.target.value))}
            >
              {shop.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} — {formatInr(s.price_inr)} ({s.duration_minutes} min)
                </option>
              ))}
            </Select>
          )}

          {mode === "appointment" ? (
            <form onSubmit={handleAppointmentSubmit} noValidate>
              <Select
                id="appt-date"
                label="Date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              >
                {(meta.bookable_dates || []).map((d, idx) => (
                  <option key={d} value={d}>
                    {idx === 0 ? "Today, " : idx === 1 ? "Tomorrow, " : ""}
                    {formatDateLabel(d)}
                  </option>
                ))}
              </Select>

              <div className="form-group">
                <label className="form-label">Pick a time (IST)</label>
                {slotsLoading ? (
                  <span className="form-hint">Checking open times...</span>
                ) : slotsError ? (
                  <Alert variant="error" style={{ padding: "8px 10px", fontSize: "0.84rem" }}>
                    {slotsError}
                  </Alert>
                ) : !slotsData || (slotsData.slots || []).every((s) => !s.available) ? (
                  <Alert variant="warning" style={{ padding: "8px 10px", fontSize: "0.84rem" }}>
                    {slotsData?.reason || "No open slots for this day."}
                  </Alert>
                ) : (
                  <div className="slot-grid">
                    {slotsData.slots.map((s) => (
                      <button
                        key={s.time}
                        type="button"
                        className={`slot-btn ${selectedTime === s.time ? "selected" : ""}`}
                        disabled={!s.available}
                        title={s.available ? `${s.spots_left} spot available` : "Booked"}
                        onClick={() => setSelectedTime(s.time)}
                      >
                        {s.time}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="form-row-2">
                <Input
                  id="appt-name"
                  label="Your name"
                  type="text"
                  autoComplete="name"
                  required
                  placeholder="e.g. Aarav Patel"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Input
                  id="appt-phone"
                  label="Phone number"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  placeholder="+91 98250 12345"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <details className="optional-fields-toggle">
                <summary>More options (barber preference, email, notes)</summary>
                <div style={{ paddingTop: "12px" }}>
                  <Select
                    id="appt-barber"
                    label="Preferred barber"
                    value={selectedBarberId}
                    onChange={(e) => setSelectedBarberId(e.target.value)}
                  >
                    <option value="">Any available barber</option>
                    {shop.barbers.map((b) => (
                      <option key={b.id} value={String(b.id)}>
                        {b.name}
                      </option>
                    ))}
                  </Select>

                  <Input
                    id="appt-email"
                    label="Email (optional)"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />

                  <Input
                    id="appt-notes"
                    label="Notes for the barber (optional)"
                    type="text"
                    maxLength={300}
                    placeholder="e.g. Short fade on sides"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </details>

              {selectedService && selectedTime && (
                <div
                  style={{
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius-md)",
                    padding: "10px 12px",
                    marginBottom: "12px",
                    fontSize: "0.84rem",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <strong style={{ color: "var(--ink)" }}>Booking summary:</strong>{" "}
                  {selectedService.name} ({formatInr(selectedService.price_inr)}) on{" "}
                  {formatDateLabel(selectedDate)} at <span className="mono">{selectedTime}</span> IST.
                </div>
              )}

              <p className="form-hint" style={{ margin: "0 0 14px" }}>
                No advance payment required. You'll get a ticket code to track your booking online. Slot held for {shop.grace_period_minutes} minutes.
              </p>

              <Button type="submit" variant="primary" size="lg" full disabled={submitting}>
                {submitting ? "Sending request..." : `Confirm Booking${selectedService ? ` (${formatInr(selectedService.price_inr)})` : ""}`}
              </Button>
            </form>
          ) : !walkinAvailable ? (
            <>
              <Alert variant="warning" style={{ marginBottom: "14px" }}>
                {!shop.is_open
                  ? "This shop is closed right now. Book a time slot for an upcoming open day instead."
                  : shop.queue_paused
                    ? shop.pause_reason || "Walk-in queue is paused right now."
                    : "Walk-in queue is disabled for this shop."}
              </Alert>
              <Button variant="secondary" full onClick={() => setMode("appointment")}>
                Book a Time Slot Instead
              </Button>
            </>
          ) : (
            <form onSubmit={handleQueueSubmit} noValidate>
              <p className="form-hint" style={{ margin: "0 0 14px" }}>
                Estimated wait if accepted now:{" "}
                <strong>{formatWaitEstimate(shop.queue.estimated_wait_minutes, shop.queue.estimate_note)}</strong>.
              </p>

              <Select
                id="queue-barber"
                label="Preferred barber"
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
              </Select>

              <Input
                id="queue-name"
                label="Your name"
                type="text"
                autoComplete="name"
                required
                placeholder="e.g. Aarav Patel"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />

              <Input
                id="queue-phone"
                label="Phone number"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="+91 98250 12345"
                hint="Hidden on public screens; used only to avoid duplicate tickets."
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />

              <Button type="submit" variant="primary" size="lg" full disabled={submitting}>
                {submitting ? "Joining queue..." : "Join Queue"}
              </Button>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}
