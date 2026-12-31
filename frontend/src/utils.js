/**
 * Shared formatting and local storage helpers.
 */

/**
 * Format wait estimate minutes into a human-readable string.
 * @param {number|null|undefined} minutes - Estimated wait time in minutes
 * @param {string} [note=""] - Optional note when minutes unavailable
 * @returns {string} Formatted wait time string (e.g., "~15 min wait", "~2 hr wait")
 */
export function formatWaitEstimate(minutes, note = "") {
  if (minutes === null || minutes === undefined) {
    return note || "Unavailable";
  }
  if (minutes <= 0) {
    return "No wait";
  }
  if (minutes < 60) {
    return `~${minutes} min wait`;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `~${h} hr wait` : `~${h} hr ${m} min`;
}

/**
 * Format Indian Rupee amount with proper INR symbol and locale formatting.
 * @param {number|null|undefined} amount - Amount in Indian Rupees
 * @returns {string} Formatted amount string (e.g., "₹1,234") or "N/A"
 */
export function formatInr(amount) {
  if (amount === null || amount === undefined) return "N/A";
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

/**
 * Format an ISO date string into a localized date label.
 * @param {string} isoDate - ISO date string (YYYY-MM-DD format)
 * @returns {string} Formatted date string (e.g., "Mon, 15 Dec") or empty string
 */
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

/**
 * Format an ISO timestamp string into a localized datetime string.
 * @param {string} isoString - ISO timestamp string
 * @returns {string} Formatted timestamp string (e.g., "15 Dec, 2:30 PM") or empty string
 */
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
      shop_name: ticket.branch?.name || "Barbershop",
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
