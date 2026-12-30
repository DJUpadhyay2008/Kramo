import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  isDismissedRecently,
  isInterruptedRoute,
  isIosSafari,
  isStandaloneMode,
  recordDismissal,
  recordInstalled,
} from "../pwaInstallUtils.js";
import { Icon } from "./Icon.jsx";
import { Button } from "./ui/Button.jsx";
import { Dialog } from "./ui/Dialog.jsx";

export function PWAInstallPrompt() {
  const { pathname } = useLocation();

  const [hasNativePrompt, setHasNativePrompt] = useState(
    () => typeof window !== "undefined" && Boolean(window.__kramoDeferredPrompt)
  );
  const [iosEligible, setIosEligible] = useState(false);
  const [dismissed, setDismissed] = useState(() => isDismissedRecently());
  const [installed, setInstalled] = useState(() => isStandaloneMode());
  const [readyToShow, setReadyToShow] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setReadyToShow(true), 1200);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (isStandaloneMode()) {
      setInstalled(true);
      return undefined;
    }

    if (isIosSafari()) {
      setIosEligible(true);
    }

    if (window.__kramoDeferredPrompt) {
      setHasNativePrompt(true);
    }

    const onPromptReady = () => {
      setHasNativePrompt(Boolean(window.__kramoDeferredPrompt));
    };

    const onBeforeInstallPrompt = (e) => {
      e.preventDefault();
      window.__kramoDeferredPrompt = e;
      setHasNativePrompt(true);
    };

    const onAppInstalled = () => {
      window.__kramoDeferredPrompt = null;
      setHasNativePrompt(false);
      setInstalled(true);
      setShowIosGuide(false);
      recordInstalled();
    };

    window.addEventListener("kramo-pwa-prompt-ready", onPromptReady);
    window.addEventListener("kramo-pwa-installed", onAppInstalled);
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("kramo-pwa-prompt-ready", onPromptReady);
      window.removeEventListener("kramo-pwa-installed", onAppInstalled);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  const canShowBanner =
    readyToShow &&
    !installed &&
    !dismissed &&
    !isInterruptedRoute(pathname) &&
    (hasNativePrompt || iosEligible);

  if (!canShowBanner && !showIosGuide) {
    return null;
  }

  const handleDismiss = () => {
    recordDismissal();
    setDismissed(true);
  };

  const handleInstallClick = async () => {
    const promptEvent = window.__kramoDeferredPrompt;
    if (hasNativePrompt && promptEvent) {
      setInstalling(true);
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        window.__kramoDeferredPrompt = null;
        setHasNativePrompt(false);
        if (choice?.outcome !== "accepted") {
          recordDismissal();
          setDismissed(true);
        }
      } catch {
        // ignore prompt errors
      } finally {
        setInstalling(false);
      }
      return;
    }

    if (iosEligible) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      {canShowBanner && (
        <aside className="pwa-install-banner" role="region" aria-label="Install Kramo app">
          <div className="pwa-install-content">
            <img src="/pwa-192x192.png" alt="Kramo app icon" className="pwa-install-icon" />
            <div style={{ minWidth: 0 }}>
              <div className="pwa-install-title">Get the Kramo app</div>
              <div className="pwa-install-desc">
                Install Kramo for quicker access to your bookings and live queue.
              </div>
            </div>
          </div>
          <div className="pwa-install-actions">
            <Button variant="primary" size="sm" disabled={installing} onClick={handleInstallClick}>
              {installing ? "Opening..." : "Install App"}
            </Button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleDismiss}
              aria-label="Dismiss install banner"
            >
              <Icon name="x" className="icon-sm" />
            </button>
          </div>
        </aside>
      )}

      {showIosGuide && (
        <Dialog title="Install Kramo on iPhone / iPad" onClose={() => setShowIosGuide(false)}>
          <p style={{ marginTop: 0, fontSize: "0.92rem", color: "var(--ink-secondary)" }}>
            Add Kramo to your Home Screen in Safari for quick, full-screen access:
          </p>
          <ol style={{ paddingLeft: "20px", margin: "0 0 18px", display: "flex", flexDirection: "column", gap: "10px", fontSize: "0.92rem" }}>
            <li>
              Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
            </li>
            <li>
              Scroll down and select <strong>&ldquo;Add to Home Screen&rdquo;</strong>.
            </li>
            <li>
              Tap <strong>Add</strong> in the top-right corner.
            </li>
          </ol>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setShowIosGuide(false);
                handleDismiss();
              }}
            >
              Don&apos;t show again
            </Button>
            <Button variant="primary" size="sm" onClick={() => setShowIosGuide(false)}>
              Got it
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
