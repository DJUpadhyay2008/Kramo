import { StatusBadge } from "./StatusBadge.jsx";
import { Button } from "./ui/Button.jsx";
import { formatWaitEstimate } from "../utils.js";

export function QueueItemCard({ item, onArrive, onStart, onComplete, onSkip }) {
  return (
    <div className="ops-card">
      <div className="ops-card-top">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span className="mono" style={{ fontWeight: 700, fontSize: "0.95rem" }}>
              {item.status === "In Service" ? "In Chair" : `#${item.position}`}
            </span>
            <span className="mono" style={{ fontSize: "0.84rem", color: "var(--ink-secondary)" }}>
              {item.ticket_code}
            </span>
          </div>
          <div style={{ fontWeight: 600, fontSize: "1rem", marginTop: "2px" }}>
            {item.customer_name}
          </div>
          <div style={{ fontSize: "0.82rem", color: "var(--ink-muted)" }}>
            {item.customer_phone_masked} &middot; {item.entry_type === "appointment" ? "Booked" : "Walk-in"}
          </div>
        </div>
        <StatusBadge status={item.status} />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "0.86rem", color: "var(--ink-secondary)" }}>
        <span>
          {item.service_name} ({item.duration_minutes} min)
        </span>
        <span className="mono">
          {item.status === "In Service" ? "Serving" : formatWaitEstimate(item.estimated_wait_minutes, "N/A")}
        </span>
      </div>

      <div style={{ fontSize: "0.82rem", color: "var(--ink-muted)" }}>
        Barber: {item.assigned_barber_name || item.preferred_barber_name || "Any available"}
      </div>

      <div className="ops-card-actions">
        {item.status === "Waiting" && (
          <Button variant="secondary" size="sm" onClick={() => onArrive(item)}>
            Arrived
          </Button>
        )}
        {(item.status === "Waiting" || item.status === "Arrived") && (
          <Button variant="olive" size="sm" onClick={() => onStart(item)}>
            Start Cut
          </Button>
        )}
        {item.status === "In Service" && (
          <Button variant="primary" size="sm" onClick={() => onComplete(item)}>
            Complete
          </Button>
        )}
        {(item.status === "Waiting" || item.status === "Arrived") && (
          <Button variant="danger" size="sm" onClick={() => onSkip(item)}>
            Skip
          </Button>
        )}
      </div>
    </div>
  );
}
