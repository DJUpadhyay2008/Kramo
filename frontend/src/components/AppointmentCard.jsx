import { StatusBadge } from "./StatusBadge.jsx";
import { Button } from "./ui/Button.jsx";
import { formatInr } from "../utils.js";

export function AppointmentCard({
  appt,
  canApprove,
  onApprove,
  onDecline,
  onUpdateStatus,
  onRequestNoShow,
}) {
  return (
    <div className="ops-card">
      <div className="ops-card-top">
        <div>
          <div className="mono" style={{ fontWeight: 700, fontSize: "0.9rem" }}>
            {appt.scheduled_date} &middot; {appt.scheduled_time} IST
          </div>
          <div style={{ fontWeight: 600, fontSize: "1rem", marginTop: "2px" }}>
            {appt.customer_name}
          </div>
          <div className="mono" style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
            {appt.ticket_code} &middot; {appt.customer_phone_masked}
          </div>
        </div>
        <StatusBadge status={appt.status} />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "0.86rem", color: "var(--ink-secondary)" }}>
        <span>
          {appt.service_name} ({appt.duration_minutes} min)
        </span>
        <span className="mono" style={{ fontWeight: 600 }}>
          {formatInr(appt.price_inr)}
        </span>
      </div>

      <div style={{ fontSize: "0.82rem", color: "var(--ink-muted)" }}>
        Barber: {appt.assigned_barber_name || appt.preferred_barber_name}
      </div>

      <div className="ops-card-actions">
        {appt.status === "Pending Approval" && (
          <>
            <Button variant="olive" size="sm" disabled={!canApprove} onClick={() => onApprove(appt)}>
              Accept
            </Button>
            <Button variant="danger" size="sm" disabled={!canApprove} onClick={() => onDecline(appt)}>
              Decline
            </Button>
          </>
        )}
        {appt.status === "Confirmed" && (
          <Button variant="secondary" size="sm" onClick={() => onUpdateStatus(appt.id, "Arrived")}>
            Check In
          </Button>
        )}
        {(appt.status === "Confirmed" || appt.status === "Arrived") && (
          <Button variant="olive" size="sm" onClick={() => onUpdateStatus(appt.id, "In Service")}>
            Start
          </Button>
        )}
        {appt.status === "In Service" && (
          <Button variant="primary" size="sm" onClick={() => onUpdateStatus(appt.id, "Completed")}>
            Complete
          </Button>
        )}
        {(appt.status === "Confirmed" || appt.status === "Arrived") && (
          <Button variant="danger" size="sm" onClick={() => onRequestNoShow(appt)}>
            No-show
          </Button>
        )}
      </div>
    </div>
  );
}
