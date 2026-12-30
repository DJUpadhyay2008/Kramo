import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest, setStoredUser, setToken, subscribeEvents } from "../api.js";
import { Icon } from "../components/Icon.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { useToast } from "../components/Toast.jsx";
import { Alert } from "../components/ui/Alert.jsx";
import { Button } from "../components/ui/Button.jsx";
import { ConfirmDialog } from "../components/ui/ConfirmDialog.jsx";
import { EmptyState } from "../components/ui/EmptyState.jsx";
import { Input } from "../components/ui/Input.jsx";
import { DashboardSkeleton } from "../components/ui/Skeleton.jsx";
import { formatDateLabel, formatInr, formatWaitEstimate } from "../utils.js";

export default function CustomerDashboardPage() {
  const navigate = useNavigate();
  const showToast = useToast();

  const [profile, setProfile] = useState(null);
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);

  // Profile form state
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [cancelTarget, setCancelTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [profRes, bookRes] = await Promise.all([
        apiRequest("/api/customer/profile"),
        apiRequest("/api/customer/bookings"),
      ]);
      setProfile(profRes.user);
      setStoredUser(profRes.user);
      setFullName(profRes.user.full_name || "");
      setPhone(profRes.user.phone || "");
      setEmail(profRes.user.email || "");
      setBookings(bookRes);
      setError("");
    } catch (err) {
      if (err.status === 401) {
        setToken("");
        navigate("/login", { replace: true });
        return;
      }
      if (err.status === 403) {
        navigate("/barber", { replace: true });
        return;
      }
      setError(err.message);
    }
  }, [navigate]);

  useEffect(() => {
    document.title = "My Dashboard | Kramo";
    loadData();
  }, [loadData]);

  useEffect(() => {
    return subscribeEvents(
      "global",
      () => {
        loadData();
      },
      (connected) => setLive(connected)
    );
  }, [loadData]);

  const handleLogout = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setToken("");
    navigate("/login");
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const resp = await apiRequest("/api/customer/profile", {
        method: "PATCH",
        body: {
          full_name: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
        },
      });
      setProfile(resp.user);
      setStoredUser(resp.user);
      showToast("Profile updated.");
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCheckIn = async (ticketCode) => {
    setBusy(true);
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(ticketCode)}/check-in`, { method: "POST" });
      showToast("Checked in! You've been added to the live queue.");
      await loadData();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <div className="container" style={{ padding: "48px 24px" }}>
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }

  if (!profile || !bookings) {
    return <DashboardSkeleton />;
  }

  return (
    <>
      <div className="dash-header-bar">
        <div className="container dash-header-inner">
          <div>
            <h1 style={{ margin: 0, fontSize: "1.35rem", letterSpacing: "-0.015em" }}>
              Hi, {profile.full_name}
            </h1>
            <div style={{ fontSize: "0.84rem", color: "var(--ink-muted)", marginTop: "4px", display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <span>{profile.phone}</span>
              <span className="live-indicator">
                <span className={`live-square ${live ? "" : "offline"}`} />
                {live ? "Live updates" : "Connecting"}
              </span>
            </div>
          </div>

          <div className="dash-action-group">
            <Link to="/shops" className="btn btn-primary btn-sm">
              Book or Join Queue <Icon name="arrowRight" className="icon-sm" />
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <Icon name="logOut" className="icon-sm" /> Sign Out
            </Button>
          </div>
        </div>
      </div>

      <div className="container" style={{ paddingTop: "24px", paddingBottom: "56px" }}>
        {/* 1. Active Queue Status */}
        <section className="panel">
          <div className="panel-header">
            <h2>Live Queue Status</h2>
            <span className="form-hint">Updates automatically</span>
          </div>
          {bookings.active_queue.length === 0 ? (
            <EmptyState
              title="Not in a queue right now"
              description="Ready for a haircut? Pick a nearby barbershop to join the line."
              action={
                <Link to="/shops" className="btn btn-primary btn-sm">
                  Browse Barbershops
                </Link>
              }
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {bookings.active_queue.map((q) => (
                <div className="ops-card" key={q.ticket_code}>
                  <div className="ops-card-top">
                    <div>
                      <div className="mono" style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                        {q.ticket_code} &middot;{" "}
                        {q.status === "Pending Approval"
                          ? "Waiting for shop approval"
                          : q.status === "In Service"
                            ? "In chair now"
                            : q.position
                              ? `Position #${q.position}`
                              : "In Queue"}
                      </div>
                      <div style={{ fontWeight: 600, fontSize: "1.02rem", marginTop: "2px" }}>
                        {q.branch_name} ({q.branch_area})
                      </div>
                      <div style={{ fontSize: "0.86rem", color: "var(--ink-secondary)" }}>
                        {q.service_name} ({q.duration_minutes} min) &middot; Barber: {q.barber_name}
                      </div>
                    </div>
                    <StatusBadge status={q.status} />
                  </div>

                  {q.status !== "Pending Approval" && q.status !== "In Service" && (
                    <div style={{ fontSize: "0.88rem", color: "var(--ink)" }}>
                      <strong>Ahead of you:</strong> {q.customers_ahead ?? 0} &middot;{" "}
                      <strong>Estimated wait:</strong>{" "}
                      {q.queue_paused ? "Queue paused" : formatWaitEstimate(q.estimated_wait_minutes)}
                    </div>
                  )}

                  <div className="ops-card-actions">
                    <Link to={`/ticket/${q.ticket_code}`} className="btn btn-secondary btn-sm">
                      Open Ticket
                    </Link>
                    {q.can_check_in && (
                      <Button variant="olive" size="sm" disabled={busy} onClick={() => handleCheckIn(q.ticket_code)}>
                        I've Arrived
                      </Button>
                    )}
                    {q.can_cancel && (
                      <Button variant="danger" size="sm" onClick={() => setCancelTarget(q)}>
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Upcoming Appointments */}
        <section className="panel">
          <div className="panel-header">
            <h2>Upcoming Appointments</h2>
            <Link to="/shops" className="btn btn-secondary btn-sm">
              + Book Slot
            </Link>
          </div>
          {bookings.upcoming_appointments.length === 0 ? (
            <EmptyState
              title="You haven't booked a haircut yet."
              description="Find a barbershop in Vadodara to reserve a time slot or join a live walk-in queue."
              action={
                <Link to="/shops" className="btn btn-primary btn-sm">
                  Find a barbershop
                </Link>
              }
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {bookings.upcoming_appointments.map((a) => (
                <div className="ops-card" key={a.ticket_code}>
                  <div className="ops-card-top">
                    <div>
                      <div className="mono" style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                        {formatDateLabel(a.scheduled_date)} at {a.scheduled_time} IST &middot; {a.ticket_code}
                      </div>
                      <div style={{ fontWeight: 600, fontSize: "1.02rem", marginTop: "2px" }}>
                        {a.branch_name} ({a.branch_area})
                      </div>
                      <div style={{ fontSize: "0.86rem", color: "var(--ink-secondary)" }}>
                        {a.service_name} ({a.duration_minutes} min, {formatInr(a.price_inr)}) &middot; Barber: {a.barber_name}
                      </div>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>

                  <div className="ops-card-actions">
                    <Link to={`/ticket/${a.ticket_code}`} className="btn btn-secondary btn-sm">
                      Manage / Reschedule
                    </Link>
                    {a.can_check_in && (
                      <Button variant="olive" size="sm" disabled={busy} onClick={() => handleCheckIn(a.ticket_code)}>
                        I've Arrived
                      </Button>
                    )}
                    {a.can_cancel && (
                      <Button variant="danger" size="sm" onClick={() => setCancelTarget(a)}>
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="roles-split">
          {/* 3. Booking History */}
          <section className="panel" style={{ marginBottom: 0 }}>
            <div className="panel-header">
              <h2>Booking History</h2>
              <span className="form-hint">{bookings.history.length} past</span>
            </div>
            {bookings.history.length === 0 ? (
              <p className="form-hint">Your completed or cancelled visits will appear here.</p>
            ) : (
              <div className="saved-ticket-list">
                {bookings.history.map((h) => (
                  <Link to={`/ticket/${h.ticket_code}`} className="saved-ticket-row" key={h.ticket_code}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "0.92rem" }}>
                        {h.branch_name} &middot; {h.service_name}
                      </div>
                      <div className="mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                        {h.ticket_code}
                        {h.scheduled_date ? ` · ${h.scheduled_date} ${h.scheduled_time}` : ""}
                        {h.price_inr !== null ? ` · ${formatInr(h.price_inr)}` : ""}
                      </div>
                    </div>
                    <StatusBadge status={h.status} />
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* 4. Profile Settings */}
          <section id="customer-profile" className="panel" style={{ marginBottom: 0 }}>
            <div className="panel-header">
              <h2>Your Profile</h2>
            </div>
            <form onSubmit={handleProfileSave}>
              <Input
                id="prof-name"
                label="Full name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              <Input
                id="prof-phone"
                label="Phone number"
                type="tel"
                inputMode="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Input
                id="prof-email"
                label="Email (optional)"
                type="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Button type="submit" variant="primary" disabled={savingProfile}>
                {savingProfile ? "Saving..." : "Save Profile"}
              </Button>
            </form>
          </section>
        </div>
      </div>

      {cancelTarget && (
        <ConfirmDialog
          title={`Cancel ${cancelTarget.ticket_code}?`}
          message={`This will cancel your ${cancelTarget.kind === "appointment" ? "appointment" : "queue spot"} at ${cancelTarget.branch_name} and free it up for others.`}
          confirmLabel="Cancel Booking"
          busy={busy}
          onClose={() => setCancelTarget(null)}
          onConfirm={async () => {
            setBusy(true);
            try {
              await apiRequest(`/api/tickets/${encodeURIComponent(cancelTarget.ticket_code)}/cancel`, {
                method: "POST",
                body: { reason: "Cancelled by customer from dashboard" },
              });
              setCancelTarget(null);
              showToast("Booking cancelled.");
              await loadData();
            } catch (err) {
              showToast(err.message, true);
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </>
  );
}
