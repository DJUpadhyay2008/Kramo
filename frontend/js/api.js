/* API client wrapper and SSE live subscription helper. */

const TOKEN_KEY = "kramo_access_token";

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
    }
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

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: "same-origin",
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
  if (typeof EventSource === "undefined") {
    if (onStateChange) onStateChange(false);
    return () => {};
  }
  const source = new EventSource(`/api/events/${encodeURIComponent(channel)}`);
  source.onopen = () => {
    if (onStateChange) onStateChange(true);
  };
  source.onmessage = (evt) => {
    try {
      const parsed = JSON.parse(evt.data);
      if (parsed.type === "connected") {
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
  };
  return () => {
    source.close();
  };
}
