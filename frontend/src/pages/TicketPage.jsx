import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest, subscribeEvents } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { useToast } from "../components/Toast.jsx";
import { Alert } from "../components/ui/Alert.jsx";
import { Button } from "../components/ui/Button.jsx";
import { Dialog } from "../components/ui/Dialog.jsx";
import { Input } from "../components/ui/Input.jsx";
import { LoadingState } from "../components/ui/LoadingState.jsx";
import { Select } from "../components/ui/Select.jsx";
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
    document.title = "My Ticket | Kramo";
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
            <span>My Ticket</span>
          </div>
          <h1>Track your ticket</h1>
          <p>Enter your ticket code to see your place in line, check in at the shop, or reschedule.</p>
        </div>
      </div>

      <div className="container container-narrow" style={{ paddingTop: "28px", paddingBottom: "64px" }}>
        <section className="panel">
          <form onSubmit={handleSubmit} style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "flex-end" }}>
            <div className="form-group" style={{ flex: "1 1 220px", marginBottom: 0 }}>
              <label className="form-label" htmlFor="lookup-code-input">Ticket code</label>
              <input
                type="text"
                id="lookup-code-input"
                className="input mono"
                autoCapitalize="characters"
                placeholder="e.g. KR-1002"
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
              />
            </div>
            <Button type="submit" variant="primary">
              Find Ticket
            </Button>
          </form>
        </section>

        {saved.length > 0 && (
          <section className="panel">
            <div className="panel-header">
              <h2>Recent tickets on this device</h2>
            </div>
            <div className="saved-ticket-list">
              {saved.map((t) => (
                <Link key={t.ticket_code} to={`/ticket/${t.ticket_code}`} className="saved-ticket-row">
                  <div>
                    <span className="mono" style={{ fontWeight: 700 }}>{t.ticket_code}</span>
                    <span style={{ marginLeft: "10px", color: "var(--ink-secondary)", fontSize: "0.88rem" }}>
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
  const [notifyEnabled, setNotifyEnabled] = useState(
    () => typeof Notification !== "undefined" && Notification.permission === "granted"
  );
  const prevStatusRef = useRef(null);

  const loadTicket = useCallback(async () => {
    if (!codeParam) return;
    const t = await apiRequest(`/api/tickets/${encodeURIComponent(codeParam)}`);
    saveTicketRef(t);
    if (
      prevStatusRef.current &&
      prevStatusRef.current !== t.status &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
    ) {
      try {
        new Notification(`Kramo Ticket ${t.ticket_code}`, {
          body: `Status updated: ${t.status}`,
        });
      } catch {
        // ignore notification errors on unsupported mobile browsers
      }
    }
    prevStatusRef.current = t.status;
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
        <Alert variant="error" style={{ marginBottom: "16px" }}>
          {error}
        </Alert>
        <Link to="/ticket" className="btn btn-secondary">Try another ticket code</Link>
      </div>
    );
  }

  if (!ticket) {
    return <LoadingState message={`Loading ticket ${codeParam}...`} />;
  }

  const appt = ticket.appointment;
  const isActiveQueue = ticket.queue.in_queue && ticket.status !== "In Service";

  const handleCheckIn = async () => {
    setBusy(true);
    try {
      const updated = await apiRequest(`/api/tickets/${encodeURIComponent(codeParam)}/check-in`, { method: "POST" });
      saveTicketRef(updated);
      setTicket(updated);
      showToast("Checked in! The barber knows you've arrived.");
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
      showToast("Pick an open time slot first.", true);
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
      showToast(`Moved to ${reschedDate} at ${reschedTime}.`);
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
            <Link to="/ticket">My Ticket</Link>
            <span>/</span>
            <span className="mono">{ticket.ticket_code}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
            <h1 style={{ margin: 0 }}>Your Ticket</h1>
            <span className="live-indicator">
              <span className={`live-square ${live ? "" : "offline"}`} />
              {live ? "Updating live" : "Connecting"}
            </span>
          </div>
        </div>
      </div>

      <div className="container container-narrow" style={{ paddingTop: "24px", paddingBottom: "56px" }}>
        <article className="ticket-card">
          <div className="ticket-top">
            <div>
              <span className="stat-item-label">Ticket code</span>
              <div className="ticket-code-big">{ticket.ticket_code}</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <StatusBadge status={ticket.status} />
              <Button variant="secondary" size="sm" onClick={() => loadTicket().catch((e) => showToast(e.message, true))}>
                <Icon name="refresh" className="icon-sm" /> Refresh
              </Button>
            </div>
          </div>

          <div className="ticket-body">
            {!["Declined", "Cancelled", "No-show"].includes(ticket.status) && (() => {
              const stageMap = {
                "Pending Approval": 1,
                Confirmed: 2,
                Waiting: 2,
                Arrived: 2,
                "In Service": 3,
                Completed: 4,
              };
              const stage = stageMap[ticket.status] || 1;
              const steps = ["Requested", "Confirmed", "In Chair", "Done"];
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
              <Alert variant="warning" style={{ marginBottom: "18px" }}>
                <strong>Waiting for shop confirmation:</strong> The shop will accept or reply shortly. This page updates automatically.
              </Alert>
            )}
            {(ticket.status === "Confirmed" || ticket.status === "Waiting") && (
              <Alert variant="info" style={{ marginBottom: "18px" }}>
                <strong>Next step:</strong> Show code <span className="mono">{ticket.ticket_code}</span> when you reach {ticket.branch.name}
                {ticket.actions.can_check_in ? ", or tap “I've Arrived” below once you're at the shop." : "."}
              </Alert>
            )}
            {ticket.status === "Declined" && (
              <Alert variant="error" style={{ marginBottom: "18px" }}>
                <strong>Request declined:</strong> {ticket.status_reason || "The shop could not accept this request."} You can pick another time or shop anytime.
              </Alert>
            )}
            {ticket.branch.queue_paused && isActiveQueue && (
              <Alert variant="warning" style={{ marginBottom: "18px" }}>
                <strong>Queue paused:</strong> {ticket.branch.pause_reason || "Updates will resume shortly."}
              </Alert>
            )}

            <div className="ticket-kpi-strip">
              <div className="ticket-kpi">
                <span className="ticket-kpi-label">
                  {ticket.status === "Pending Approval"
                    ? "Status"
                    : ticket.kind === "appointment" && !ticket.queue.in_queue
                      ? "Booked time"
                      : "Your Position"}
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
                          : "—"}
                </span>
              </div>
              <div className="ticket-kpi">
                <span className="ticket-kpi-label">Ahead of you</span>
                <span className="ticket-kpi-val">
                  {ticket.queue.customers_ahead !== null && ticket.queue.customers_ahead !== undefined
                    ? `${ticket.queue.customers_ahead} ${ticket.queue.customers_ahead === 1 ? "person" : "people"}`
                    : "—"}
                </span>
              </div>
              <div className="ticket-kpi">
                <span className="ticket-kpi-label">Estimated wait</span>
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
                              : "—"}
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
                  <span className="kv-label">Time slot</span>
                  <span className="kv-value mono">{appt.scheduled_date} at {appt.scheduled_time} IST</span>
                  <span className="kv-label">Hold window</span>
                  <span className="kv-value">
                    {ticket.branch.grace_period_minutes} min
                    {appt.grace_expires_at ? ` (until ${formatTimestamp(appt.grace_expires_at)})` : ""}
                  </span>
                </>
              )}

              <span className="kv-label">Visit type</span>
              <span className="kv-value">
                {ticket.kind === "appointment" ? "Booked appointment" : "Walk-in queue"}
              </span>
            </div>

            <p className="form-hint" style={{ margin: "0 0 20px" }}>
              Waiting times are estimates based on people ahead and barbers on duty.
            </p>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {ticket.actions.can_check_in && (
                <Button variant="olive" disabled={busy} onClick={handleCheckIn}>
                  <Icon name="check" className="icon-sm" /> I've Arrived
                </Button>
              )}
              {ticket.actions.can_reschedule && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setReschedDate(ticket.appointment?.scheduled_date || meta?.today_ist || "");
                    setShowReschedModal(true);
                  }}
                >
                  <Icon name="calendar" className="icon-sm" /> Reschedule
                </Button>
              )}
              {ticket.actions.can_cancel && (
                <Button variant="danger" onClick={() => setShowCancelModal(true)}>
                  Cancel Ticket
                </Button>
              )}
              {typeof Notification !== "undefined" &&
                !notifyEnabled &&
                ["Pending Approval", "Confirmed", "Waiting", "Arrived"].includes(ticket.status) && (
                  <Button
                    variant="secondary"
                    onClick={async () => {
                      const perm = await Notification.requestPermission();
                      setNotifyEnabled(perm === "granted");
                      showToast(
                        perm === "granted"
                          ? "Browser alerts enabled for this ticket."
                          : "Browser alerts were not granted."
                      );
                    }}
                  >
                    Enable Browser Alerts
                  </Button>
                )}
              <Link to={`/shops/${ticket.branch.slug}`} className="btn btn-secondary">
                View Shop
              </Link>
            </div>
          </div>
        </article>
      </div>

      {showCancelModal && (
        <Dialog title={`Cancel ${ticket.ticket_code}?`} onClose={() => setShowCancelModal(false)}>
          <p style={{ marginTop: 0, fontSize: "0.9rem", color: "var(--ink-secondary)" }}>
            Cancelling frees up your spot right away so another customer can take it.
          </p>
          <Input
            id="cancel-reason-input"
            label="Reason (optional)"
            type="text"
            placeholder="Plans changed"
            maxLength={200}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
            <Button variant="secondary" onClick={() => setShowCancelModal(false)}>
              Keep Ticket
            </Button>
            <Button variant="danger" disabled={busy} onClick={handleCancel}>
              {busy ? "Cancelling..." : "Confirm Cancel"}
            </Button>
          </div>
        </Dialog>
      )}

      {showReschedModal && (
        <Dialog title={`Reschedule ${ticket.ticket_code}`} onClose={() => setShowReschedModal(false)}>
          <Select
            id="resched-date"
            label="New date"
            value={reschedDate}
            onChange={(e) => setReschedDate(e.target.value)}
          >
            {(meta?.bookable_dates || []).map((d) => (
              <option key={d} value={d}>{formatDateLabel(d)}</option>
            ))}
          </Select>

          <div className="form-group">
            <label className="form-label">Available times (IST)</label>
            {!reschedSlots ? (
              <span className="form-hint">Checking open times...</span>
            ) : (reschedSlots.slots || []).every((s) => !s.available) ? (
              <Alert variant="warning" style={{ padding: "8px 10px", fontSize: "0.84rem" }}>
                {reschedSlots.reason || "No open slots on this date."}
              </Alert>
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
            <Button variant="secondary" onClick={() => setShowReschedModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={busy} onClick={handleReschedule}>
              {busy ? "Saving..." : "Save New Time"}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
