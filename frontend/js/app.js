/* Kramo Barber Edition SPA router, navigation shell, and footer. */

import { icon } from "./icons.js";
import { renderHome } from "./pages/home.js";
import { renderShops } from "./pages/shops.js";
import { renderShopDetail } from "./pages/shop_detail.js";
import { renderTicket } from "./pages/ticket.js";
import { renderBarberLogin } from "./pages/barber_login.js";
import { renderBarberDashboard } from "./pages/barber_dash.js";
import { renderPrivacy } from "./pages/privacy.js";
import { renderTerms } from "./pages/terms.js";
import { escapeHtml } from "./utils.js";

let activeCleanup = null;

function renderHeader(currentPath) {
  const header = document.getElementById("site-header");
  const isActive = (prefix) => {
    if (prefix === "/") return currentPath === "/";
    return currentPath === prefix || currentPath.startsWith(`${prefix}/`);
  };

  header.innerHTML = `
    <div class="container header-inner">
      <a href="/" data-link class="brand" aria-label="Kramo Barber Edition home">
        <span class="brand-mark">K</span>
        <span>Kramo</span>
        <span class="brand-edition">Barber Edition</span>
      </a>

      <nav class="nav-links" aria-label="Primary navigation">
        <a href="/shops" data-link class="${isActive("/shops") ? "active" : ""}">Shops</a>
        <a href="/ticket" data-link class="${isActive("/ticket") ? "active" : ""}">Track ticket</a>
        <a href="/#how-it-works" data-anchor="how-it-works">How it works</a>
        <a href="/barber" data-link class="${isActive("/barber") ? "active" : ""}">For barbers</a>
      </nav>

      <div class="header-actions">
        <a href="/barber/login" data-link class="btn btn-secondary btn-sm">Barber sign in</a>
        <a href="/shops" data-link class="btn btn-primary btn-sm">Book or join queue</a>
      </div>

      <button type="button" class="mobile-menu-btn" id="mobile-menu-toggle" aria-expanded="false" aria-label="Toggle navigation menu">
        ${icon("menu")}
      </button>
    </div>

    <div class="mobile-nav-panel" id="mobile-nav-panel">
      <div class="mobile-nav-list">
        <a href="/shops" data-link>Browse shops</a>
        <a href="/ticket" data-link>Track ticket</a>
        <a href="/barber/login" data-link>Barber sign in</a>
        <a href="/privacy" data-link>Privacy Policy</a>
        <a href="/terms" data-link>Terms of Service</a>
      </div>
      <a href="/shops" data-link class="btn btn-primary btn-full">Book or join queue</a>
    </div>
  `;

  const toggle = document.getElementById("mobile-menu-toggle");
  const panel = document.getElementById("mobile-nav-panel");
  toggle?.addEventListener("click", () => {
    const isOpen = panel.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(isOpen));
  });
}

function renderFooter() {
  const footer = document.getElementById("site-footer");
  footer.innerHTML = `
    <div class="container">
      <div class="footer-grid">
        <div>
          <a href="/" data-link class="brand">
            <span class="brand-mark">K</span>
            <span>Kramo</span>
          </a>
          <p class="footer-brand-desc">
            Less waiting. More certainty. Appointment and live queue management built for barber shops in Vadodara, Gujarat.
          </p>
        </div>

        <div class="footer-col">
          <h4>Customer</h4>
          <ul>
            <li><a href="/shops" data-link>Browse barber shops</a></li>
            <li><a href="/ticket" data-link>Track a ticket</a></li>
            <li><a href="/shops/alkapuri-blade" data-link>Sample shop demo</a></li>
          </ul>
        </div>

        <div class="footer-col">
          <h4>Shops</h4>
          <ul>
            <li><a href="/barber/login" data-link>Barber sign in</a></li>
            <li><a href="/barber" data-link>Owner dashboard</a></li>
          </ul>
        </div>

        <div class="footer-col">
          <h4>Legal</h4>
          <ul>
            <li><a href="/privacy" data-link>Privacy Policy</a></li>
            <li><a href="/terms" data-link>Terms of Service</a></li>
          </ul>
        </div>
      </div>

      <div class="footer-bottom">
        <span>&copy; 2026 Kramo &middot; Vadodara, Gujarat, India</span>
        <span>Demo build &middot; Connect custom domain before public launch</span>
      </div>
    </div>
  `;
}

function matchRoute(pathname) {
  const clean = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");

  if (clean === "/") return { handler: renderHome, params: {} };
  if (clean === "/shops") return { handler: renderShops, params: {} };

  const shopMatch = clean.match(/^\/shops\/([^/]+)$/);
  if (shopMatch) {
    return { handler: renderShopDetail, params: { slug: decodeURIComponent(shopMatch[1]) } };
  }

  if (clean === "/ticket") return { handler: renderTicket, params: { code: "" } };

  const ticketMatch = clean.match(/^\/ticket\/([^/]+)$/);
  if (ticketMatch) {
    return { handler: renderTicket, params: { code: decodeURIComponent(ticketMatch[1]) } };
  }

  if (clean === "/barber/login") return { handler: renderBarberLogin, params: {} };
  if (clean === "/barber") return { handler: renderBarberDashboard, params: {} };
  if (clean === "/privacy") return { handler: renderPrivacy, params: {} };
  if (clean === "/terms") return { handler: renderTerms, params: {} };

  return { handler: renderNotFound, params: { path: clean } };
}

function renderNotFound(container, params) {
  document.title = "Page not found | Kramo";
  container.innerHTML = `
    <div class="container container-narrow" style="padding:72px 24px;">
      <p class="eyebrow">404</p>
      <h1 style="margin:0 0 10px; font-size:1.85rem;">Page not found</h1>
      <p style="color:var(--ink-secondary); margin:0 0 24px;">No page exists at <code class="mono">${escapeHtml(params.path)}</code>.</p>
      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <a href="/" data-link class="btn btn-primary">Return home</a>
        <a href="/shops" data-link class="btn btn-secondary">Browse shops</a>
      </div>
    </div>
  `;
}

async function route(pathname, scrollTop = true) {
  if (typeof activeCleanup === "function") {
    try {
      activeCleanup();
    } catch {
      // ignore
    }
    activeCleanup = null;
  }

  // Close mobile nav if open
  document.getElementById("mobile-nav-panel")?.classList.remove("open");

  renderHeader(pathname);
  const main = document.getElementById("main-content");
  const { handler, params } = matchRoute(pathname);
  const cleanup = await handler(main, params, navigate);
  if (typeof cleanup === "function") {
    activeCleanup = cleanup;
  }
  if (scrollTop) {
    window.scrollTo(0, 0);
  }
}

export function navigate(path) {
  if (window.location.pathname === path) {
    route(path, false);
    return;
  }
  window.history.pushState({}, "", path);
  route(path, true);
}

// Intercept internal SPA links
document.addEventListener("click", (e) => {
  const anchorLink = e.target.closest("a[data-anchor]");
  if (anchorLink) {
    e.preventDefault();
    const targetId = anchorLink.getAttribute("data-anchor");
    if (window.location.pathname !== "/") {
      window.history.pushState({}, "", `/#${targetId}`);
      route("/", false).then(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: "auto" });
      });
    } else {
      document.getElementById(targetId)?.scrollIntoView({ behavior: "auto" });
    }
    return;
  }

  const link = e.target.closest("a[data-link]");
  if (!link) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  const href = link.getAttribute("href");
  if (!href || !href.startsWith("/")) return;
  e.preventDefault();
  navigate(href);
});

window.addEventListener("popstate", () => {
  route(window.location.pathname, false);
});

renderFooter();
route(window.location.pathname, false);
