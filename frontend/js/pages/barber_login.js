/* Barber and shop-owner login page with clearly marked demo accounts. */

import { apiRequest, setToken } from "../api.js";
import { icon } from "../icons.js";
import { escapeHtml, showToast } from "../utils.js";

const DEMO_ACCOUNTS = [
  { shop: "Alkapuri Blade & Comb", email: "alkapuri.demo@example.com", password: "demo-barber-123" },
  { shop: "Fatehgunj Grooming House", email: "fatehgunj.demo@example.com", password: "demo-barber-123" },
  { shop: "Gotri Chair & Razor", email: "gotri.demo@example.com", password: "demo-barber-123" },
];

export async function renderBarberLogin(container, _params, navigate) {
  document.title = "Barber Sign In | Kramo";

  // Check if already authenticated
  try {
    const me = await apiRequest("/api/auth/me");
    if (me?.user && (me.user.role === "owner" || me.user.role === "barber")) {
      navigate("/barber");
      return;
    }
  } catch {
    // not signed in
  }

  container.innerHTML = `
    <div class="auth-wrap">
      <div class="panel">
        <p class="eyebrow" style="margin-bottom:8px;">Shop owner portal</p>
        <h1 style="margin:0 0 8px; font-size:1.55rem; letter-spacing:-0.02em;">Sign in to Kramo dashboard</h1>
        <p style="margin:0 0 20px; font-size:0.9rem; color:var(--ink-secondary);">
          Manage today's appointments, live queue, walk-ins, services, and shop hours. Each account is isolated to its own business.
        </p>

        <div id="login-error-slot"></div>

        <form id="barber-login-form" novalidate>
          <div class="form-group">
            <label class="form-label" for="login-email">Email address</label>
            <input type="email" id="login-email" class="input" autocomplete="username" required placeholder="owner@shop.example" />
          </div>
          <div class="form-group">
            <label class="form-label" for="login-password">Password</label>
            <input type="password" id="login-password" class="input" autocomplete="current-password" required placeholder="Enter password" />
          </div>
          <button type="submit" class="btn btn-primary btn-full btn-lg" id="login-submit-btn">Sign in</button>
        </form>

        <div class="demo-creds-box">
          <div style="font-weight:600; margin-bottom:4px; color:var(--ink);">Demo accounts (local testing only)</div>
          <p class="form-hint" style="margin:0 0 10px;">
            Password for all sample accounts: <code class="mono" style="color:var(--ink); font-weight:600;">demo-barber-123</code>. In production, use private Supabase Auth credentials and disable demo seeding.
          </p>
          ${DEMO_ACCOUNTS.map(
            (acc) => `
            <div class="demo-cred-row">
              <div>
                <div style="font-weight:600;">${escapeHtml(acc.shop)}</div>
                <div class="mono" style="font-size:0.75rem; color:var(--ink-muted);">${escapeHtml(acc.email)}</div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-fill-email="${escapeHtml(acc.email)}">Use</button>
            </div>
          `
          ).join("")}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-fill-email]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("login-email").value = btn.getAttribute("data-fill-email");
      document.getElementById("login-password").value = "demo-barber-123";
    });
  });

  document.getElementById("barber-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errSlot = document.getElementById("login-error-slot");
    const btn = document.getElementById("login-submit-btn");
    errSlot.innerHTML = "";
    btn.disabled = true;
    btn.textContent = "Signing in...";

    try {
      const resp = await apiRequest("/api/auth/login", {
        method: "POST",
        body: {
          email: document.getElementById("login-email").value,
          password: document.getElementById("login-password").value,
        },
      });
      setToken(resp.access_token);
      showToast(`Signed in as ${resp.user.full_name}`);
      navigate("/barber");
    } catch (err) {
      errSlot.innerHTML = `<div class="alert alert-error" style="margin-bottom:14px;">${icon("alertCircle", "icon-sm")}<span>${escapeHtml(err.message)}</span></div>`;
      btn.disabled = false;
      btn.textContent = "Sign in";
    }
  });
}
