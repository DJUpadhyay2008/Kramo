import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import QRCode from "qrcode";
import { apiRequest, setToken, subscribeEvents } from "../api.js";
import { AppointmentCard } from "../components/AppointmentCard.jsx";
import { Icon } from "../components/Icon.jsx";
import { QueueItemCard } from "../components/QueueItemCard.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { useToast } from "../components/Toast.jsx";
import { Alert } from "../components/ui/Alert.jsx";
import { Button } from "../components/ui/Button.jsx";
import { ConfirmDialog } from "../components/ui/ConfirmDialog.jsx";
import { Dialog } from "../components/ui/Dialog.jsx";
import { EmptyState } from "../components/ui/EmptyState.jsx";
import { Input } from "../components/ui/Input.jsx";
import { Select } from "../components/ui/Select.jsx";
import { DashboardSkeleton } from "../components/ui/Skeleton.jsx";
import { formatInr, formatTimestamp, formatWaitEstimate } from "../utils.js";

export default function BarberDashboardPage() {
  const navigate = useNavigate();
  const showToast = useToast();

  const [me, setMe] = useState(null);
  const [slug, setSlug] = useState("");
  const [dash, setDash] = useState(null);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("queue");
  const [apptFilter, setApptFilter] = useState("today");
  const [live, setLive] = useState(false);

  const [modal, setModal] = useState(null);
  const [formState, setFormState] = useState({});
  const [busy, setBusy] = useState(false);

  // Settings form state
  const [grace, setGrace] = useState(15);
  const [interval, setIntervalVal] = useState(30);
  const [allowWalkins, setAllowWalkins] = useState(true);
  const [hoursForm, setHoursForm] = useState([]);

  useEffect(() => {
    document.title = "Shop Dashboard | Kramo";
    apiRequest("/api/auth/me")
      .then((res) => {
        setMe(res);
        if (res?.branches?.length > 0) {
          setSlug(res.branches[0].slug);
        }
      })
      .catch(() => {
        setToken("");
        navigate("/barber/login", { replace: true });
      });
  }, [navigate]);

  const loadDashboard = useCallback(async () => {
    if (!slug) return;
    try {
      const data = await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/dashboard`);
      setDash(data);
      setGrace(data.branch.grace_period_minutes);
      setIntervalVal(data.branch.default_slot_interval_minutes);
      setAllowWalkins(data.branch.allow_walkins);
      setHoursForm(data.hours.map((h) => ({ ...h })));
      setError("");
    } catch (err) {
      if (err.status === 401) {
        setToken("");
        navigate("/barber/login", { replace: true });
        return;
      }
      setError(err.message);
    }
  }, [slug, navigate]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!slug) return undefined;
    return subscribeEvents(
      `branch:${slug}`,
      (evt) => {
        if (evt?.type === "appointment_requested" || evt?.type === "queue_requested") {
          const code = evt.payload?.ticket_code || "";
          const label = evt.type === "appointment_requested" ? "appointment" : "walk-in queue";
          showToast(`New ${label} request ${code}.`);
        }
        if (!modal && activeTab !== "settings") {
          loadDashboard();
        }
      },
      (connected) => setLive(connected)
    );
  }, [slug, modal, activeTab, loadDashboard, showToast]);

  if (error) {
    return (
      <div className="container" style={{ padding: "48px 24px" }}>
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }

  if (!me || !dash) {
    return <DashboardSkeleton />;
  }

  if (!me.branches || me.branches.length === 0) {
    return (
      <div className="container" style={{ padding: "48px 24px" }}>
        <Alert variant="error">No barbershop is assigned to this account.</Alert>
      </div>
    );
  }

  const b = dash.branch;
  const s = dash.summary;
  const activeServices = dash.services.filter((svc) => svc.is_active);
  const onDutyBarbers = dash.barbers.filter((br) => br.status !== "off_duty");
  const filteredAppts = apptFilter === "today" ? dash.appointments.filter((a) => a.is_today) : dash.appointments;

  const approveItem = async (kind, id, code) => {
    const path =
      kind === "appointment"
        ? `/api/barber/shops/${encodeURIComponent(slug)}/appointments/${id}/approve`
        : `/api/barber/shops/${encodeURIComponent(slug)}/queue/${id}/approve`;
    try {
      await apiRequest(path, { method: "POST" });
      showToast(kind === "appointment" ? `Accepted ${code}.` : `Added ${code} to live queue.`);
      await loadDashboard();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleArrive = async (item) => {
    try {
      await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/queue/${item.id}/arrive`, { method: "POST" });
      showToast(`Marked ${item.customer_name} as arrived.`);
      await loadDashboard();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleComplete = async (item) => {
    try {
      await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/queue/${item.id}/complete`, { method: "POST" });
      showToast(`Completed service for ${item.customer_name}.`);
      await loadDashboard();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleUpdateApptStatus = async (apptId, status, reason = "") => {
    try {
      await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/appointments/${apptId}/status`, {
        method: "PATCH",
        body: { status, reason },
      });
      showToast(status === "No-show" ? "Marked no-show and released slot." : `Appointment marked ${status}.`);
      await loadDashboard();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleTogglePause = async () => {
    if (b.queue_paused) {
      try {
        await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/queue-toggle`, {
          method: "PATCH",
          body: { queue_paused: false, pause_reason: "" },
        });
        showToast("Walk-in queue resumed.");
        await loadDashboard();
      } catch (err) {
        showToast(err.message, true);
      }
    } else {
      setFormState({ reason: "Short break. Reopening shortly." });
      setModal({ type: "pause" });
    }
  };

  const handleToggleOpen = async () => {
    if (b.is_open) {
      setModal({ type: "confirm-close-shop" });
      return;
    }
    try {
      await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/settings`, {
        method: "PATCH",
        body: { is_open: true },
      });
      showToast("Shop is now open.");
      await loadDashboard();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setToken("");
    navigate("/barber/login");
  };

  return (
    <>
      <div className="dash-header-bar">
        <div className="container dash-header-inner">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <h1 style={{ margin: 0, fontSize: "1.3rem", letterSpacing: "-0.015em" }}>{b.name}</h1>
              <StatusBadge status={!b.is_open ? "Closed" : b.queue_paused ? "Paused" : "Open"} />
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--ink-muted)", marginTop: "4px", display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <span>{me.user.full_name} ({me.user.role})</span>
              <span>{b.area}</span>
              <span className="live-indicator">
                <span className={`live-square ${live ? "" : "offline"}`} />
                {live ? "Live" : "Connecting"}
              </span>
            </div>
          </div>

          <div className="dash-header-actions">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setFormState({
                  name: "",
                  phone: "",
                  serviceId: activeServices[0]?.id || "",
                  barberId: "",
                });
                setModal({ type: "walkin" });
              }}
            >
              <Icon name="plus" className="icon-sm" /> Add Walk-in
            </Button>

            <span className="dash-action-divider" aria-hidden="true" />

            <div className="dash-action-group">
              <Button variant="secondary" size="sm" onClick={handleTogglePause}>
                <Icon name={b.queue_paused ? "play" : "pause"} className="icon-sm" />
                {b.queue_paused ? "Resume Queue" : "Pause Queue"}
              </Button>
              <Button variant="secondary" size="sm" onClick={handleToggleOpen}>
                {b.is_open ? "Close Shop" : "Open Shop"}
              </Button>
            </div>

            <span className="dash-action-divider" aria-hidden="true" />

            <div className="dash-action-group">
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const qrUrl = `${window.location.origin}/shops/${b.slug}?mode=queue`;
                  try {
                    const dataUrl = await QRCode.toDataURL(qrUrl, {
                      width: 260,
                      margin: 2,
                      color: { dark: "#1C1917", light: "#FFFFFF" },
                    });
                    setModal({ type: "qr", qrUrl, dataUrl });
                  } catch {
                    showToast("Could not generate QR code.", true);
                  }
                }}
              >
                Shop QR
              </Button>
              <Link to={`/shops/${b.slug}`} className="btn btn-ghost btn-sm">
                Customer View
              </Link>
              <Button variant="ghost" size="sm" onClick={handleLogout}>
                <Icon name="logOut" className="icon-sm" /> Sign Out
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="container" style={{ paddingBottom: "56px" }}>
        {b.queue_paused && (
          <Alert variant="warning" style={{ marginTop: "16px" }}>
            <strong>Walk-in queue is paused:</strong> {b.pause_reason || "New walk-in tickets are paused."} Tap “Resume Queue” when ready.
          </Alert>
        )}

        {dash.pending_approvals?.length > 0 && (
          <section className="dash-requests-bar" aria-label="Incoming requests">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", marginBottom: "8px" }}>
              <strong style={{ fontSize: "0.9rem", color: "var(--warning)" }}>
                {dash.pending_approvals.length} incoming request{dash.pending_approvals.length === 1 ? "" : "s"} needing approval
              </strong>
              {activeTab !== "approvals" && (
                <Button variant="secondary" size="sm" onClick={() => setActiveTab("approvals")}>
                  View All
                </Button>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {dash.pending_approvals.slice(0, 3).map((item) => (
                <div key={`${item.kind}-${item.id}`} className="dash-request-row">
                  <div style={{ fontSize: "0.85rem" }}>
                    <span className="mono" style={{ fontWeight: 700 }}>{item.ticket_code}</span>
                    {" \u00b7 "}
                    <strong>{item.customer_name}</strong>
                    {" \u00b7 "}
                    {item.kind === "appointment" ? `${item.scheduled_date} ${item.scheduled_time}` : "Walk-in"}
                    {" \u00b7 "}
                    <span style={{ color: "var(--ink-secondary)" }}>{item.service_name}</span>
                  </div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <Button
                      variant="olive"
                      size="sm"
                      disabled={!dash.can_approve}
                      onClick={() => approveItem(item.kind, item.id, item.ticket_code)}
                    >
                      Accept
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={!dash.can_approve}
                      onClick={() => {
                        setFormState({ reason: "No barber available at the requested time" });
                        setModal({ type: "decline", kind: item.kind, id: item.id, code: item.ticket_code });
                      }}
                    >
                      Decline
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="dash-stat-strip" aria-label="Shop summary">
          <div className="dash-stat-cell">
            <div className="dash-metric-label">In chair</div>
            <div className="dash-metric-num">{s.in_service_count}</div>
          </div>
          <div className="dash-stat-cell">
            <div className="dash-metric-label">Waiting</div>
            <div className="dash-metric-num">{s.waiting_count}</div>
            <div className="dash-metric-sub">{formatWaitEstimate(s.estimated_wait_minutes, s.estimate_note)}</div>
          </div>
          <div className="dash-stat-cell">
            <div className="dash-metric-label">Today's slots</div>
            <div className="dash-metric-num">{s.confirmed_today_count}</div>
          </div>
          <div className="dash-stat-cell">
            <div className="dash-metric-label">Pending</div>
            <div className="dash-metric-num">{s.pending_approval_count}</div>
          </div>
          <div className="dash-stat-cell">
            <div className="dash-metric-label">Barbers on</div>
            <div className="dash-metric-num">{s.active_barbers_count}</div>
            <div className="dash-metric-sub">{s.available_barbers_count} free</div>
          </div>
        </div>

        <div className="tabs" role="tablist">
          {[
            ["queue", `Queue (${dash.queue.length})`],
            ["approvals", `Requests (${s.pending_approval_count})`],
            ["appointments", `Appointments (${dash.appointments.length})`],
            ["barbers", "Barbers"],
            ["services", "Services"],
            ["settings", "Hours & Rules"],
            ["history", "History"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              className={`tab-btn ${activeTab === key ? "active" : ""}`}
              onClick={() => setActiveTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === "queue" && (
          dash.queue.length === 0 ? (
            <EmptyState
              title="Queue is empty"
              description="Walk-in customers and checked-in appointments appear here."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setFormState({ name: "", phone: "", serviceId: activeServices[0]?.id || "", barberId: "" });
                    setModal({ type: "walkin" });
                  }}
                >
                  Add Walk-in Customer
                </Button>
              }
            />
          ) : (
            <>
              <div className="panel desktop-table-wrap" style={{ padding: 0, overflow: "hidden" }}>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Pos</th><th>Ticket</th><th>Customer</th><th>Service</th><th>Barber</th><th>Wait</th><th>Status</th><th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dash.queue.map((q) => (
                        <tr key={q.id}>
                          <td className="mono">{q.status === "In Service" ? "Chair" : `#${q.position}`}</td>
                          <td className="mono" style={{ fontWeight: 600 }}>{q.ticket_code}</td>
                          <td>
                            <div style={{ fontWeight: 500 }}>{q.customer_name}</div>
                            <div className="mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                              {q.customer_phone_masked} &middot; {q.entry_type === "appointment" ? "Booked" : "Walk-in"}
                            </div>
                          </td>
                          <td>
                            <div>{q.service_name}</div>
                            <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>{q.duration_minutes} min</div>
                          </td>
                          <td>{q.assigned_barber_name || q.preferred_barber_name || "Any"}</td>
                          <td className="mono" style={{ fontSize: "0.82rem" }}>
                            {q.status === "In Service" ? "Serving" : formatWaitEstimate(q.estimated_wait_minutes, "N/A")}
                          </td>
                          <td><StatusBadge status={q.status} /></td>
                          <td>
                            <div className="table-actions">
                              {q.status === "Waiting" && (
                                <Button variant="secondary" size="sm" onClick={() => handleArrive(q)}>
                                  Arrived
                                </Button>
                              )}
                              {(q.status === "Waiting" || q.status === "Arrived") && (
                                <Button
                                  variant="olive"
                                  size="sm"
                                  onClick={() => {
                                    setFormState({ barberId: "" });
                                    setModal({ type: "start", id: q.id });
                                  }}
                                >
                                  Start
                                </Button>
                              )}
                              {q.status === "In Service" && (
                                <Button variant="primary" size="sm" onClick={() => handleComplete(q)}>
                                  Complete
                                </Button>
                              )}
                              {(q.status === "Waiting" || q.status === "Arrived") && (
                                <Button
                                  variant="danger"
                                  size="sm"
                                  onClick={() => {
                                    setFormState({ markAs: "No-show", reason: "Customer not present after grace period" });
                                    setModal({ type: "skip", id: q.id, code: q.ticket_code });
                                  }}
                                >
                                  Skip
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="mobile-ops-list">
                {dash.queue.map((q) => (
                  <QueueItemCard
                    key={q.id}
                    item={q}
                    onArrive={handleArrive}
                    onStart={(item) => {
                      setFormState({ barberId: "" });
                      setModal({ type: "start", id: item.id });
                    }}
                    onComplete={handleComplete}
                    onSkip={(item) => {
                      setFormState({ markAs: "No-show", reason: "Customer not present after grace period" });
                      setModal({ type: "skip", id: item.id, code: item.ticket_code });
                    }}
                  />
                ))}
              </div>
            </>
          )
        )}

        {activeTab === "approvals" && (
          dash.pending_approvals.length === 0 ? (
            <EmptyState
              title="No pending requests"
              description="All customer booking and walk-in requests have been handled."
            />
          ) : (
            <div className="mobile-ops-list" style={{ display: "flex" }}>
              {dash.pending_approvals.map((item) => (
                <div className="ops-card" key={`${item.kind}-${item.id}`}>
                  <div className="ops-card-top">
                    <div>
                      <div className="mono" style={{ fontWeight: 700 }}>{item.ticket_code}</div>
                      <div style={{ fontWeight: 600, fontSize: "1rem" }}>{item.customer_name}</div>
                      <div className="mono" style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
                        {item.customer_phone_masked}
                      </div>
                    </div>
                    <StatusBadge status="Pending Approval" />
                  </div>
                  <div style={{ fontSize: "0.88rem", color: "var(--ink-secondary)" }}>
                    <strong>{item.kind === "appointment" ? "Booked slot:" : "Walk-in queue:"}</strong>{" "}
                    {item.kind === "appointment"
                      ? `${item.scheduled_date} at ${item.scheduled_time} IST`
                      : formatTimestamp(item.requested_at)}
                  </div>
                  <div style={{ fontSize: "0.86rem", color: "var(--ink-secondary)" }}>
                    {item.service_name} ({item.duration_minutes} min)
                    {item.price_inr !== null ? ` · ${formatInr(item.price_inr)}` : ""}
                    {" · "}Barber: {item.preferred_barber_name}
                  </div>
                  {item.notes && (
                    <div style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>
                      Note: {item.notes}
                    </div>
                  )}
                  <div className="ops-card-actions">
                    <Button
                      variant="olive"
                      size="sm"
                      disabled={!dash.can_approve}
                      onClick={() => approveItem(item.kind, item.id, item.ticket_code)}
                    >
                      Accept
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={!dash.can_approve}
                      onClick={() => {
                        setFormState({ reason: "No barber available at the requested time" });
                        setModal({ type: "decline", kind: item.kind, id: item.id, code: item.ticket_code });
                      }}
                    >
                      Decline
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {activeTab === "appointments" && (
          <>
            <div style={{ display: "flex", gap: "8px", marginBottom: "14px", alignItems: "center", flexWrap: "wrap" }}>
              <Button variant={apptFilter === "today" ? "dark" : "secondary"} size="sm" onClick={() => setApptFilter("today")}>
                Today ({dash.today_ist})
              </Button>
              <Button variant={apptFilter === "all" ? "dark" : "secondary"} size="sm" onClick={() => setApptFilter("all")}>
                All ({dash.appointments.length})
              </Button>
            </div>
            {filteredAppts.length === 0 ? (
              <EmptyState
                title="No appointments in this view"
                description="Switch to All to see upcoming days."
              />
            ) : (
              <>
                <div className="panel desktop-table-wrap" style={{ padding: 0, overflow: "hidden" }}>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Date / Time</th><th>Ticket</th><th>Customer</th><th>Service</th><th>Barber</th><th>Status</th><th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAppts.map((a) => (
                          <tr key={a.id}>
                            <td className="mono">
                              <div>{a.scheduled_date}</div>
                              <div style={{ fontWeight: 700 }}>{a.scheduled_time} IST</div>
                            </td>
                            <td className="mono" style={{ fontWeight: 600 }}>{a.ticket_code}</td>
                            <td>
                              <div style={{ fontWeight: 500 }}>{a.customer_name}</div>
                              <div className="mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>{a.customer_phone_masked}</div>
                            </td>
                            <td>
                              <div>{a.service_name}</div>
                              <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                                {a.duration_minutes} min &middot; {formatInr(a.price_inr)}
                              </div>
                            </td>
                            <td>{a.assigned_barber_name || a.preferred_barber_name}</td>
                            <td><StatusBadge status={a.status} /></td>
                            <td>
                              <div className="table-actions">
                                {a.status === "Pending Approval" && (
                                  <>
                                    <Button variant="olive" size="sm" disabled={!dash.can_approve} onClick={() => approveItem("appointment", a.id, a.ticket_code)}>Accept</Button>
                                    <Button
                                      variant="danger"
                                      size="sm"
                                      disabled={!dash.can_approve}
                                      onClick={() => {
                                        setFormState({ reason: "No barber available at the requested time" });
                                        setModal({ type: "decline", kind: "appointment", id: a.id, code: a.ticket_code });
                                      }}
                                    >
                                      Decline
                                    </Button>
                                  </>
                                )}
                                {a.status === "Confirmed" && (
                                  <Button variant="secondary" size="sm" onClick={() => handleUpdateApptStatus(a.id, "Arrived")}>Check In</Button>
                                )}
                                {(a.status === "Confirmed" || a.status === "Arrived") && (
                                  <Button variant="olive" size="sm" onClick={() => handleUpdateApptStatus(a.id, "In Service")}>Start</Button>
                                )}
                                {a.status === "In Service" && (
                                  <Button variant="primary" size="sm" onClick={() => handleUpdateApptStatus(a.id, "Completed")}>Complete</Button>
                                )}
                                {(a.status === "Confirmed" || a.status === "Arrived") && (
                                  <Button variant="danger" size="sm" onClick={() => setModal({ type: "confirm-noshow", appt: a })}>No-show</Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="mobile-ops-list">
                  {filteredAppts.map((a) => (
                    <AppointmentCard
                      key={a.id}
                      appt={a}
                      canApprove={dash.can_approve}
                      onApprove={(appt) => approveItem("appointment", appt.id, appt.ticket_code)}
                      onDecline={(appt) => {
                        setFormState({ reason: "No barber available at the requested time" });
                        setModal({ type: "decline", kind: "appointment", id: appt.id, code: appt.ticket_code });
                      }}
                      onUpdateStatus={handleUpdateApptStatus}
                      onRequestNoShow={(appt) => setModal({ type: "confirm-noshow", appt })}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {activeTab === "barbers" && (
          <div className="panel">
            <div className="panel-header">
              <h2>Barber availability</h2>
              <span className="form-hint">Updates wait estimates right away</span>
            </div>
            <div className="barber-strip" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))" }}>
              {dash.barbers.map((br) => (
                <div className="barber-item" key={br.id}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginBottom: "8px" }}>
                    <div>
                      <div className="barber-item-name">{br.name}</div>
                      <div className="barber-item-spec" style={{ marginBottom: 0 }}>{br.specialty}</div>
                    </div>
                    <StatusBadge status={br.status.replace("_", " ")} />
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "10px" }}>
                    {[
                      ["available", "Available", "olive"],
                      ["busy", "Busy", "dark"],
                      ["off_duty", "Off duty", "danger"],
                    ].map(([st, lbl, activeVar]) => (
                      <Button
                        key={st}
                        variant={br.status === st ? activeVar : "secondary"}
                        size="sm"
                        onClick={async () => {
                          try {
                            await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/barbers/${br.id}`, {
                              method: "PATCH",
                              body: { status: st },
                            });
                            showToast(`${br.name} marked ${lbl.toLowerCase()}.`);
                            await loadDashboard();
                          } catch (err) {
                            showToast(err.message, true);
                          }
                        }}
                      >
                        {lbl}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "services" && (
          <div className="panel">
            <div className="panel-header">
              <h2>Services &amp; prices</h2>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setFormState({ name: "", description: "", duration: 30, price: 200 });
                  setModal({ type: "service", svc: null });
                }}
              >
                <Icon name="plus" className="icon-sm" /> Add Service
              </Button>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Service</th><th>Duration</th><th>Price</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {dash.services.map((svc) => (
                    <tr key={svc.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{svc.name}</div>
                        <div style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>{svc.description}</div>
                      </td>
                      <td className="mono">{svc.duration_minutes} min</td>
                      <td className="mono">{formatInr(svc.price_inr)}</td>
                      <td><StatusBadge status={svc.is_active ? "Open" : "Closed"} /></td>
                      <td>
                        <div className="table-actions">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setFormState({
                                name: svc.name,
                                description: svc.description || "",
                                duration: svc.duration_minutes,
                                price: svc.price_inr,
                              });
                              setModal({ type: "service", svc });
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={async () => {
                              try {
                                await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/services/${svc.id}`, {
                                  method: "PATCH",
                                  body: { is_active: !svc.is_active },
                                });
                                showToast(svc.is_active ? "Service disabled." : "Service enabled.");
                                await loadDashboard();
                              } catch (err) {
                                showToast(err.message, true);
                              }
                            }}
                          >
                            {svc.is_active ? "Disable" : "Enable"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "settings" && (
          <div className="roles-split">
            <section className="panel" style={{ marginBottom: 0 }}>
              <div className="panel-header"><h2>Queue &amp; booking rules</h2></div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/settings`, {
                      method: "PATCH",
                      body: {
                        grace_period_minutes: Number(grace),
                        default_slot_interval_minutes: Number(interval),
                        allow_walkins: allowWalkins,
                      },
                    });
                    showToast("Settings saved.");
                    await loadDashboard();
                  } catch (err) {
                    showToast(err.message, true);
                  }
                }}
              >
                <Input
                  id="setting-grace"
                  label="Hold window / grace period (minutes)"
                  type="number"
                  min={5}
                  max={60}
                  hint="How long a booked slot is held after start time before marking no-show."
                  value={grace}
                  onChange={(e) => setGrace(e.target.value)}
                />
                <Select
                  id="setting-interval"
                  label="Slot interval (minutes)"
                  value={interval}
                  onChange={(e) => setIntervalVal(Number(e.target.value))}
                >
                  {[15, 20, 30, 45, 60].map((m) => (
                    <option key={m} value={m}>Every {m} minutes</option>
                  ))}
                </Select>
                <div className="form-group">
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "0.9rem" }}>
                    <input type="checkbox" checked={allowWalkins} onChange={(e) => setAllowWalkins(e.target.checked)} />
                    Allow customers to join walk-in queue online
                  </label>
                </div>
                <Button type="submit" variant="primary">Save Rules</Button>
              </form>
              <div style={{ marginTop: "20px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setFormState({ currentPassword: "", newPassword: "" });
                    setModal({ type: "change-password" });
                  }}
                >
                  Change Account Password
                </Button>
              </div>
            </section>

            <section className="panel" style={{ marginBottom: 0 }}>
              <div className="panel-header"><h2>Opening hours</h2></div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/hours`, {
                      method: "PUT",
                      body: {
                        hours: hoursForm.map((h) => ({
                          day_of_week: h.day_of_week,
                          open_time: h.open_time,
                          close_time: h.close_time,
                          is_closed: h.is_closed,
                        })),
                      },
                    });
                    showToast("Opening hours updated.");
                    await loadDashboard();
                  } catch (err) {
                    showToast(err.message, true);
                  }
                }}
              >
                {hoursForm.map((h, idx) => (
                  <div key={h.day_of_week} style={{ display: "grid", gridTemplateColumns: "90px 1fr 1fr auto", gap: "8px", alignItems: "center", marginBottom: "10px", fontSize: "0.86rem" }}>
                    <strong>{h.day_name}</strong>
                    <input
                      type="time"
                      className="input"
                      style={{ minHeight: "36px", padding: "4px 8px" }}
                      disabled={h.is_closed}
                      value={h.open_time}
                      onChange={(e) => setHoursForm((prev) => prev.map((row, i) => (i === idx ? { ...row, open_time: e.target.value } : row)))}
                    />
                    <input
                      type="time"
                      className="input"
                      style={{ minHeight: "36px", padding: "4px 8px" }}
                      disabled={h.is_closed}
                      value={h.close_time}
                      onChange={(e) => setHoursForm((prev) => prev.map((row, i) => (i === idx ? { ...row, close_time: e.target.value } : row)))}
                    />
                    <label style={{ display: "flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}>
                      <input
                        type="checkbox"
                        checked={h.is_closed}
                        onChange={(e) => setHoursForm((prev) => prev.map((row, i) => (i === idx ? { ...row, is_closed: e.target.checked } : row)))}
                      />
                      Closed
                    </label>
                  </div>
                ))}
                <Button type="submit" variant="primary" style={{ marginTop: "8px" }}>Save Hours</Button>
              </form>
            </section>
          </div>
        )}

        {activeTab === "history" && (
          <>
            {dash.analytics && (
              <div className="dash-stat-strip" aria-label="Today's summary">
                <div className="dash-stat-cell">
                  <div className="dash-metric-label">Served today</div>
                  <div className="dash-metric-num">{dash.analytics.served_today}</div>
                </div>
                <div className="dash-stat-cell">
                  <div className="dash-metric-label">Avg wait</div>
                  <div className="dash-metric-num">
                    {dash.analytics.avg_wait_minutes !== null ? `${dash.analytics.avg_wait_minutes} min` : "—"}
                  </div>
                </div>
                <div className="dash-stat-cell">
                  <div className="dash-metric-label">Avg service</div>
                  <div className="dash-metric-num">
                    {dash.analytics.avg_service_minutes !== null ? `${dash.analytics.avg_service_minutes} min` : "—"}
                  </div>
                </div>
                <div className="dash-stat-cell">
                  <div className="dash-metric-label">Cancelled</div>
                  <div className="dash-metric-num">{dash.analytics.cancelled_today}</div>
                </div>
                <div className="dash-stat-cell">
                  <div className="dash-metric-label">No-shows</div>
                  <div className="dash-metric-num">{dash.analytics.no_shows_today}</div>
                </div>
              </div>
            )}
            <div className="panel">
              <div className="panel-header">
                <h2>Activity log</h2>
                <span className="form-hint">Recent bookings, check-ins, and cancellations</span>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Time</th><th>Ticket</th><th>Event</th><th>Change</th><th>By</th><th>Details</th></tr>
                  </thead>
                  <tbody>
                    {dash.history.map((h, i) => (
                      <tr key={i}>
                        <td className="mono" style={{ fontSize: "0.78rem", whiteSpace: "nowrap" }}>{formatTimestamp(h.created_at)}</td>
                        <td className="mono" style={{ fontWeight: 600 }}>{h.ticket_code}</td>
                        <td>{h.event_type}</td>
                        <td style={{ fontSize: "0.8rem" }}>{h.previous_status ? `${h.previous_status} -> ` : ""}{h.new_status}</td>
                        <td style={{ fontSize: "0.8rem" }}>{h.actor_name}</td>
                        <td style={{ fontSize: "0.8rem", color: "var(--ink-secondary)" }}>{h.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      {modal?.type === "walkin" && (
        <Dialog title="Add Walk-in Customer" onClose={() => setModal(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const res = await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/walk-in`, {
                  method: "POST",
                  body: {
                    customer_name: formState.name,
                    customer_phone: formState.phone,
                    service_id: Number(formState.serviceId),
                    preferred_barber_id: formState.barberId ? Number(formState.barberId) : null,
                  },
                });
                setModal(null);
                showToast(`Walk-in added: ${res.ticket_code}`);
                await loadDashboard();
              } catch (err) {
                showToast(err.message, true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Input
              id="wi-name"
              label="Customer name"
              required
              placeholder="e.g. Nikhil Rao"
              value={formState.name || ""}
              onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
            />
            <Input
              id="wi-phone"
              label="Phone number"
              type="tel"
              inputMode="tel"
              required
              placeholder="+91 98250 12345"
              value={formState.phone || ""}
              onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))}
            />
            <Select
              id="wi-service"
              label="Service"
              value={formState.serviceId || ""}
              onChange={(e) => setFormState((s) => ({ ...s, serviceId: e.target.value }))}
            >
              {activeServices.map((svc) => (
                <option key={svc.id} value={svc.id}>{svc.name} ({svc.duration_minutes} min, {formatInr(svc.price_inr)})</option>
              ))}
            </Select>
            <Select
              id="wi-barber"
              label="Preferred barber"
              value={formState.barberId || ""}
              onChange={(e) => setFormState((s) => ({ ...s, barberId: e.target.value }))}
            >
              <option value="">Any available barber</option>
              {dash.barbers.map((br) => (
                <option key={br.id} value={br.id}>{br.name} ({br.status.replace("_", " ")})</option>
              ))}
            </Select>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? "Adding..." : "Add to Queue"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {modal?.type === "pause" && (
        <Dialog title="Pause Walk-in Queue" onClose={() => setModal(null)}>
          <p style={{ marginTop: 0, fontSize: "0.88rem", color: "var(--ink-secondary)" }}>
            Customers will see this note and new walk-in requests will be paused.
          </p>
          <Input
            id="pause-reason"
            label="Note for customers"
            maxLength={200}
            value={formState.reason || ""}
            onChange={(e) => setFormState((s) => ({ ...s, reason: e.target.value }))}
          />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button
              variant="dark"
              onClick={async () => {
                try {
                  await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/queue-toggle`, {
                    method: "PATCH",
                    body: { queue_paused: true, pause_reason: formState.reason || "" },
                  });
                  setModal(null);
                  showToast("Queue paused.");
                  await loadDashboard();
                } catch (err) {
                  showToast(err.message, true);
                }
              }}
            >
              Pause Queue
            </Button>
          </div>
        </Dialog>
      )}

      {modal?.type === "decline" && (
        <Dialog title={`Decline ${modal.code}`} onClose={() => setModal(null)}>
          <Input
            id="decline-reason"
            label="Reason (shown to customer)"
            maxLength={240}
            value={formState.reason || ""}
            onChange={(e) => setFormState((s) => ({ ...s, reason: e.target.value }))}
          />
          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={async () => {
                const path =
                  modal.kind === "appointment"
                    ? `/api/barber/shops/${encodeURIComponent(slug)}/appointments/${modal.id}/decline`
                    : `/api/barber/shops/${encodeURIComponent(slug)}/queue/${modal.id}/decline`;
                try {
                  await apiRequest(path, { method: "POST", body: { reason: formState.reason || "Request declined by shop" } });
                  setModal(null);
                  showToast(`Declined ${modal.code}.`);
                  await loadDashboard();
                } catch (err) {
                  showToast(err.message, true);
                }
              }}
            >
              Decline Request
            </Button>
          </div>
        </Dialog>
      )}

      {modal?.type === "start" && (
        <Dialog title="Start Service" onClose={() => setModal(null)}>
          <Select
            id="start-barber"
            label="Assign barber"
            value={formState.barberId || ""}
            onChange={(e) => setFormState((s) => ({ ...s, barberId: e.target.value }))}
          >
            <option value="">Auto-assign available barber</option>
            {onDutyBarbers.map((br) => (
              <option key={br.id} value={br.id}>{br.name} ({br.status})</option>
            ))}
          </Select>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button
              variant="olive"
              onClick={async () => {
                try {
                  await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/queue/${modal.id}/start`, {
                    method: "POST",
                    body: { barber_id: formState.barberId ? Number(formState.barberId) : null },
                  });
                  setModal(null);
                  showToast("Service started.");
                  await loadDashboard();
                } catch (err) {
                  showToast(err.message, true);
                }
              }}
            >
              Start Now
            </Button>
          </div>
        </Dialog>
      )}

      {modal?.type === "skip" && (
        <Dialog title={`Skip ${modal.code}`} onClose={() => setModal(null)}>
          <Select
            id="skip-mark"
            label="Mark as"
            value={formState.markAs || "No-show"}
            onChange={(e) => setFormState((s) => ({ ...s, markAs: e.target.value }))}
          >
            <option value="No-show">No-show (absent when called)</option>
            <option value="Cancelled">Cancelled</option>
          </Select>
          <Input
            id="skip-note"
            label="Note"
            value={formState.reason || ""}
            onChange={(e) => setFormState((s) => ({ ...s, reason: e.target.value }))}
          />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={async () => {
                try {
                  await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/queue/${modal.id}/skip`, {
                    method: "POST",
                    body: { mark_as: formState.markAs || "No-show", reason: formState.reason || "" },
                  });
                  setModal(null);
                  showToast("Queue entry updated.");
                  await loadDashboard();
                } catch (err) {
                  showToast(err.message, true);
                }
              }}
            >
              Confirm
            </Button>
          </div>
        </Dialog>
      )}

      {modal?.type === "service" && (
        <Dialog title={modal.svc ? `Edit ${modal.svc.name}` : "Add Service"} onClose={() => setModal(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const body = {
                name: formState.name,
                description: formState.description,
                duration_minutes: Number(formState.duration),
                price_inr: Number(formState.price),
              };
              try {
                if (modal.svc) {
                  await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/services/${modal.svc.id}`, {
                    method: "PATCH",
                    body,
                  });
                } else {
                  await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/services`, {
                    method: "POST",
                    body,
                  });
                }
                setModal(null);
                showToast(modal.svc ? "Service updated." : "Service added.");
                await loadDashboard();
              } catch (err) {
                showToast(err.message, true);
              }
            }}
          >
            <Input
              id="svc-name"
              label="Service name"
              required
              value={formState.name || ""}
              onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
            />
            <Input
              id="svc-desc"
              label="Description"
              value={formState.description || ""}
              onChange={(e) => setFormState((s) => ({ ...s, description: e.target.value }))}
            />
            <div className="form-row-2">
              <Input
                id="svc-dur"
                label="Duration (min)"
                type="number"
                min={5}
                max={240}
                required
                value={formState.duration ?? 30}
                onChange={(e) => setFormState((s) => ({ ...s, duration: e.target.value }))}
              />
              <Input
                id="svc-price"
                label="Price (₹)"
                type="number"
                min={0}
                max={50000}
                required
                value={formState.price ?? 200}
                onChange={(e) => setFormState((s) => ({ ...s, price: e.target.value }))}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
              <Button type="submit" variant="primary">{modal.svc ? "Save Changes" : "Add Service"}</Button>
            </div>
          </form>
        </Dialog>
      )}

      {modal?.type === "confirm-noshow" && (
        <ConfirmDialog
          title={`Mark ${modal.appt.ticket_code} as No-show?`}
          message={`This marks ${modal.appt.customer_name} absent and immediately releases the ${modal.appt.scheduled_time} IST slot for other customers.`}
          confirmLabel="Mark No-show"
          onClose={() => setModal(null)}
          onConfirm={async () => {
            const apptId = modal.appt.id;
            setModal(null);
            await handleUpdateApptStatus(apptId, "No-show", "Marked absent after grace period; slot released.");
          }}
        />
      )}

      {modal?.type === "qr" && (
        <Dialog title={`${b.name} — Queue QR Code`} onClose={() => setModal(null)}>
          <p style={{ marginTop: 0, fontSize: "0.9rem", color: "var(--ink-secondary)" }}>
            Print or display this QR code at your shop counter. Customers can scan it to open your shop and join the queue directly.
          </p>
          <div style={{ textAlign: "center", padding: "12px 0" }}>
            <img
              src={modal.dataUrl}
              alt={`QR code for ${b.name}`}
              style={{ width: "220px", height: "220px", border: "1px solid var(--border)", borderRadius: "var(--radius-md)" }}
            />
          </div>
          <p className="mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)", wordBreak: "break-all", textAlign: "center" }}>
            {modal.qrUrl}
          </p>
          <div style={{ display: "flex", gap: "10px", justifyContent: "center", marginTop: "16px", flexWrap: "wrap" }}>
            <Button
              variant="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(modal.qrUrl);
                  showToast("Shop link copied.");
                } catch {
                  showToast("Could not copy link.", true);
                }
              }}
            >
              Copy Link
            </Button>
            <a
              href={modal.dataUrl}
              download={`${b.slug}-kramo-qr.png`}
              className="btn btn-primary"
            >
              Download PNG
            </a>
          </div>
        </Dialog>
      )}

      {modal?.type === "change-password" && (
        <Dialog title="Change Account Password" onClose={() => setModal(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiRequest("/api/auth/change-password", {
                  method: "POST",
                  body: {
                    current_password: formState.currentPassword,
                    new_password: formState.newPassword,
                  },
                });
                setModal(null);
                showToast("Password updated.");
              } catch (err) {
                showToast(err.message, true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Input
              id="cp-current"
              label="Current password"
              type="password"
              required
              value={formState.currentPassword || ""}
              onChange={(e) => setFormState((s) => ({ ...s, currentPassword: e.target.value }))}
            />
            <Input
              id="cp-new"
              label="New password (min 8 characters)"
              type="password"
              minLength={8}
              required
              value={formState.newPassword || ""}
              onChange={(e) => setFormState((s) => ({ ...s, newPassword: e.target.value }))}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? "Saving..." : "Update Password"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {modal?.type === "confirm-close-shop" && (
        <ConfirmDialog
          title="Close shop for today?"
          message="Customers will see your shop as Closed and won't be able to join the walk-in queue until you reopen."
          confirmLabel="Close Shop"
          onClose={() => setModal(null)}
          onConfirm={async () => {
            setModal(null);
            try {
              await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/settings`, {
                method: "PATCH",
                body: { is_open: false },
              });
              showToast("Shop marked closed.");
              await loadDashboard();
            } catch (err) {
              showToast(err.message, true);
            }
          }}
        />
      )}
    </>
  );
}
