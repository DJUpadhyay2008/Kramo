import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest, setToken, subscribeEvents } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { Modal } from "../components/Modal.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { useToast } from "../components/Toast.jsx";
import { formatInr, formatTimestamp, formatWaitEstimate } from "../utils.js";

export default function BarberDashboardPage() {
  const navigate = useNavigate();
  const showToast = useToast();

  const [me, setMe] = useState(null);
  const [slug, setSlug] = useState("");
  const [dash, setDash] = useState(null);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("approvals");
  const [initializedTab, setInitializedTab] = useState(false);
  const [apptFilter, setApptFilter] = useState("all");
  const [live, setLive] = useState(false);

  // Modal state
  const [modal, setModal] = useState(null); // { type, ... }
  const [formState, setFormState] = useState({});

  // Settings local form state
  const [grace, setGrace] = useState(15);
  const [interval, setIntervalVal] = useState(30);
  const [allowWalkins, setAllowWalkins] = useState(true);
  const [hoursForm, setHoursForm] = useState([]);

  useEffect(() => {
    document.title = "Barber Dashboard | Kramo";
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
      if (!initializedTab) {
        setInitializedTab(true);
        if ((data.summary?.pending_approval_count || 0) === 0) {
          setActiveTab("queue");
        }
      }
    } catch (err) {
      if (err.status === 401) {
        setToken("");
        navigate("/barber/login", { replace: true });
        return;
      }
      setError(err.message);
    }
  }, [slug, initializedTab, navigate]);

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
          showToast(`New ${label} request ${code}. Accept or decline in the Approvals panel.`);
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
        <div className="alert alert-error">
          <Icon name="alertCircle" className="icon-sm" />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  if (!me || !dash) {
    return <div className="container loading-state">Loading shop dashboard...</div>;
  }

  if (!me.branches || me.branches.length === 0) {
    return (
      <div className="container" style={{ padding: "48px 24px" }}>
        <div className="alert alert-error">No barber shop is assigned to this account.</div>
      </div>
    );
  }

  const b = dash.branch;
  const s = dash.summary;

  const approveItem = async (kind, id, code) => {
    const path =
      kind === "appointment"
        ? `/api/barber/shops/${encodeURIComponent(slug)}/appointments/${id}/approve`
        : `/api/barber/shops/${encodeURIComponent(slug)}/queue/${id}/approve`;
    try {
      await apiRequest(path, { method: "POST" });
      showToast(kind === "appointment" ? `Accepted appointment ${code}.` : `Accepted queue request ${code}.`);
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

  const handleTogglePause = async () => {
    if (b.queue_paused) {
      try {
        await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/queue-toggle`, {
          method: "PATCH",
          body: { queue_paused: false, pause_reason: "" },
        });
        showToast("Queue resumed.");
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
    try {
      await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/settings`, {
        method: "PATCH",
        body: { is_open: !b.is_open },
      });
      showToast(b.is_open ? "Shop marked closed." : "Shop marked open.");
      await loadDashboard();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const filteredAppts = apptFilter === "today" ? dash.appointments.filter((a) => a.is_today) : dash.appointments;
  const activeServices = dash.services.filter((svc) => svc.is_active);
  const onDutyBarbers = dash.barbers.filter((br) => br.status !== "off_duty");

  return (
    <>
      <div className="dash-header-bar">
        <div className="container dash-header-inner">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <h1 style={{ margin: 0, fontSize: "1.35rem", letterSpacing: "-0.015em" }}>{b.name}</h1>
              <StatusBadge status={!b.is_open ? "Closed" : b.queue_paused ? "Paused" : "Open"} />
              {b.is_demo && <span className="badge">Demo shop</span>}
              <span className="badge">
                {dash.data_source === "live_supabase_postgres"
                  ? "Supabase DB"
                  : dash.data_source === "live_postgres"
                    ? "PostgreSQL"
                    : "Local SQLite"}
              </span>
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--ink-muted)", marginTop: "4px", display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
              <span>Signed in as {me.user.full_name} ({me.user.role})</span>
              <span>{b.area}, Vadodara</span>
              <span className="live-indicator">
                <span className={`live-square ${live ? "" : "offline"}`} />
                {live ? "Live updates" : "Manual refresh"}
              </span>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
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
              <Icon name="plus" className="icon-sm" /> Add walk-in
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleTogglePause}>
              <Icon name={b.queue_paused ? "play" : "pause"} className="icon-sm" />
              {b.queue_paused ? "Resume queue" : "Pause queue"}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleToggleOpen}>
              {b.is_open ? "Close shop" : "Open shop"}
            </button>
            <Link to={`/shops/${b.slug}`} className="btn btn-secondary btn-sm">Customer view</Link>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
              <Icon name="logOut" className="icon-sm" /> Sign out
            </button>
          </div>
        </div>
      </div>

      <div className="container" style={{ paddingBottom: "56px" }}>
        {b.queue_paused && (
          <div className="alert alert-warning" style={{ marginTop: "18px" }}>
            <Icon name="pause" className="icon-sm" />
            <span>
              <strong>Queue is paused:</strong> {b.pause_reason || "New walk-in tickets are temporarily blocked."} Click "Resume queue" when ready.
            </span>
          </div>
        )}

        {dash.pending_approvals?.length > 0 && (
          <section
            className="panel"
            style={{ marginTop: "18px", marginBottom: 0, borderColor: "var(--brass-border)", background: "var(--brass-soft)" }}
            aria-label="Pending admin approval requests"
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", marginBottom: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Icon name="clock" className="icon-sm" />
                <strong style={{ fontSize: "0.95rem", color: "#5a3918" }}>
                  {dash.pending_approvals.length} pending request{dash.pending_approvals.length === 1 ? "" : "s"} waiting for your decision
                </strong>
              </div>
              {activeTab !== "approvals" && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveTab("approvals")}>
                  Open Approvals tab
                </button>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {dash.pending_approvals.slice(0, 5).map((item) => (
                <div
                  key={`${item.kind}-${item.id}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    flexWrap: "wrap",
                    background: "var(--surface)",
                    border: "1px solid var(--brass-border)",
                    borderRadius: "3px",
                    padding: "10px 12px",
                  }}
                >
                  <div style={{ fontSize: "0.86rem" }}>
                    <span className="mono" style={{ fontWeight: 700 }}>{item.ticket_code}</span>
                    {" \u00b7 "}
                    <strong>{item.customer_name}</strong>
                    {" \u00b7 "}
                    {item.kind === "appointment" ? `Appointment (${item.scheduled_date} at ${item.scheduled_time} IST)` : "Walk-in queue"}
                    {" \u00b7 "}
                    <span style={{ color: "var(--ink-secondary)" }}>{item.service_name} ({item.duration_minutes} min)</span>
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!dash.can_approve}
                      onClick={() => approveItem(item.kind, item.id, item.ticket_code)}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={!dash.can_approve}
                      onClick={() => {
                        setFormState({ reason: "No barber available at the requested time" });
                        setModal({ type: "decline", kind: item.kind, id: item.id, code: item.ticket_code });
                      }}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="dash-metric-rail">
          <div className="dash-metric">
            <div className="dash-metric-label">Pending approval</div>
            <div className="dash-metric-num">{s.pending_approval_count}</div>
            <div className="dash-metric-sub">Awaiting admin review</div>
          </div>
          <div className="dash-metric">
            <div className="dash-metric-label">Waiting in queue</div>
            <div className="dash-metric-num">{s.waiting_count}</div>
            <div className="dash-metric-sub">{formatWaitEstimate(s.estimated_wait_minutes, s.estimate_note)}</div>
          </div>
          <div className="dash-metric">
            <div className="dash-metric-label">In service</div>
            <div className="dash-metric-num">{s.in_service_count}</div>
            <div className="dash-metric-sub">Active chairs right now</div>
          </div>
          <div className="dash-metric">
            <div className="dash-metric-label">Appointments today</div>
            <div className="dash-metric-num">{s.confirmed_today_count}</div>
            <div className="dash-metric-sub">Confirmed or arrived ({dash.today_ist})</div>
          </div>
          <div className="dash-metric">
            <div className="dash-metric-label">Barbers on duty</div>
            <div className="dash-metric-num">{s.active_barbers_count}</div>
            <div className="dash-metric-sub">{s.available_barbers_count} available now</div>
          </div>
        </div>

        <div className="tabs" role="tablist">
          {[
            ["approvals", `Approvals (${s.pending_approval_count})`],
            ["queue", `Live queue (${dash.queue.length})`],
            ["appointments", `Appointments (${dash.appointments.length})`],
            ["barbers", "Barbers"],
            ["services", "Services"],
            ["settings", "Hours & policy"],
            ["history", "History & logs"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`tab-btn ${activeTab === key ? "active" : ""}`}
              onClick={() => setActiveTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === "approvals" && (
          dash.pending_approvals.length === 0 ? (
            <div className="empty-state">
              <h3>No pending requests</h3>
              <p>All customer appointment requests and walk-in queue requests have been reviewed.</p>
            </div>
          ) : (
            <div className="panel" style={{ padding: 0, overflow: "hidden" }}>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Ticket</th><th>Type</th><th>Customer</th><th>Service</th><th>Requested slot / time</th><th>Barber</th><th>Notes</th><th>Decision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dash.pending_approvals.map((item) => (
                      <tr key={`${item.kind}-${item.id}`}>
                        <td className="mono" style={{ fontWeight: 600 }}>{item.ticket_code}</td>
                        <td>{item.kind === "appointment" ? "Appointment" : "Walk-in queue"}</td>
                        <td>
                          <div style={{ fontWeight: 500 }}>{item.customer_name}</div>
                          <div className="mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>{item.customer_phone_masked}</div>
                        </td>
                        <td>
                          <div>{item.service_name}</div>
                          <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                            {item.duration_minutes} min{item.price_inr !== null ? ` \u00b7 ${formatInr(item.price_inr)}` : ""}
                          </div>
                        </td>
                        <td className="mono" style={{ fontSize: "0.8rem" }}>
                          {item.kind === "appointment" ? (
                            <><div>{item.scheduled_date}</div><div style={{ fontWeight: 700 }}>{item.scheduled_time} IST</div></>
                          ) : (
                            <><div>{formatTimestamp(item.requested_at)}</div><div style={{ color: "var(--ink-muted)" }}>Live queue</div></>
                          )}
                        </td>
                        <td>{item.preferred_barber_name}</td>
                        <td style={{ fontSize: "0.8rem", color: "var(--ink-secondary)", maxWidth: "180px" }}>{item.notes || "-"}</td>
                        <td>
                          <div className="table-actions">
                            <button type="button" className="btn btn-primary btn-sm" disabled={!dash.can_approve} onClick={() => approveItem(item.kind, item.id, item.ticket_code)}>Accept</button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={!dash.can_approve}
                              onClick={() => {
                                setFormState({ reason: "No barber available at the requested time" });
                                setModal({ type: "decline", kind: item.kind, id: item.id, code: item.ticket_code });
                              }}
                            >
                              Decline
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}

        {activeTab === "queue" && (
          dash.queue.length === 0 ? (
            <div className="empty-state">
              <h3>Live queue is clear</h3>
              <p>Walk-in customers and checked-in appointments will appear here in real time.</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setFormState({ name: "", phone: "", serviceId: activeServices[0]?.id || "", barberId: "" });
                  setModal({ type: "walkin" });
                }}
              >
                Add walk-in customer
              </button>
            </div>
          ) : (
            <div className="panel" style={{ padding: 0, overflow: "hidden" }}>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Pos</th><th>Ticket</th><th>Customer</th><th>Service</th><th>Barber</th><th>Est. wait</th><th>Status</th><th>Actions</th>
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
                            {q.customer_phone_masked} &middot; {q.entry_type === "appointment" ? "Appt" : "Walk-in"}
                          </div>
                        </td>
                        <td>
                          <div>{q.service_name}</div>
                          <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>{q.duration_minutes} min</div>
                        </td>
                        <td>{q.assigned_barber_name || q.preferred_barber_name || "Any"}</td>
                        <td className="mono" style={{ fontSize: "0.8rem" }}>
                          {q.status === "In Service" ? "Serving" : formatWaitEstimate(q.estimated_wait_minutes, "N/A")}
                        </td>
                        <td><StatusBadge status={q.status} /></td>
                        <td>
                          <div className="table-actions">
                            {q.status === "Waiting" && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={async () => {
                                  try {
                                    await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/queue/${q.id}/arrive`, { method: "POST" });
                                    showToast("Marked customer arrived.");
                                    await loadDashboard();
                                  } catch (err) {
                                    showToast(err.message, true);
                                  }
                                }}
                              >
                                Arrived
                              </button>
                            )}
                            {(q.status === "Waiting" || q.status === "Arrived") && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  setFormState({ barberId: "" });
                                  setModal({ type: "start", id: q.id });
                                }}
                              >
                                Start
                              </button>
                            )}
                            {q.status === "In Service" && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={async () => {
                                  try {
                                    await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/queue/${q.id}/complete`, { method: "POST" });
                                    showToast("Service completed.");
                                    await loadDashboard();
                                  } catch (err) {
                                    showToast(err.message, true);
                                  }
                                }}
                              >
                                Complete
                              </button>
                            )}
                            {(q.status === "Waiting" || q.status === "Arrived") && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => {
                                  setFormState({ markAs: "No-show", reason: "Customer not present after grace period" });
                                  setModal({ type: "skip", id: q.id, code: q.ticket_code });
                                }}
                              >
                                Skip
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}

        {activeTab === "appointments" && (
          <>
            <div style={{ display: "flex", gap: "8px", marginBottom: "14px", alignItems: "center" }}>
              <button type="button" className={`btn btn-sm ${apptFilter === "all" ? "btn-dark" : "btn-secondary"}`} onClick={() => setApptFilter("all")}>
                All appointments ({dash.appointments.length})
              </button>
              <button type="button" className={`btn btn-sm ${apptFilter === "today" ? "btn-dark" : "btn-secondary"}`} onClick={() => setApptFilter("today")}>
                Today ({dash.today_ist})
              </button>
            </div>
            {filteredAppts.length === 0 ? (
              <div className="empty-state">
                <h3>No appointments in this view</h3>
                <p>Switch to "All appointments" to inspect upcoming days.</p>
              </div>
            ) : (
              <div className="panel" style={{ padding: 0, overflow: "hidden" }}>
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
                                  <button type="button" className="btn btn-primary btn-sm" disabled={!dash.can_approve} onClick={() => approveItem("appointment", a.id, a.ticket_code)}>Accept</button>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    disabled={!dash.can_approve}
                                    onClick={() => {
                                      setFormState({ reason: "No barber available at the requested time" });
                                      setModal({ type: "decline", kind: "appointment", id: a.id, code: a.ticket_code });
                                    }}
                                  >
                                    Decline
                                  </button>
                                </>
                              )}
                              {["Confirmed", "Arrived", "In Service"].map((target) => {
                                const show =
                                  (target === "Arrived" && a.status === "Confirmed") ||
                                  (target === "In Service" && (a.status === "Confirmed" || a.status === "Arrived")) ||
                                  (target === "Completed" && a.status === "In Service");
                                if (!show) return null;
                                return null;
                              })}
                              {a.status === "Confirmed" && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={async () => {
                                    try {
                                      await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/appointments/${a.id}/status`, {
                                        method: "PATCH",
                                        body: { status: "Arrived", reason: "" },
                                      });
                                      showToast("Appointment updated to Arrived.");
                                      await loadDashboard();
                                    } catch (err) {
                                      showToast(err.message, true);
                                    }
                                  }}
                                >
                                  Check in
                                </button>
                              )}
                              {(a.status === "Confirmed" || a.status === "Arrived") && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={async () => {
                                    try {
                                      await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/appointments/${a.id}/status`, {
                                        method: "PATCH",
                                        body: { status: "In Service", reason: "" },
                                      });
                                      showToast("Appointment updated to In Service.");
                                      await loadDashboard();
                                    } catch (err) {
                                      showToast(err.message, true);
                                    }
                                  }}
                                >
                                  Start
                                </button>
                              )}
                              {a.status === "In Service" && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={async () => {
                                    try {
                                      await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/appointments/${a.id}/status`, {
                                        method: "PATCH",
                                        body: { status: "Completed", reason: "" },
                                      });
                                      showToast("Appointment completed.");
                                      await loadDashboard();
                                    } catch (err) {
                                      showToast(err.message, true);
                                    }
                                  }}
                                >
                                  Complete
                                </button>
                              )}
                              {(a.status === "Confirmed" || a.status === "Arrived") && (
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={async () => {
                                    try {
                                      await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/appointments/${a.id}/status`, {
                                        method: "PATCH",
                                        body: { status: "No-show", reason: "Marked absent after grace period; slot released." },
                                      });
                                      showToast("Marked no-show and slot released.");
                                      await loadDashboard();
                                    } catch (err) {
                                      showToast(err.message, true);
                                    }
                                  }}
                                >
                                  No-show
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === "barbers" && (
          <div className="panel">
            <div className="panel-header">
              <h2>Barber chair availability</h2>
              <span className="form-hint">Wait estimates recalculate immediately when statuses change</span>
            </div>
            <div className="barber-strip" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))" }}>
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
                      ["available", "Available", "btn-primary"],
                      ["busy", "Busy", "btn-dark"],
                      ["off_duty", "Off duty", "btn-danger"],
                    ].map(([st, lbl, activeCls]) => (
                      <button
                        key={st}
                        type="button"
                        className={`btn btn-sm ${br.status === st ? activeCls : "btn-secondary"}`}
                        onClick={async () => {
                          try {
                            await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/barbers/${br.id}`, {
                              method: "PATCH",
                              body: { status: st },
                            });
                            showToast("Barber status updated.");
                            await loadDashboard();
                          } catch (err) {
                            showToast(err.message, true);
                          }
                        }}
                      >
                        {lbl}
                      </button>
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
              <h2>Services and durations</h2>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setFormState({ name: "", description: "", duration: 30, price: 200 });
                  setModal({ type: "service", svc: null });
                }}
              >
                <Icon name="plus" className="icon-sm" /> Add service
              </button>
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
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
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
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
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
                          </button>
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
              <div className="panel-header"><h2>Queue and no-show policy</h2></div>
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
                    showToast("Policy settings saved.");
                    await loadDashboard();
                  } catch (err) {
                    showToast(err.message, true);
                  }
                }}
              >
                <div className="form-group">
                  <label className="form-label" htmlFor="setting-grace">Appointment grace period (minutes)</label>
                  <input type="number" id="setting-grace" className="input" min={5} max={60} value={grace} onChange={(e) => setGrace(e.target.value)} />
                  <span className="form-hint">Time held after scheduled start before barber may mark absent and release slot.</span>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="setting-interval">Slot interval (minutes)</label>
                  <select id="setting-interval" className="select" value={interval} onChange={(e) => setIntervalVal(Number(e.target.value))}>
                    {[15, 20, 30, 45, 60].map((m) => (
                      <option key={m} value={m}>Every {m} minutes</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "0.9rem" }}>
                    <input type="checkbox" checked={allowWalkins} onChange={(e) => setAllowWalkins(e.target.checked)} />
                    Allow customers to join walk-in queue online
                  </label>
                </div>
                <button type="submit" className="btn btn-primary">Save policy settings</button>
              </form>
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
                  <div key={h.day_of_week} style={{ display: "grid", gridTemplateColumns: "100px 1fr 1fr auto", gap: "8px", alignItems: "center", marginBottom: "10px", fontSize: "0.86rem" }}>
                    <strong>{h.day_name}</strong>
                    <input
                      type="time"
                      className="input"
                      style={{ padding: "6px 8px" }}
                      disabled={h.is_closed}
                      value={h.open_time}
                      onChange={(e) => setHoursForm((prev) => prev.map((row, i) => (i === idx ? { ...row, open_time: e.target.value } : row)))}
                    />
                    <input
                      type="time"
                      className="input"
                      style={{ padding: "6px 8px" }}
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
                <button type="submit" className="btn btn-primary" style={{ marginTop: "8px" }}>Save opening hours</button>
              </form>
            </section>
          </div>
        )}

        {activeTab === "history" && (
          <>
            <div className="panel">
              <div className="panel-header">
                <h2>Booking history and audit log</h2>
                <span className="form-hint">Tracks bookings, check-ins, skips, and released slots</span>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Time</th><th>Ticket</th><th>Event</th><th>Transition</th><th>Actor</th><th>Details</th></tr>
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

            <div className="panel">
              <div className="panel-header">
                <h2>Reminder notification log (simulated)</h2>
                <span className="badge">Demo log only</span>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Time</th><th>Ticket</th><th>Recipient</th><th>Message</th></tr>
                  </thead>
                  <tbody>
                    {dash.notifications.length === 0 ? (
                      <tr><td colSpan={4} style={{ color: "var(--ink-muted)" }}>No notification logs yet.</td></tr>
                    ) : (
                      dash.notifications.map((n, i) => (
                        <tr key={i}>
                          <td className="mono" style={{ fontSize: "0.78rem", whiteSpace: "nowrap" }}>{formatTimestamp(n.created_at)}</td>
                          <td className="mono">{n.ticket_code || "-"}</td>
                          <td className="mono" style={{ fontSize: "0.8rem" }}>{n.recipient_masked}</td>
                          <td style={{ fontSize: "0.82rem" }}>{n.message}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      {modal?.type === "walkin" && (
        <Modal title="Add walk-in customer" onClose={() => setModal(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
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
              }
            }}
          >
            <div className="form-group">
              <label className="form-label">Customer name</label>
              <input className="input" required placeholder="e.g. Nikhil Rao" value={formState.name || ""} onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Phone number</label>
              <input className="input" required placeholder="+91 98250 12345" value={formState.phone || ""} onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Service</label>
              <select className="select" value={formState.serviceId || ""} onChange={(e) => setFormState((s) => ({ ...s, serviceId: e.target.value }))}>
                {activeServices.map((svc) => (
                  <option key={svc.id} value={svc.id}>{svc.name} ({svc.duration_minutes} min, {formatInr(svc.price_inr)})</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Preferred barber</label>
              <select className="select" value={formState.barberId || ""} onChange={(e) => setFormState((s) => ({ ...s, barberId: e.target.value }))}>
                <option value="">Any available barber</option>
                {dash.barbers.map((br) => (
                  <option key={br.id} value={br.id}>{br.name} ({br.status.replace("_", " ")})</option>
                ))}
              </select>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className="btn btn-primary">Add to queue</button>
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === "pause" && (
        <Modal title="Pause walk-in queue" onClose={() => setModal(null)}>
          <p style={{ marginTop: 0, fontSize: "0.88rem", color: "var(--ink-secondary)" }}>
            Customers will see this note and new walk-in tickets will be temporarily paused.
          </p>
          <div className="form-group">
            <label className="form-label">Reason (shown to customers)</label>
            <input className="input" maxLength={200} value={formState.reason || ""} onChange={(e) => setFormState((s) => ({ ...s, reason: e.target.value }))} />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn btn-dark"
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
              Pause queue
            </button>
          </div>
        </Modal>
      )}

      {modal?.type === "decline" && (
        <Modal title={`Decline request ${modal.code}`} onClose={() => setModal(null)}>
          <div className="form-group">
            <label className="form-label">Reason (shown to customer)</label>
            <input className="input" maxLength={240} value={formState.reason || ""} onChange={(e) => setFormState((s) => ({ ...s, reason: e.target.value }))} />
          </div>
          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                const path =
                  modal.kind === "appointment"
                    ? `/api/barber/shops/${encodeURIComponent(slug)}/appointments/${modal.id}/decline`
                    : `/api/barber/shops/${encodeURIComponent(slug)}/queue/${modal.id}/decline`;
                try {
                  await apiRequest(path, { method: "POST", body: { reason: formState.reason || "Request declined by shop admin" } });
                  setModal(null);
                  showToast(`Declined request ${modal.code}.`);
                  await loadDashboard();
                } catch (err) {
                  showToast(err.message, true);
                }
              }}
            >
              Decline request
            </button>
          </div>
        </Modal>
      )}

      {modal?.type === "start" && (
        <Modal title="Start service" onClose={() => setModal(null)}>
          <div className="form-group">
            <label className="form-label">Assign barber</label>
            <select className="select" value={formState.barberId || ""} onChange={(e) => setFormState((s) => ({ ...s, barberId: e.target.value }))}>
              <option value="">Auto-assign available barber</option>
              {onDutyBarbers.map((br) => (
                <option key={br.id} value={br.id}>{br.name} ({br.status})</option>
              ))}
            </select>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn btn-primary"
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
              Start now
            </button>
          </div>
        </Modal>
      )}

      {modal?.type === "skip" && (
        <Modal title={`Skip ${modal.code}`} onClose={() => setModal(null)}>
          <div className="form-group">
            <label className="form-label">Mark as</label>
            <select className="select" value={formState.markAs || "No-show"} onChange={(e) => setFormState((s) => ({ ...s, markAs: e.target.value }))}>
              <option value="No-show">No-show (absent when called)</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Note</label>
            <input className="input" value={formState.reason || ""} onChange={(e) => setFormState((s) => ({ ...s, reason: e.target.value }))} />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                try {
                  await apiRequest(`/api/barber/shops/${encodeURIComponent(slug)}/queue/${modal.id}/skip`, {
                    method: "POST",
                    body: { mark_as: formState.markAs || "No-show", reason: formState.reason || "" },
                  });
                  setModal(null);
                  showToast("Entry updated and logged.");
                  await loadDashboard();
                } catch (err) {
                  showToast(err.message, true);
                }
              }}
            >
              Confirm
            </button>
          </div>
        </Modal>
      )}

      {modal?.type === "service" && (
        <Modal title={modal.svc ? `Edit service: ${modal.svc.name}` : "Add new service"} onClose={() => setModal(null)}>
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
            <div className="form-group">
              <label className="form-label">Service name</label>
              <input className="input" required value={formState.name || ""} onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Description</label>
              <input className="input" value={formState.description || ""} onChange={(e) => setFormState((s) => ({ ...s, description: e.target.value }))} />
            </div>
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Duration (minutes)</label>
                <input type="number" className="input" min={5} max={240} required value={formState.duration ?? 30} onChange={(e) => setFormState((s) => ({ ...s, duration: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Price (INR)</label>
                <input type="number" className="input" min={0} max={50000} required value={formState.price ?? 200} onChange={(e) => setFormState((s) => ({ ...s, price: e.target.value }))} />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className="btn btn-primary">{modal.svc ? "Save changes" : "Create service"}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
