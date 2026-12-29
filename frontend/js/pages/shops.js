/* Customer shop listing page with search, area filter, status filter, and SSE refresh. */

import { apiRequest, subscribeEvents } from "../api.js";
import { icon } from "../icons.js";
import { escapeHtml, formatInr, formatWaitEstimate, statusBadge } from "../utils.js";

export async function renderShops(container) {
  document.title = "Barber Shops in Vadodara | Kramo";

  const state = {
    area: "all",
    status: "all",
    q: "",
    areas: [],
    shops: [],
    live: false,
  };

  container.innerHTML = `
    <div class="page-header">
      <div class="container">
        <div class="breadcrumb">
          <a href="/" data-link>Home</a>
          <span>/</span>
          <span>Shops</span>
        </div>
        <h1>Barber shops in Vadodara</h1>
        <p>Check open chairs, current queue counts, and estimated waiting times before you walk in or book an appointment.</p>
      </div>
    </div>

    <div class="container">
      <div class="toolbar">
        <div class="toolbar-search">
          ${icon("search", "icon-sm")}
          <input type="search" id="shop-search-input" class="input" placeholder="Search by shop name or area..." aria-label="Search barber shops" />
        </div>
        <select id="shop-area-select" class="select" style="width:auto; min-width:160px;" aria-label="Filter by area">
          <option value="all">All areas</option>
        </select>
        <select id="shop-status-select" class="select" style="width:auto; min-width:150px;" aria-label="Filter by queue status">
          <option value="all">All statuses</option>
          <option value="open">Open queue</option>
          <option value="paused">Queue paused</option>
          <option value="closed">Closed</option>
        </select>
        <button type="button" id="shops-refresh-btn" class="btn btn-secondary btn-sm">
          ${icon("refresh", "icon-sm")} Refresh
        </button>
        <span class="live-indicator" id="shops-live-status">
          <span class="live-square offline"></span>Connecting...
        </span>
      </div>

      <div id="shops-list-slot" class="shop-list">
        <div class="loading-state">Loading Vadodara barber shops...</div>
      </div>
    </div>
  `;

  const listSlot = document.getElementById("shops-list-slot");
  const areaSelect = document.getElementById("shop-area-select");
  const statusSelect = document.getElementById("shop-status-select");
  const searchInput = document.getElementById("shop-search-input");
  const liveLabel = document.getElementById("shops-live-status");

  async function loadShops() {
    const params = new URLSearchParams();
    if (state.area !== "all") params.set("area", state.area);
    if (state.status !== "all") params.set("status", state.status);
    if (state.q.trim()) params.set("q", state.q.trim());

    try {
      const data = await apiRequest(`/api/shops?${params.toString()}`);
      state.shops = data.shops || [];
      if (state.areas.length === 0 && Array.isArray(data.areas)) {
        state.areas = data.areas;
        areaSelect.innerHTML =
          `<option value="all">All areas</option>` +
          state.areas.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join("");
      }
      renderList();
    } catch (err) {
      listSlot.innerHTML = `
        <div class="alert alert-error">
          ${icon("alertCircle", "icon-sm")}
          <span>Unable to load barber shops: ${escapeHtml(err.message)}</span>
        </div>
      `;
    }
  }

  function renderList() {
    if (state.shops.length === 0) {
      listSlot.innerHTML = `
        <div class="empty-state">
          <h3>No matching shops found</h3>
          <p>Try clearing your search term or selecting a different area or status filter.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="reset-filters-btn">Reset filters</button>
        </div>
      `;
      document.getElementById("reset-filters-btn")?.addEventListener("click", () => {
        state.area = "all";
        state.status = "all";
        state.q = "";
        areaSelect.value = "all";
        statusSelect.value = "all";
        searchInput.value = "";
        loadShops();
      });
      return;
    }

    listSlot.innerHTML = state.shops
      .map((shop) => {
        const badge = !shop.is_open
          ? statusBadge("Closed")
          : shop.queue_paused
            ? statusBadge("Paused")
            : statusBadge("Open");
        const waitText = !shop.is_open
          ? "Closed"
          : shop.queue_paused
            ? "Paused"
            : formatWaitEstimate(shop.queue.estimated_wait_minutes, shop.queue.estimate_note);

        return `
          <article class="shop-row-card">
            <div>
              <div class="shop-title-line">
                <h2><a href="/shops/${escapeHtml(shop.slug)}" data-link>${escapeHtml(shop.name)}</a></h2>
                ${badge}
                ${shop.is_demo ? '<span class="badge">Sample demo</span>' : ""}
              </div>
              <p class="shop-address">${escapeHtml(shop.address)}</p>
              <div class="shop-meta-line">
                <span>${icon("mapPin", "icon-sm")} ${escapeHtml(shop.area)}, ${escapeHtml(shop.city)}</span>
                <span>${icon("scissors", "icon-sm")} ${escapeHtml(shop.services_count)} services${shop.starting_price_inr !== null ? ` from ${escapeHtml(formatInr(shop.starting_price_inr))}` : ""}</span>
                <span>Grace period: ${escapeHtml(shop.grace_period_minutes)} min</span>
              </div>
              ${
                shop.queue_paused && shop.pause_reason
                  ? `<p style="margin:8px 0 0; font-size:0.82rem; color:var(--brass);">${escapeHtml(shop.pause_reason)}</p>`
                  : ""
              }
            </div>

            <div class="shop-stats-inline">
              <div>
                <span class="stat-item-label">Waiting</span>
                <span class="stat-item-value">${escapeHtml(shop.queue.waiting_count)}</span>
              </div>
              <div>
                <span class="stat-item-label">Barbers on</span>
                <span class="stat-item-value">${escapeHtml(shop.queue.active_barbers_count)}</span>
              </div>
              <div>
                <span class="stat-item-label">Wait estimate</span>
                <span class="stat-item-value" style="font-size:0.9rem;">${escapeHtml(waitText)}</span>
              </div>
            </div>

            <div style="display:flex; flex-direction:column; gap:8px;">
              <a href="/shops/${escapeHtml(shop.slug)}" data-link class="btn btn-primary">
                View &amp; book ${icon("arrowRight", "icon-sm")}
              </a>
            </div>
          </article>
        `;
      })
      .join("");
  }

  let debounceTimer = null;
  searchInput.addEventListener("input", () => {
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      state.q = searchInput.value;
      loadShops();
    }, 200);
  });
  areaSelect.addEventListener("change", () => {
    state.area = areaSelect.value;
    loadShops();
  });
  statusSelect.addEventListener("change", () => {
    state.status = statusSelect.value;
    loadShops();
  });
  document.getElementById("shops-refresh-btn").addEventListener("click", loadShops);

  await loadShops();

  const unsubscribe = subscribeEvents(
    "global",
    () => {
      loadShops();
    },
    (connected) => {
      if (!liveLabel) return;
      liveLabel.innerHTML = connected
        ? '<span class="live-square"></span>Live updates'
        : '<span class="live-square offline"></span>Manual refresh';
    }
  );

  return unsubscribe;
}
