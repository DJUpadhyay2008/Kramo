import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest, subscribeEvents } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { Modal } from "../components/Modal.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { useToast } from "../components/Toast.jsx";
import {
  formatDateLabel,
  formatInr,
  formatTimestamp,
  formatWaitEstimate,
  getSavedTickets,
  saveTicketRef,
} from "../utils.js";

function TicketLookup() {
  const navigate = useNavigate();
  const [codeInput, setCodeInput] = useState("");
  const saved = getSavedTickets();

  useEffect(() => {
    document.title = "Track Ticket | Kramo";
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    const raw = codeInput.trim().toUpperCase();
    if (!raw) return;
    navigate(`/ticket/${encodeURIComponent(raw)}`);
  };

  return (
    <>
      <div className="page-header">
        <div className="container container-narrow">
          <div className="breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <span>Track ticket</span>
          </div>
          <h1>Track your ticket</h1>
          <p>Enter your digital ticket code to view live queue position, estimated wait time, check in, or cancel/reschedule.</p>
        </div>
      </div>

      <div className="container container-narrow" style={{ paddingTop: "32px", paddingBottom: "64px" }}>
        <section className="panel">
          <form onSubmit={handleSubmit} style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "flex-end" }}>
            <div className="form-group" style={{ flex: "1 1 240px", marginBottom: 0 }}>
              <label className="form-label" htmlFor="lookup-code-input">Ticket code</label>
              <input
                type="text"
                id="lookup-code-input"
                className="input mono"
                placeholder="e.g. KR-1002"
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary">Look up ticket</button>
          </form>
          <p className="form-hint" style={{ margin: "12px 0 0" }}>
            Demo sample tickets to try:{" "}
            <Link to="/ticket/KR-1002" className="mono" style={{ color: "var(--accent)", textDecoration: "underline" }}>KR-1002</Link> (walk-in queue),{" "}
            <Link to="/ticket/KR-2001" className="mono" style={{ color: "var(--accent)", textDecoration: "underline" }}>KR-2001</Link> (confirmed appointment),{" "}
            <Link to="/ticket/KR-3001" className="mono" style={{ color: "var(--accent)", textDecoration: "underline" }}>KR-3001</Link> (pending admin approval).
          </p>
        </section>

        {saved.length > 0 && (
          <section className="panel">
            <div className="panel-header">
              <h2>Recent tickets in this browser</h2>
            </div>
            <div className="saved-ticket-list">
              {saved.map((t) => (
                <Link key={t.ticket_code} to={`/ticket/${t.ticket_code}`} className="saved-ticket-row">
                  <div>
                    <span className="mono" style={{ fontWeight: 700 }}>{t.ticket_code}</span>
                    <span style={{ marginLeft: "8px", color: "var(--ink-secondary)", fontSize: "0.86rem" }}>
                      {t.shop_name}
                    </span>
                  </div>
                  <StatusBadge status={t.status || "Saved"} />
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}

export default function TicketPage() {
  const { code } = useParams();
  const codeParam = (code || "").trim().toUpperCase();
  const showToast = useToast();

  const [ticket, setTicket] = useState(null);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);

  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [showReschedModal, setShowReschedModal] = useState(false);
  const [reschedDate, setReschedDate] = useState("");
  const [reschedTime, setReschedTime] = useState("");
  const [reschedSlots, setReschedSlots] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadTicket = useCallback(async () => {
    if (!codeParam) return;
    const t = await apiRequest(`/api/tickets/${encodeURIComponent(codeParam)}`);
    saveTicketRef(t);
    setTicket(t);
    setError("");
  }, [codeParam]);

  useEffect(() => {
    if (!codeParam) return;
    document.title = `Ticket ${codeParam} | Kramo`;
    Promise.all([loadTicket(), apiRequest("/api/meta").then(setMeta)]).catch((err) => {
      setError(err.message);
    });
  }, [codeParam, loadTicket]);

  const branchSlug = ticket?.branch?.slug;
  useEffect(() => {
    if (!codeParam || !branchSlug) return undefined;
    const unsubTicket = subscribeEvents(
      `ticket:${codeParam}`,
      () => {
        loadTicket().catch(() => {});
      },
      (connected) => setLive(connected)
    );
    const unsubBranch = subscribeEvents(`branch:${branchSlug}`, () => {
      loadTicket().catch(() => {});
    });
    return () => {
      unsubTicket();
      unsubBranch();
    };
  }, [codeParam, branchSlug, loadTicket]);

  useEffect(() => {
    if (!showReschedModal || !ticket || !reschedDate) return;
    setReschedSlots(null);
    apiRequest(
      `/api/shops/${encodeURIComponent(ticket.branch.slug)}/slots?date=${encodeURIComponent(reschedDate)}&service_id=${encodeURIComponent(ticket.service.id)}`
    )
      .then((data) => {
        setReschedSlots(data);
        const open = (data.slots || []).filter((s) => s.available);
        setReschedTime(open[0]?.time || "");
      })
      .catch((err) => showToast(err.message, true));
  }, [showReschedModal, ticket, reschedDate, showToast]);

  if (!codeParam) return <TicketLookup />;

  if (error) {
    return (
      <div className="container container-narrow" style={{ padding: "48px 24px" }}>
        <div className="alert alert-error" style={{ marginBottom: "16px" }}>
          <Icon name="alertCircle" className="icon-sm" />
          <span>{error}</span>
        </div>
        <Link to="/ticket" className="btn btn-secondary">Try another ticket code</Link>
      </div>
    );
  }

  if (!ticket) {
    return <div className="container loading-state">Loading ticket {codeParam}...</div>;
  }

  const appt = ticket.appointment;
  const isActiveQueue = ticket.queue.in_queue && ticket.status !== "In Service";

  const handleCheckIn = async () => {
    setBusy(true);
    try {
      const updated = await apiRequest(`/api/tickets/${encodeURIComponent(codeParam)}/check-in`, { method: "POST" });
      saveTicketRef(updated);
      setTicket(updated);
      showToast("Checked in. The barber can see you have arrived.");
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      const updated = await apiRequest(`/api/tickets/${encodeURIComponent(codeParam)}/cancel`, {
        method: "POST",
        body: { reason: cancelReason.trim() || "Cancelled by customer" },
      });
      saveTicketRef(updated);
      setTicket(updated);
      setShowCancelModal(false);
      showToast("Ticket cancelled and slot released.");
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleReschedule = async () => {
    if (!reschedTime) {
      showToast("Select an open time slot first.", true);
      return;
    }
    setBusy(true);
    try {
      const updated = await apiRequest(`/api/tickets/${encodeURIComponent(codeParam)}/reschedule`, {
        method: "POST",
        body: { scheduled_date: reschedDate, scheduled_time: reschedTime },
      });
      saveTicketRef(updated);
      setTicket(updated);
      setShowReschedModal(false);
      showToast(`Rescheduled to ${reschedDate} at ${reschedTime}.`);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="container container-narrow">
          <div className="breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <Link to="/ticket">Track ticket</Link>
            <span>/</span>
            <span className="mono">{ticket.ticket_code}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
            <h1 style={{ margin: 0 }}>Digital queue ticket</h1>
            <span className="live-indicator">
              <span className={`live-square ${live ? "" : "offline"}`} />
              {live ? "Live updates" : "Manual refresh"}
            </span>
          </div>
        </div>
      </div>

      <div className="container container-narrow" style={{ paddingTop: "28px", paddingBottom: "56px" }}>
        <article className="ticket-card">
          <div className="ticket-top">
            <div>
              <span className="stat-item-label">Ticket code</span>
              <div className="ticket-code-big">{ticket.ticket_code}</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <StatusBadge status={ticket.status} />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadTicket().catch((e) => showToast(e.message, true))}>
                <Icon name="refresh" className="icon-sm" /> Refresh
              </button>
            </div>
          </div>

          <div className="ticket-body">
            {!["Declined", "Cancelled", "No-show"].includes(ticket.status) && (() => {
              const stageMap = {
                "Pending Approval": 1,
                "Confirmed": 2,
                "Waiting": 2,
                "Arrived": 2,
                "In Service": 3,
                "Completed": 4,
              };
              const stage = stageMap[ticket.status] || 1;
              const steps = ["Requested", "Approved", "In chair", "Done"];
              return (
                <div className="ticket-stepper" aria-label="Ticket progress">
                  {steps.map((label, idx) => {
                    const num = idx + 1;
                    const cls = num < stage ? "done" : num === stage ? "current" : "";
                    return (
                      <div key={label} className={`ticket-step ${cls}`}>
                        <span className="ticket-step-bar" />
                        <span>{label}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
            {ticket.status === "Pending Approval" && (
              <div className="alert alert-warning" style={{ marginBottom: "18px" }}>
                <Icon name="clock" className="icon-sm" />
                <span>
                  <strong>Pending admin approval:</strong> Your request has been sent to the shop admin. You will be able to check in once it is approved. This page updates automatically.
                </span>
              </div>
            )}
            {ticket.status === "Declined" && (
              <div className="alert alert-error" style={{ marginBottom: "18px" }}>
                <Icon name="alertCircle" className="icon-sm" />
                <span>
                  <strong>Request declined:</strong> {ticket.status_reason || "The shop admin could not accept this request."} You can choose another time or shop anytime.
                </span>
              </div>
            )}
            {ticket.branch.queue_paused && isActiveQueue && (
              <div className="alert alert-warning" style={{ marginBottom: "18px" }}>
                <Icon name="pause" className="icon-sm" />
                <span>
                  <strong>Shop queue paused:</strong> {ticket.branch.pause_reason || "Updates will resume shortly."}
                </span>
              </div>
            )}

            <div className="ticket-kpi-strip">
              <div className="ticket-kpi">
                <span className="ticket-kpi-label">
                  {ticket.status === "Pending Approval"
                    ? "Approval status"
                    : ticket.kind === "appointment" && !ticket.queue.in_queue
                      ? "Scheduled slot"
                      : "Queue position"}
                </span>
                <span className="ticket-kpi-val">
                  {ticket.status === "Pending Approval"
                    ? "Pending"
                    : ticket.status === "In Service"
                      ? "In chair"
                      : ticket.queue.position
                        ? `#${ticket.queue.position}`
                        : appt
                          ? appt.scheduled_time
                          : "N/A"}
                </span>
              </div>
              <div className="ticket-kpi">
                <span className="ticket-kpi-label">People ahead</span>
                <span className="ticket-kpi-val">
                  {ticket.queue.customers_ahead !== null && ticket.queue.customers_ahead !== undefined
                    ? ticket.queue.customers_ahead
                    : "N/A"}
                </span>
              </div>
              <div className="ticket-kpi">
                <span className="ticket-kpi-label">Wait estimate</span>
                <span className="ticket-kpi-val" style={{ fontSize: "1.05rem" }}>
                  {ticket.status === "Pending Approval"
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
                              : "N/A"}
                </span>
              </div>
            </div>

            <div className="kv-list">
              <span className="kv-label">Shop</span>
              <span className="kv-value">
                <Link to={`/shops/${ticket.branch.slug}`} style={{ color: "var(--accent)", textDecoration: "underline" }}>
                  {ticket.branch.name}
                </Link>{" "}
                ({ticket.branch.area})
              </span>

              <span className="kv-label">Address</span>
              <span className="kv-value">{ticket.branch.address}</span>

              <span className="kv-label">Customer</span>
              <span className="kv-value">{ticket.customer_name} ({ticket.customer_phone_masked})</span>

              <span className="kv-label">Service</span>
              <span className="kv-value">
                {ticket.service.name} &middot; {ticket.service.duration_minutes} min &middot; {formatInr(ticket.service.price_inr)}
              </span>

              <span className="kv-label">Barber</span>
              <span className="kv-value">{ticket.assigned_barber || ticket.preferred_barber}</span>

              {appt && (
                <>
                  <span className="kv-label">Appointment time</span>
                  <span className="kv-value mono">{appt.scheduled_date} at {appt.scheduled_time} IST</span>
                  <span className="kv-label">Grace period</span>
                  <span className="kv-value">
                    {ticket.branch.grace_period_minutes} min
                    {appt.grace_expires_at ? ` (held until ${formatTimestamp(appt.grace_expires_at)})` : ""}
                  </span>
                  <span className="kv-label">Deposit</span>
                  <span className="kv-value">None required</span>
                </>
              )}

              <span className="kv-label">Type</span>
              <span className="kv-value">
                {ticket.kind === "appointment" ? "Booked appointment" : "Walk-in queue ticket"}
              </span>
            </div>

            <p className="form-hint" style={{ margin: "0 0 20px" }}>
              Estimated waiting times are calculated from customers ahead, service durations, and barbers on duty. They are estimates, not guaranteed start times.
            </p>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {ticket.actions.can_check_in && (
                <button type="button" className="btn btn-primary" disabled={busy} onClick={handleCheckIn}>
                  <Icon name="check" className="icon-sm" /> I have arrived (check in)
                </button>
              )}
              {ticket.actions.can_reschedule && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setReschedDate(ticket.appointment?.scheduled_date || meta?.today_ist || "");
                    setShowReschedModal(true);
                  }}
                >
                  <Icon name="calendar" className="icon-sm" /> Reschedule slot
                </button>
              )}
              {ticket.actions.can_cancel && (
                <button type="button" className="btn btn-danger" onClick={() => setShowCancelModal(true)}>
                  Cancel ticket
                </button>
              )}
              <Link to={`/shops/${ticket.branch.slug}`} className="btn btn-secondary">
                Back to shop
              </Link>
            </div>
          </div>
        </article>
      </div>

      {showCancelModal && (
        <Modal title={`Cancel ${ticket.ticket_code}`} onClose={() => setShowCancelModal(false)}>
          <p style={{ marginTop: 0, fontSize: "0.9rem", color: "var(--ink-secondary)" }}>
            Cancelling releases your slot immediately so another customer can use it.
          </p>
          <div className="form-group">
            <label className="form-label" htmlFor="cancel-reason-input">Reason (optional)</label>
            <input
              type="text"
              id="cancel-reason-input"
              className="input"
              placeholder="Plans changed"
              maxLength={200}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-secondary" onClick={() => setShowCancelModal(false)}>
              Keep ticket
            </button>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={handleCancel}>
              Confirm cancellation
            </button>
          </div>
        </Modal>
      )}

      {showReschedModal && (
        <Modal title={`Reschedule ${ticket.ticket_code}`} onClose={() => setShowReschedModal(false)}>
          <div className="form-group">
            <label className="form-label" htmlFor="resched-date">New date</label>
            <select
              id="resched-date"
              className="select"
              value={reschedDate}
              onChange={(e) => setReschedDate(e.target.value)}
            >
              {(meta?.bookable_dates || []).map((d) => (
                <option key={d} value={d}>{formatDateLabel(d)}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Available slots (IST)</label>
            {!reschedSlots ? (
              <span className="form-hint">Checking open slots...</span>
            ) : (reschedSlots.slots || []).every((s) => !s.available) ? (
              <div className="alert alert-warning" style={{ padding: "8px 10px", fontSize: "0.82rem" }}>
                {reschedSlots.reason || "No open slots on this date."}
              </div>
            ) : (
              <div className="slot-grid">
                {reschedSlots.slots.map((s) => (
                  <button
                    key={s.time}
                    type="button"
                    className={`slot-btn ${reschedTime === s.time ? "selected" : ""}`}
                    disabled={!s.available}
                    onClick={() => setReschedTime(s.time)}
                  >
                    {s.time}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "16px" }}>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={handleReschedule}>
              Save new time
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
