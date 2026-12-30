import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import App from "./App.jsx";
import { ToastProvider } from "./components/Toast.jsx";
import { recordInstalled } from "./pwaInstallUtils.js";
import "./styles.css";

// Capture beforeinstallprompt early before React mounts so it is never missed
window.__kramoDeferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  window.__kramoDeferredPrompt = e;
  window.dispatchEvent(new Event("kramo-pwa-prompt-ready"));
});
window.addEventListener("appinstalled", () => {
  window.__kramoDeferredPrompt = null;
  recordInstalled();
  window.dispatchEvent(new Event("kramo-pwa-installed"));
});

registerSW({ immediate: true });

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <App />
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>
);
