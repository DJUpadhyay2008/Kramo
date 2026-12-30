/* API client wrapper and SSE live subscription helper. */

const TOKEN_KEY = "kramo_access_token";
const USER_KEY = "kramo_current_user";
const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export function apiUrl(path) {
  if (/^https?:\/\//.test(path)) return path;
  return `${API_BASE}${path}`;
}

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
    window.dispatchEvent(new Event("kramo-auth-change"));
  } catch {
    // ignore
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  try {
    if (user) {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_KEY);
    }
    window.dispatchEvent(new Event("kramo-auth-change"));
  } catch {
    // ignore
  }
}

export async function apiRequest(path, options = {}) {
  const headers = {
    Accept: "application/json",
    ...(options.headers || {}),
  };

  if (options.body !== undefined && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(apiUrl(path), {
    ...options,
    headers,
    credentials: API_BASE ? "omit" : "same-origin",
    body:
      options.body !== undefined && typeof options.body !== "string"
        ? JSON.stringify(options.body)
        : options.body,
  });

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    if (data && typeof data === "object") {
      if (typeof data.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
        message = data.detail[0].msg;
      }
    }
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export function subscribeEvents(channel, onEvent, onStateChange) {
  let closed = false;
  let pollTimer = null;

  const startPolling = () => {
    if (closed || pollTimer !== null) return;
    pollTimer = window.setInterval(() => {
      if (!closed && !document.hidden) {
        onEvent({ type: "poll_refresh", channel });
      }
    }, 15000);
  };

  const stopPolling = () => {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const onVisibilityChange = () => {
    if (!closed && !document.hidden) {
      onEvent({ type: "visibility_refresh", channel });
    }
  };
  document.addEventListener("visibilitychange", onVisibilityChange);

  if (typeof EventSource === "undefined") {
    if (onStateChange) onStateChange(false);
    startPolling();
    return () => {
      closed = true;
      stopPolling();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }

  const source = new EventSource(apiUrl(`/api/events/${encodeURIComponent(channel)}`));
  source.onopen = () => {
    stopPolling();
    if (onStateChange) onStateChange(true);
  };
  source.onmessage = (evt) => {
    try {
      const parsed = JSON.parse(evt.data);
      if (parsed.type === "connected") {
        stopPolling();
        if (onStateChange) onStateChange(true);
        return;
      }
      onEvent(parsed);
    } catch {
      // ignore keepalive or malformed message
    }
  };
  source.onerror = () => {
    if (onStateChange) onStateChange(false);
    startPolling();
  };
  return () => {
    closed = true;
    stopPolling();
    document.removeEventListener("visibilitychange", onVisibilityChange);
    source.close();
  };
}
