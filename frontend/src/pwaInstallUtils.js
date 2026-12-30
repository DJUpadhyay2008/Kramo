export const DISMISS_KEY = "kramo_pwa_dismissed_at";
export const INSTALLED_KEY = "kramo_pwa_installed";
export const REPROMPT_MS = 7 * 24 * 60 * 60 * 1000;

export function isStandaloneMode(win = typeof window !== "undefined" ? window : null) {
  if (!win) return false;
  return (
    win.matchMedia?.("(display-mode: standalone)")?.matches === true ||
    win.navigator?.standalone === true
  );
}

export function isIosSafari(nav = typeof navigator !== "undefined" ? navigator : null) {
  if (!nav) return false;
  const ua = nav.userAgent || "";
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isWebkit = /webkit/i.test(ua);
  const isOtherBrowser = /crios|fxios|edgios|opios/i.test(ua);
  return isIos && isWebkit && !isOtherBrowser;
}

export function isDismissedRecently(
  storage = typeof localStorage !== "undefined" ? localStorage : null,
  now = Date.now()
) {
  try {
    if (!storage) return false;
    if (storage.getItem(INSTALLED_KEY) === "1") return true;
    const raw = storage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && now - ts < REPROMPT_MS;
  } catch {
    return false;
  }
}

export function recordDismissal(
  storage = typeof localStorage !== "undefined" ? localStorage : null,
  now = Date.now()
) {
  try {
    storage?.setItem(DISMISS_KEY, String(now));
  } catch {
    // ignore
  }
}

export function recordInstalled(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  try {
    storage?.setItem(INSTALLED_KEY, "1");
  } catch {
    // ignore
  }
}

export function isInterruptedRoute(pathname) {
  return (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/barber/login" ||
    /^\/shops\/[^/]+$/.test(pathname)
  );
}
