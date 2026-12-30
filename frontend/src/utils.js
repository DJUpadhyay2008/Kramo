/* Shared formatting and local storage helpers. */

export function formatWaitEstimate(minutes, note = "") {
  if (minutes === null || minutes === undefined) {
    return note || "Unavailable";
  }
  if (minutes <= 0) {
    return "Ready now (est.)";
  }
  if (minutes < 60) {
    return `Est. ${minutes} min`;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `Est. ${h} hr` : `Est. ${h} hr ${m} min`;
}

export function formatInr(amount) {
  if (amount === null || amount === undefined) return "N/A";
  return `Rs. ${Number(amount).toLocaleString("en-IN")}`;
}

export function formatDateLabel(isoDate) {
  if (!isoDate) return "";
  try {
    const [y, m, d] = isoDate.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  } catch {
    return isoDate;
  }
}

export function formatTimestamp(isoString) {
  if (!isoString) return "";
  try {
    const dt = new Date(isoString);
    return dt.toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return isoString;
  }
}

const SAVED_TICKETS_KEY = "kramo_saved_tickets";

export function saveTicketRef(ticket) {
  if (!ticket || !ticket.ticket_code) return;
  try {
    const existing = getSavedTickets().filter((t) => t.ticket_code !== ticket.ticket_code);
    existing.unshift({
      ticket_code: ticket.ticket_code,
      shop_name: ticket.branch?.name || "Barber shop",
      service_name: ticket.service?.name || "",
      status: ticket.status || "",
      saved_at: new Date().toISOString(),
    });
    localStorage.setItem(SAVED_TICKETS_KEY, JSON.stringify(existing.slice(0, 8)));
  } catch {
    // ignore storage errors
  }
}

export function getSavedTickets() {
  try {
    const raw = localStorage.getItem(SAVED_TICKETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
