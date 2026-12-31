/** Keys for localStorage tracking PWA install state */
export const DISMISS_KEY = "kramo_pwa_dismissed_at";
export const INSTALLED_KEY = "kramo_pwa_installed";

/** Time in milliseconds (7 days) before prompting user to install PWA again */
export const REPROMPT_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Check if the app is running in standalone (installed) mode.
 * Used to skip PWA install banner for already-installed users.
 * @param {Window} [win] - Window object, defaults to global window
 * @returns {boolean} True if app is in standalone mode
 */
export function isStandaloneMode(win = typeof window !== "undefined" ? window : null) {
  if (!win) return false;
  return (
    win.matchMedia?.("(display-mode: standalone)")?.matches === true ||
    win.navigator?.standalone === true
  );
}

/**
 * Detect if the current browser is iOS Safari.
 * iOS Safari supports the beforeinstallprompt event differently than other browsers.
 * @param {Navigator} [nav] - Navigator object, defaults to global navigator
 * @returns {boolean} True if running in iOS Safari
 */
export function isIosSafari(nav = typeof navigator !== "undefined" ? navigator : null) {
  if (!nav) return false;
  const ua = nav.userAgent || "";
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isWebkit = /webkit/i.test(ua);
  const isOtherBrowser = /crios|fxios|edgios|opios/i.test(ua);
  return isIos && isWebkit && !isOtherBrowser;
}

/**
 * Check if the PWA install prompt was dismissed recently.
 * Users won't see the prompt again until REPROMPT_MS has passed.
 * @param {Storage} [storage] - Storage object, defaults to localStorage
 * @param {number} [now] - Current timestamp in milliseconds
 * @returns {boolean} True if dismissed within the reprompt period
 */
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

/**
 * Record the PWA install prompt dismissal time.
 * @param {Storage} [storage] - Storage object, defaults to localStorage
 * @param {number} [now] - Current timestamp in milliseconds
 */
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

/**
 * Record that the PWA was successfully installed.
 * @param {Storage} [storage] - Storage object, defaults to localStorage
 */
export function recordInstalled(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  try {
    storage?.setItem(INSTALLED_KEY, "1");
  } catch {
    // ignore
  }
}

/**
 * Check if the current route is an interrupted route where PWA banner should not show.
 * Interrupted routes include login pages and single-shop detail pages.
 * @param {string} pathname - Current URL pathname
 * @returns {boolean} True if the route is interrupted
 */
export function isInterruptedRoute(pathname) {
  return (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/barber/login" ||
    /^\/shops\/[^/]+$/.test(pathname)
  );
}
