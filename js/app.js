/* ============================================================
   Vestra — Virtual Wardrobe & Clothing Catalog Controller
   ============================================================ */

import {
  getAllItems,
  saveItem,
  saveItemsBulk,
  deleteItemById,
  clearAllItems,
  getAllOutfits,
  saveOutfit,
  deleteOutfitById,
  clearAllOutfits,
  loadSettings,
  saveSettings,
  generateId,
} from "./store.js";
import { createDemoItems } from "./demo-data.js";
import {
  fileToResizedDataUrl,
  extractVideoKeyframes,
  analyzeGarmentImage,
  scanLabelImage,
  cleanStudioBackground,
  styleOutfitWithGemini,
  testGeminiKey,
  fetchAvailableGeminiModels,
} from "./vision.js";
import {
  initCloud,
  getCloudUser,
  getAccessToken,
  signInCloud,
  signUpCloud,
  signOutCloud,
  resetPasswordCloud,
  fetchCloudItems,
  upsertCloudItem,
  upsertCloudItemsBulk,
  deleteCloudItem,
  fetchCloudOutfits,
  upsertCloudOutfit,
  upsertCloudOutfitsBulk,
  deleteCloudOutfit,
  clearAllCloudData,
} from "./cloud.js";
import {
  loadWeatherCache,
  geocodeCity,
  reverseGeocode,
  fetchForecast,
  getWeatherSeasonProfile,
  pickWeatherOutfit,
} from "./weather.js";

const CATEGORIES = ["All", "Tops", "Bottoms", "Outerwear", "Dresses", "Footwear", "Accessories"];
const OUTFIT_SLOTS = [
  { key: "Outerwear", label: "Outerwear" },
  { key: "Tops", label: "Top" },
  { key: "Bottoms", label: "Bottom" },
  { key: "Dresses", label: "Dress" },
  { key: "Footwear", label: "Footwear" },
  { key: "Accessories", label: "Accessory" },
];

const state = {
  items: [],
  outfits: [],
  settings: loadSettings(),
  view: "catalog",
  layout: "grid",
  filters: {
    search: "",
    category: "All",
    season: "all",
    color: "all",
    favoritesOnly: false,
    sort: "newest",
  },
  staged: [],
  activeItemId: null,
  outfitDraft: {
    Outerwear: null,
    Tops: null,
    Bottoms: null,
    Dresses: null,
    Footwear: null,
    Accessories: null,
  },
  pickerCategory: "all",
  serverAiReady: false,
  weather: loadWeatherCache(),
  weatherUnit: "C",
  weatherOutfit: [],
};

/* ==================== HELPERS ==================== */

const $ = (id) => document.getElementById(id);

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toast(message) {
  const container = $("toastContainer");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(8px)";
    el.style.transition = "all 0.2s ease";
    setTimeout(() => el.remove(), 220);
  }, 2600);
}

function openModal(id) {
  const el = $(id);
  if (el) el.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeModal(id) {
  const el = $(id);
  if (el) el.hidden = true;
  const anyOpen = document.querySelector(".modal-backdrop:not([hidden]), .drawer-backdrop:not([hidden])");
  if (!anyOpen) document.body.style.overflow = "";
}

function isAiEnabled() {
  return Boolean(
    state.serverAiReady ||
      (state.settings.geminiApiKey && state.settings.geminiApiKey.trim().length > 10)
  );
}

function updateAiIndicators() {
  const ai = isAiEnabled();
  const label = state.serverAiReady
    ? "Server AI Vision Ready"
    : state.settings.geminiApiKey && state.settings.geminiApiKey.trim().length > 10
      ? `Gemini AI (${state.settings.geminiModel})`
      : "Local Vision";
  $("aiStatusDot").classList.toggle("is-ai", ai);
  $("aiStatusDot").title = label;
  $("uploadAiModePill").classList.toggle("is-ai", ai);
  $("uploadAiModeText").textContent = label;
}

async function checkServerAiStatus() {
  if (window.location.protocol === "file:") return;
  try {
    const res = await fetch("/api/analyze");
    if (res.ok) {
      const data = await res.json();
      state.serverAiReady = Boolean(data.aiConfigured);
      updateAiIndicators();
    }
  } catch {}
}

/* ==================== DELETION TOMBSTONES & PACKING STORAGE ==================== */

const DELETED_KEY = "vestra_deleted_ids_v1";
const PACKING_KEY = "vestra_packing_v1";

function getDeletedIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(DELETED_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

function markDeleted(id) {
  const s = getDeletedIds();
  s.add(id);
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify([...s].slice(-500)));
  } catch {}
}

function clearDeleted(ids = []) {
  const s = getDeletedIds();
  ids.forEach((id) => s.delete(id));
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify([...s]));
  } catch {}
}

function savePackingState(data) {
  try {
    localStorage.setItem(PACKING_KEY, JSON.stringify(data));
  } catch {}
}

function loadPackingState() {
  try {
    return JSON.parse(localStorage.getItem(PACKING_KEY) || "null");
  } catch {
    return null;
  }
}

/* ==================== INITIALIZATION ==================== */

async function syncWithCloud(showToast = false) {
  try {
    const user = await getCloudUser();
    if (!user) return;
    const deleted = getDeletedIds();
    const [cloudItems, cloudOutfits] = await Promise.all([fetchCloudItems(), fetchCloudOutfits()]);

    if (Array.isArray(cloudItems)) {
      const localMap = new Map(state.items.map((i) => [i.id, i]));
      const toPush = [];
      for (const ci of cloudItems) {
        if (deleted.has(ci.id)) {
          deleteCloudItem(ci.id).catch(() => {});
          continue;
        }
        const loc = localMap.get(ci.id);
        if (!loc || (ci.updatedAt || ci.createdAt || 0) >= (loc.updatedAt || loc.createdAt || 0)) {
          localMap.set(ci.id, ci);
        } else if (!loc.isDemo) {
          toPush.push(loc);
        }
      }
      const cloudIds = new Set(cloudItems.map((i) => i.id));
      for (const loc of localMap.values()) {
        if (!loc.isDemo && !cloudIds.has(loc.id)) toPush.push(loc);
      }
      const merged = [...localMap.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      state.items = merged;
      await saveItemsBulk(merged).catch(() => {});
      if (toPush.length) await upsertCloudItemsBulk(toPush).catch(() => {});
    }

    if (Array.isArray(cloudOutfits)) {
      const outfitMap = new Map(state.outfits.map((o) => [o.id, o]));
      const outfitsToPush = [];
      for (const co of cloudOutfits) {
        if (deleted.has(co.id)) {
          deleteCloudOutfit(co.id).catch(() => {});
          continue;
        }
        const loc = outfitMap.get(co.id);
        if (!loc || (co.updatedAt || co.createdAt || 0) >= (loc.updatedAt || loc.createdAt || 0)) {
          outfitMap.set(co.id, co);
        } else {
          outfitsToPush.push(loc);
        }
      }
      const cloudOutfitIds = new Set(cloudOutfits.map((o) => o.id));
      for (const loc of outfitMap.values()) {
        if (!cloudOutfitIds.has(loc.id)) outfitsToPush.push(loc);
      }
      const mergedOutfits = [...outfitMap.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      state.outfits = mergedOutfits;
      for (const o of mergedOutfits) {
        await saveOutfit(o).catch(() => {});
      }
      if (outfitsToPush.length) await upsertCloudOutfitsBulk(outfitsToPush).catch(() => {});
    }

    renderAll();
    if (showToast) toast("Synced with cloud!");
  } catch (err) {
    if (showToast) toast(`Cloud sync failed: ${err.message}`);
  }
}

async function refreshCloudAuthUI() {
  const configured = Boolean(state.settings.supabaseUrl && state.settings.supabaseKey);
  const authBtn = $("openAuthBtn");
  if (!configured) {
    $("cloudAuthLoggedOut").hidden = true;
    $("cloudAuthLoggedIn").hidden = true;
    if (authBtn) authBtn.hidden = true;
    return;
  }
  await initCloud(state.settings.supabaseUrl, state.settings.supabaseKey);
  const user = await getCloudUser();
  $("cloudAuthLoggedOut").hidden = Boolean(user);
  $("cloudAuthLoggedIn").hidden = !user;
  if (user) {
    $("cloudUserEmail").textContent = user.email || "Signed in";
    if (authBtn) {
      authBtn.textContent = (user.email || "Account").split("@")[0];
      authBtn.title = `Signed in as ${user.email}`;
    }
  } else if (authBtn) {
    authBtn.textContent = "Sign In";
    authBtn.title = "Sign in to sync your wardrobe";
  }
}

async function init() {
  bindEvents();
  updateAiIndicators();

  try {
    state.items = await getAllItems();
    state.outfits = await getAllOutfits();

    if (!state.settings.initialized && state.items.length === 0) {
      const demo = createDemoItems();
      await saveItemsBulk(demo);
      state.items = await getAllItems();
      state.settings = saveSettings({ initialized: true });
    }
  } catch (err) {
    console.warn("IndexedDB fallback:", err);
    if (state.items.length === 0) {
      state.items = createDemoItems();
    }
    toast("Storage unavailable — running in temporary session mode.");
  }

  renderAll();
  checkServerAiStatus();
  if (state.weather && Date.now() - (state.weather.fetchedAt || 0) > 30 * 60 * 1000) {
    fetchForecast(state.weather.lat, state.weather.lon, state.weather.city)
      .then((w) => {
        state.weather = w;
        renderWeatherWidget(false);
      })
      .catch(() => {});
  }
  if (state.settings.supabaseUrl && state.settings.supabaseKey) {
    initCloud(state.settings.supabaseUrl, state.settings.supabaseKey).then(async () => {
      await refreshCloudAuthUI();
      await syncWithCloud(false);
    });
  }
}

function renderAll() {
  renderHeroStats();
  renderDemoBanner();
  renderColorFilterOptions();
  renderCategoryPills();
  renderCatalog();
  renderOutfitBuilder();
  renderSavedOutfits();
  restoreSavedPackingList();
  renderWeatherWidget();
  renderInsights();
}

const WEATHER_SVGS = {
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  partly: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.95 12.65a4 4 0 0 0-5.92-4.13"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/></svg>`,
  cloud: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>`,
  rain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.9A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.24"/><path d="M8 19v2M12 17v4M16 19v2"/></svg>`,
  snow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.9A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.24"/><path d="M8 19h.01M12 21h.01M16 19h.01"/></svg>`,
  storm: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16.3A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.97"/><path d="m13 12-3 5h4l-3 5"/></svg>`,
};

function fmtTemp(c) {
  if (state.weatherUnit === "F") return `${Math.round((c * 9) / 5 + 32)}°F`;
  return `${Math.round(c)}°C`;
}

function renderWeatherWidget(reshuffle = false) {
  const w = state.weather;
  if (!w) {
    $("weatherHeading").textContent = "What to Wear Today";
    $("weatherSubtitle").textContent = "Enter your city or click Locate me for a weather-matched outfit from your catalog.";
    $("weatherUnitBtn").hidden = true;
    $("weatherOutfitSide").hidden = true;
    return;
  }
  const profile = getWeatherSeasonProfile(w.tempC, w.rainy, w.precipProb);
  $("weatherIcon").innerHTML = WEATHER_SVGS[w.icon] || WEATHER_SVGS.partly;
  $("weatherHeading").textContent = `${w.city} · ${fmtTemp(w.tempC)} · ${w.condition}`;
  $("weatherUnitBtn").hidden = false;
  $("weatherUnitBtn").textContent = state.weatherUnit === "C" ? "°C" : "°F";
  $("weatherSubtitle").textContent = `Feels ${fmtTemp(w.feelsLikeC)} · ${w.precipProb}% rain · ${profile.tip}`;
  if ($("weatherCityInput") && !$("weatherCityInput").value) {
    $("weatherCityInput").value = w.city;
  }

  if (reshuffle || !state.weatherOutfit.length) {
    state.weatherOutfit = pickWeatherOutfit(state.items, w);
  } else {
    state.weatherOutfit = state.weatherOutfit.filter((p) => state.items.some((i) => i.id === p.id));
  }

  const side = $("weatherOutfitSide");
  if (!state.weatherOutfit.length) {
    side.hidden = true;
    return;
  }
  side.hidden = false;
  $("weatherOutfitThumbs").innerHTML = state.weatherOutfit
    .slice(0, 5)
    .map(
      (i) =>
        `<button type="button" class="weather-thumb" data-open-weather-id="${escapeHtml(i.id)}" title="${escapeHtml(i.name)}"><img src="${escapeHtml(i.image)}" alt="${escapeHtml(i.name)}" /></button>`
    )
    .join("");
  $("weatherOutfitThumbs").querySelectorAll("[data-open-weather-id]").forEach((btn) => {
    btn.addEventListener("click", () => openItemDrawer(btn.dataset.openWeatherId));
  });
}

function renderPackingList(tripName, itemIds, packedIds = []) {
  const grid = $("packingListGrid");
  if (!grid) return;
  const packedSet = new Set(packedIds);
  const items = itemIds.map((id) => state.items.find((i) => i.id === id)).filter(Boolean);
  if (!items.length) {
    grid.innerHTML = `<p style="color:var(--ink-muted)">Add clothes to your catalog to generate a packing list.</p>`;
    return;
  }
  const heading = tripName ? `<div style="grid-column:1/-1;margin-bottom:4px"><strong>${escapeHtml(tripName)}</strong> · <span style="color:var(--ink-muted)">${packedSet.size} of ${items.length} packed</span></div>` : "";
  grid.innerHTML = heading + items.map((item) => `
    <label class="packing-item ${packedSet.has(item.id) ? "is-packed" : ""}" data-pack-id="${escapeHtml(item.id)}">
      <input type="checkbox" ${packedSet.has(item.id) ? "checked" : ""} />
      <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" />
      <div>
        <strong style="display:block;font-size:13px">${escapeHtml(item.name)}</strong>
        <span style="font-size:11.5px;color:var(--ink-muted)">${escapeHtml(item.category)} · ${escapeHtml(item.colorName || "")}</span>
      </div>
    </label>
  `).join("");
  grid.querySelectorAll(".packing-item input[type='checkbox']").forEach((cb) => {
    cb.addEventListener("change", () => {
      const id = cb.closest(".packing-item").dataset.packId;
      cb.closest(".packing-item").classList.toggle("is-packed", cb.checked);
      const cur = loadPackingState() || { tripName, days: Number($("packingDaysInput").value) || 4, vibe: $("packingVibeSelect").value, itemIds, packedIds: [] };
      const set = new Set(cur.packedIds || []);
      if (cb.checked) set.add(id); else set.delete(id);
      cur.packedIds = [...set];
      savePackingState(cur);
      const countEl = grid.querySelector("span");
      if (countEl && countEl.textContent.includes("of")) {
        countEl.textContent = `${set.size} of ${items.length} packed`;
      }
    });
  });
}

function restoreSavedPackingList() {
  const savedPack = loadPackingState();
  if (savedPack && Array.isArray(savedPack.itemIds)) {
    if (savedPack.tripName && $("packingTripInput")) $("packingTripInput").value = savedPack.tripName;
    if (savedPack.days && $("packingDaysInput")) $("packingDaysInput").value = savedPack.days;
    if (savedPack.vibe && $("packingVibeSelect")) $("packingVibeSelect").value = savedPack.vibe;
    renderPackingList(savedPack.tripName, savedPack.itemIds, savedPack.packedIds || []);
  }
}

/* ==================== CATALOG RENDERING ==================== */

function getFilteredItems() {
  const { search, category, season, color, favoritesOnly, sort } = state.filters;
  const q = search.trim().toLowerCase();

  let list = state.items.filter((item) => {
    if (category !== "All" && item.category !== category) return false;
    if (season !== "all" && item.season !== season) return false;
    if (color !== "all" && item.colorName !== color) return false;
    if (favoritesOnly && !item.favorite) return false;
    if (q) {
      const haystack = [
        item.name,
        item.category,
        item.subcategory,
        item.colorName,
        item.fabric,
        item.pattern,
        item.brand,
        item.season,
        item.formality,
        item.notes,
        ...(item.tags || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  switch (sort) {
    case "name":
      list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
      break;
    case "category":
      list.sort((a, b) => (a.category || "").localeCompare(b.category || "") || (a.name || "").localeCompare(b.name || ""));
      break;
    case "mostWorn":
      list.sort((a, b) => (b.wearCount || 0) - (a.wearCount || 0));
      break;
    case "color":
      list.sort((a, b) => (a.colorName || "").localeCompare(b.colorName || ""));
      break;
    default:
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  return list;
}

function renderHeroStats() {
  const total = state.items.length;
  const totalWears = state.items.reduce((sum, i) => sum + (Number(i.wearCount) || 0), 0);
  const saved = state.items.filter((i) => i.favorite).length;

  $("heroStats").innerHTML = `
    <div class="hero-stat">
      <span class="hero-stat-val">${total}</span>
      <span class="hero-stat-label">Pieces</span>
    </div>
    <div class="hero-stat">
      <span class="hero-stat-val">${saved}</span>
      <span class="hero-stat-label">Saved</span>
    </div>
    <div class="hero-stat">
      <span class="hero-stat-val">${totalWears}</span>
      <span class="hero-stat-label">Total Wears</span>
    </div>
  `;
}

function renderDemoBanner() {
  const hasDemo = state.items.some((i) => i.isDemo);
  $("demoBanner").hidden = !hasDemo;
}

function renderColorFilterOptions() {
  const select = $("colorFilter");
  const current = state.filters.color;
  const colors = [...new Set(state.items.map((i) => i.colorName).filter(Boolean))].sort();
  select.innerHTML = `<option value="all">All colors</option>` + colors
    .map((c) => `<option value="${escapeHtml(c)}" ${c === current ? "selected" : ""}>${escapeHtml(c)}</option>`)
    .join("");
}

function renderCategoryPills() {
  const bar = $("categoryBar");
  const counts = { All: state.items.length };
  for (const item of state.items) {
    counts[item.category] = (counts[item.category] || 0) + 1;
  }

  bar.innerHTML = CATEGORIES.map((cat) => {
    const active = state.filters.category === cat ? "is-active" : "";
    const count = counts[cat] || 0;
    return `
      <button class="cat-pill ${active}" data-cat="${escapeHtml(cat)}" role="tab" aria-selected="${cat === state.filters.category}">
        <span>${escapeHtml(cat)}</span>
        <span class="pill-count">${count}</span>
      </button>
    `;
  }).join("");

  bar.querySelectorAll(".cat-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filters.category = btn.dataset.cat;
      renderCategoryPills();
      renderCatalog();
    });
  });
}

function renderCatalog() {
  const container = $("catalogContainer");
  const empty = $("emptyState");
  const filterStatus = $("filterStatus");
  const items = getFilteredItems();

  const hasActiveFilter =
    Boolean(state.filters.search.trim()) ||
    state.filters.category !== "All" ||
    state.filters.season !== "all" ||
    state.filters.color !== "all" ||
    state.filters.favoritesOnly;

  filterStatus.hidden = !hasActiveFilter;
  if (hasActiveFilter) {
    $("filterStatusText").textContent = `Showing ${items.length} of ${state.items.length} pieces`;
  }

  if (items.length === 0) {
    container.innerHTML = "";
    container.hidden = true;
    empty.hidden = false;
    $("emptyResetBtn").hidden = !hasActiveFilter;
    $("emptyStateTitle").textContent =
      state.items.length === 0 ? "Your wardrobe catalog is empty" : "No pieces match your filters";
    $("emptyStateDesc").textContent =
      state.items.length === 0
        ? "Upload photos or videos of your clothes to automatically generate your full catalog."
        : "Try adjusting your search or clearing active filters.";
    $("restoreDemoBtn").hidden = state.items.length > 0;
    return;
  }

  container.hidden = false;
  empty.hidden = true;
  container.className = state.layout === "grid" ? "catalog-grid" : "catalog-list";

  if (state.layout === "grid") {
    container.innerHTML = items.map(renderCardHtml).join("");
  } else {
    container.innerHTML = items.map(renderRowHtml).join("");
  }

  container.querySelectorAll("[data-item-id]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest(".card-fav-btn")) return;
      openItemDrawer(el.dataset.itemId);
    });
  });

  container.querySelectorAll(".card-fav-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await toggleFavorite(btn.dataset.favId);
    });
  });
}

function renderCardHtml(item) {
  const tags = (item.tags || []).slice(0, 2);
  const videoBadge =
    item.sourceType === "video"
      ? `<span class="mini-badge is-video">Video${item.sourceTimestamp ? ` · ${escapeHtml(item.sourceTimestamp)}` : ""}</span>`
      : "";
  const aiBadge = item.aiAnalyzed ? `<span class="mini-badge">AI</span>` : "";

  return `
    <article class="garment-card" data-item-id="${escapeHtml(item.id)}">
      <div class="garment-media">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" loading="lazy" />
        <div class="card-badge-top-left">${videoBadge}${aiBadge}</div>
        <button class="card-fav-btn ${item.favorite ? "is-active" : ""}" data-fav-id="${escapeHtml(item.id)}" aria-label="${item.favorite ? "Remove from saved" : "Save item"}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 20.5s-7.5-4.7-9.2-9.2C1.6 8 3.6 4.8 7 4.8c2 0 3.5 1.1 5 2.8 1.5-1.7 3-2.8 5-2.8 3.4 0 5.4 3.2 4.2 6.5-1.7 4.5-9.2 9.2-9.2 9.2Z" />
          </svg>
        </button>
      </div>
      <div class="garment-info">
        <div class="garment-title-row">
          <h3 class="garment-title">${escapeHtml(item.name)}</h3>
          <span class="swatch-dot" style="background:${escapeHtml(item.colorHex || "#ccc")}" title="${escapeHtml(item.colorName || "")}"></span>
        </div>
        <div class="garment-meta">
          <span>${escapeHtml(item.category)}${item.brand ? ` · ${escapeHtml(item.brand)}` : ""}</span>
          <span>${item.wearCount || 0}× worn</span>
        </div>
        <div class="garment-tags-row">
          <span class="tag-chip">${escapeHtml(item.season || "All-Season")}</span>
          ${tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join("")}
        </div>
      </div>
    </article>
  `;
}

function renderRowHtml(item) {
  return `
    <div class="garment-row" data-item-id="${escapeHtml(item.id)}">
      <img class="row-thumb" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" loading="lazy" />
      <div>
        <div class="row-name">${escapeHtml(item.name)}</div>
        <div class="row-sub">${escapeHtml(item.subcategory || item.category)}${item.brand ? ` · ${escapeHtml(item.brand)}` : ""}</div>
      </div>
      <span class="row-hide-sm">${escapeHtml(item.category)}</span>
      <span class="row-color"><span class="swatch-dot" style="background:${escapeHtml(item.colorHex || "#ccc")}"></span>${escapeHtml(item.colorName || "—")}</span>
      <span class="row-hide-sm">${escapeHtml(item.season || "All-Season")}</span>
      <span class="row-hide-sm">${item.wearCount || 0}×</span>
      <button class="card-fav-btn ${item.favorite ? "is-active" : ""}" style="position:static" data-fav-id="${escapeHtml(item.id)}" aria-label="Toggle favorite">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 20.5s-7.5-4.7-9.2-9.2C1.6 8 3.6 4.8 7 4.8c2 0 3.5 1.1 5 2.8 1.5-1.7 3-2.8 5-2.8 3.4 0 5.4 3.2 4.2 6.5-1.7 4.5-9.2 9.2-9.2 9.2Z" />
        </svg>
      </button>
    </div>
  `;
}

/* ==================== UPLOAD & PROCESSING PIPELINE ==================== */

function showUploadStep(step) {
  $("uploadStepSelect").hidden = step !== "select";
  $("uploadStepProcessing").hidden = step !== "processing";
  $("uploadStepReview").hidden = step !== "review";
  $("commitStagedBtn").hidden = step !== "review";
}

function openUploadFlow(append = false) {
  if (!append) {
    state.staged = [];
  }
  showUploadStep(state.staged.length > 0 && append ? "review" : "select");
  updateAiIndicators();
  openModal("uploadModal");
}

async function handleIncomingFiles(fileList) {
  const files = Array.from(fileList || []).filter(
    (f) => f.type.startsWith("image/") || f.type.startsWith("video/")
  );

  if (files.length === 0) {
    toast("Please choose image or video files.");
    return;
  }

  openModal("uploadModal");
  showUploadStep("processing");

  const maxFrames = Number($("videoFrameCount").value) || 10;
  const skipDuplicates = $("skipDuplicateFrames").checked;
  const progressBar = $("processingProgressBar");
  const progressText = $("processingProgressText");
  const procTitle = $("processingTitle");
  const procSub = $("processingSubtitle");

  const setProgress = (pct, title, sub) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    progressBar.style.width = `${clamped}%`;
    progressText.textContent = `${clamped}%`;
    if (title) procTitle.textContent = title;
    if (sub) procSub.textContent = sub;
  };

  const candidates = [];

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const basePct = (i / files.length) * 48;

      if (file.type.startsWith("video/")) {
        setProgress(basePct, `Scanning video: ${file.name}`, "Extracting crisp unique keyframes...");
        const frames = await extractVideoKeyframes(file, maxFrames, skipDuplicates, (fp) => {
          setProgress(basePct + fp * (48 / files.length));
        });
        frames.forEach((f, idx) => {
          candidates.push({
            dataUrl: f.dataUrl,
            fileName: file.name,
            sourceType: "video",
            sourceTimestamp: f.timestamp,
            indexLabel: idx + 1,
          });
        });
      } else {
        setProgress(basePct, `Preparing photo: ${file.name}`, "Optimizing image for catalog...");
        const dataUrl = await fileToResizedDataUrl(file);
        candidates.push({
          dataUrl,
          fileName: file.name,
          sourceType: "photo",
          sourceTimestamp: null,
          indexLabel: i + 1,
        });
      }
    }

    if (candidates.length === 0) {
      toast("No usable frames found. Try another photo or video.");
      showUploadStep("select");
      return;
    }

    const aiLabel = isAiEnabled() ? "with Gemini AI Vision..." : "detecting colors, patterns & categories...";
    const cleanBg = $("autoCleanBgCheck")?.checked;
    const authToken = await getAccessToken().catch(() => null);
    const newlyStaged = [];

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      setProgress(
        50 + ((i + 1) / candidates.length) * 50,
        `Cataloging piece ${i + 1} of ${candidates.length}`,
        aiLabel
      );
      const imgData = cleanBg ? await cleanStudioBackground(c.dataUrl) : c.dataUrl;
      const analyzed = await analyzeGarmentImage({
        dataUrl: imgData,
        fileName: c.fileName,
        sourceType: c.sourceType,
        sourceTimestamp: c.sourceTimestamp,
        settings: state.settings,
        indexLabel: c.indexLabel,
        authToken,
      });
      if (cleanBg && imgData !== c.dataUrl) {
        analyzed.originalImage = c.dataUrl;
      }
      newlyStaged.push(analyzed);
    }

    state.staged = [...state.staged, ...newlyStaged];
    renderStagedReview();
    showUploadStep("review");
  } catch (err) {
    console.error("Media processing error:", err);
    toast(`Error processing file: ${err.message || "Unsupported format"}`);
    showUploadStep(state.staged.length ? "review" : "select");
  }
}

function renderStagedReview() {
  const list = $("stagedList");
  const selectedCount = state.staged.filter((s) => s.selected).length;
  $("reviewCountLabel").textContent = `${selectedCount} of ${state.staged.length} items selected`;
  $("commitStagedBtn").textContent =
    selectedCount > 0 ? `Add ${selectedCount} to Catalog` : "Select items to add";
  $("commitStagedBtn").disabled = selectedCount === 0;

  list.innerHTML = state.staged
    .map(
      (item, idx) => `
      <div class="staged-card ${item.selected ? "is-selected" : ""}" data-staged-idx="${idx}">
        <div class="staged-media">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" />
          <input type="checkbox" class="staged-check" data-idx="${idx}" ${item.selected ? "checked" : ""} aria-label="Include item" />
          <span class="staged-source-badge">
            ${item.sourceType === "video" ? `Video ${escapeHtml(item.sourceTimestamp || "")}` : "Photo"}${item.aiAnalyzed ? " · AI" : ""}
          </span>
        </div>
        <div class="staged-fields">
          <input type="text" class="staged-name-input" data-idx="${idx}" value="${escapeHtml(item.name)}" aria-label="Item name" />
          <select class="staged-cat-select" data-idx="${idx}" aria-label="Category">
            ${CATEGORIES.filter((c) => c !== "All")
              .map((c) => `<option value="${c}" ${item.category === c ? "selected" : ""}>${c}</option>`)
              .join("")}
          </select>
          <div class="staged-color-row">
            <span class="swatch-dot" style="background:${escapeHtml(item.colorHex)};margin-top:0"></span>
            <span>${escapeHtml(item.colorName)} · ${escapeHtml(item.pattern)}</span>
          </div>
        </div>
      </div>
    `
    )
    .join("");

  list.querySelectorAll(".staged-check").forEach((cb) => {
    cb.addEventListener("change", () => {
      const idx = Number(cb.dataset.idx);
      state.staged[idx].selected = cb.checked;
      cb.closest(".staged-card").classList.toggle("is-selected", cb.checked);
      updateStagedCount();
    });
  });

  list.querySelectorAll(".staged-name-input").forEach((inp) => {
    inp.addEventListener("input", () => {
      state.staged[Number(inp.dataset.idx)].name = inp.value;
    });
  });

  list.querySelectorAll(".staged-cat-select").forEach((sel) => {
    sel.addEventListener("change", () => {
      state.staged[Number(sel.dataset.idx)].category = sel.value;
    });
  });
}

function updateStagedCount() {
  const selectedCount = state.staged.filter((s) => s.selected).length;
  $("reviewCountLabel").textContent = `${selectedCount} of ${state.staged.length} items selected`;
  $("commitStagedBtn").textContent =
    selectedCount > 0 ? `Add ${selectedCount} to Catalog` : "Select items to add";
  $("commitStagedBtn").disabled = selectedCount === 0;
}

async function commitStagedItems() {
  const toAdd = state.staged
    .filter((s) => s.selected)
    .map(({ selected, ...rest }) => ({
      ...rest,
      name: (rest.name || "").trim() || `${rest.colorName} ${rest.category}`,
    }));

  if (!toAdd.length) return;

  try {
    await saveItemsBulk(toAdd);
  } catch (err) {
    console.warn("Save bulk fallback:", err);
  }
  upsertCloudItemsBulk(toAdd).catch(() => {});
  state.items = [...toAdd, ...state.items].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  state.staged = [];
  closeModal("uploadModal");
  renderAll();
  toast(`Added ${toAdd.length} ${toAdd.length === 1 ? "piece" : "pieces"} to your catalog!`);
}

/* ==================== ITEM DETAIL DRAWER ==================== */

function openItemDrawer(id) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;

  state.activeItemId = id;
  $("drawerTitle").textContent = item.category;
  $("drawerImage").src = item.image;
  $("drawerFavBtn").classList.toggle("is-active", Boolean(item.favorite));
  $("drawerWearCount").textContent = item.wearCount || 0;
  $("restoreBgDrawerBtn").hidden = !item.originalImage;

  const badges = [];
  if (item.sourceType === "video") {
    badges.push(`<span class="mini-badge is-video">Video${item.sourceTimestamp ? ` · ${escapeHtml(item.sourceTimestamp)}` : ""}</span>`);
  }
  if (item.aiAnalyzed) badges.push(`<span class="mini-badge">AI Cataloged</span>`);
  if (item.isDemo) badges.push(`<span class="mini-badge">Sample</span>`);
  $("drawerImageBadges").innerHTML = badges.join("");

  $("editName").value = item.name || "";
  $("editCategory").value = item.category || "Tops";
  $("editSubcategory").value = item.subcategory || "";
  $("editColorHex").value = /^#[0-9a-f]{6}$/i.test(item.colorHex || "") ? item.colorHex : "#b8b0a4";
  $("editColorName").value = item.colorName || "";
  $("editSeason").value = item.season || "All-Season";
  $("editFabric").value = item.fabric || "";
  $("editPattern").value = item.pattern || "Solid";
  $("editFormality").value = item.formality || "Smart Casual";
  $("editBrand").value = item.brand || "";
  $("editSize").value = item.size || "";
  $("editPrice").value = item.price !== "" && item.price !== undefined ? item.price : "";
  $("editTags").value = (item.tags || []).join(", ");
  $("editNotes").value = item.notes || "";

  openModal("itemDrawer");
}

async function saveDrawerChanges(e) {
  e.preventDefault();
  const idx = state.items.findIndex((i) => i.id === state.activeItemId);
  if (idx === -1) return;

  const updated = {
    ...state.items[idx],
    name: $("editName").value.trim() || state.items[idx].name,
    category: $("editCategory").value,
    subcategory: $("editSubcategory").value.trim(),
    colorHex: $("editColorHex").value,
    colorName: $("editColorName").value.trim() || state.items[idx].colorName,
    season: $("editSeason").value,
    fabric: $("editFabric").value.trim(),
    pattern: $("editPattern").value,
    formality: $("editFormality").value,
    brand: $("editBrand").value.trim(),
    size: $("editSize").value.trim(),
    price: $("editPrice").value ? Number($("editPrice").value) : "",
    tags: $("editTags")
      .value.split(",")
      .map((t) => t.trim())
      .filter(Boolean),
    notes: $("editNotes").value.trim(),
    updatedAt: Date.now(),
  };

  state.items[idx] = updated;
  try {
    await saveItem(updated);
  } catch {}
  upsertCloudItem(updated).catch(() => {});
  renderAll();
  closeModal("itemDrawer");
  toast("Garment updated.");
}

async function toggleFavorite(id) {
  const idx = state.items.findIndex((i) => i.id === id);
  if (idx === -1) return;
  const updated = { ...state.items[idx], favorite: !state.items[idx].favorite, updatedAt: Date.now() };
  state.items[idx] = updated;
  try {
    await saveItem(updated);
  } catch {}
  upsertCloudItem(updated).catch(() => {});
  if (state.activeItemId === id) {
    $("drawerFavBtn").classList.toggle("is-active", updated.favorite);
  }
  renderHeroStats();
  renderCatalog();
}

/* ==================== OUTFIT STUDIO ==================== */

function renderOutfitBuilder() {
  const slotsEl = $("outfitSlots");
  slotsEl.innerHTML = OUTFIT_SLOTS.map(({ key, label }) => {
    const itemId = state.outfitDraft[key];
    const item = itemId ? state.items.find((i) => i.id === itemId) : null;
    if (item) {
      return `
        <div class="outfit-slot is-filled" data-slot="${key}">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" />
          <button type="button" class="slot-remove" data-clear-slot="${key}" aria-label="Remove ${label}">&times;</button>
          <span class="slot-caption">${escapeHtml(item.name)}</span>
        </div>
      `;
    }
    return `
      <div class="outfit-slot" data-slot="${key}">
        <span class="slot-label">${escapeHtml(label)}</span>
      </div>
    `;
  }).join("");

  slotsEl.querySelectorAll("[data-clear-slot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.outfitDraft[btn.dataset.clearSlot] = null;
      renderOutfitBuilder();
    });
  });

  const picker = $("outfitPickerGrid");
  const filtered =
    state.pickerCategory === "all"
      ? state.items
      : state.items.filter((i) => i.category === state.pickerCategory);

  const activeIds = new Set(Object.values(state.outfitDraft).filter(Boolean));
  picker.innerHTML = filtered
    .map(
      (item) => `
      <button type="button" class="picker-item ${activeIds.has(item.id) ? "is-selected" : ""}" data-pick-id="${escapeHtml(item.id)}">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" loading="lazy" />
        <span>${escapeHtml(item.name)}</span>
      </button>
    `
    )
    .join("");

  picker.querySelectorAll("[data-pick-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = state.items.find((i) => i.id === btn.dataset.pickId);
      if (!item) return;
      const slotKey = OUTFIT_SLOTS.some((s) => s.key === item.category) ? item.category : "Accessories";
      state.outfitDraft[slotKey] = state.outfitDraft[slotKey] === item.id ? null : item.id;
      renderOutfitBuilder();
    });
  });
}

function suggestRandomOutfit() {
  if (state.items.length === 0) {
    toast("Add some clothes first to generate outfits.");
    return;
  }
  const pickOne = (cat) => {
    const pool = state.items.filter((i) => i.category === cat);
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)].id;
  };

  const useDress = Math.random() < 0.25 && state.items.some((i) => i.category === "Dresses");
  state.outfitDraft = {
    Outerwear: Math.random() < 0.75 ? pickOne("Outerwear") : null,
    Tops: useDress ? null : pickOne("Tops"),
    Bottoms: useDress ? null : pickOne("Bottoms"),
    Dresses: useDress ? pickOne("Dresses") : null,
    Footwear: pickOne("Footwear"),
    Accessories: pickOne("Accessories"),
  };

  const titles = ["Effortless Edit", "Clean Silhouette", "Weekend Uniform", "Studio Classic", "Modern Neutral", "City Walk"];
  $("outfitNameInput").value = titles[Math.floor(Math.random() * titles.length)];
  renderOutfitBuilder();
  toast("Suggested a fresh outfit combination.");
}

async function handleSaveOutfit() {
  const itemIds = Object.values(state.outfitDraft).filter(Boolean);
  if (itemIds.length < 2) {
    toast("Pick at least 2 pieces to save an outfit.");
    return;
  }

  const outfit = {
    id: generateId("outfit"),
    name: $("outfitNameInput").value.trim() || "Untitled Outfit",
    occasion: $("outfitOccasionSelect").value,
    itemIds,
    createdAt: Date.now(),
  };

  try {
    await saveOutfit(outfit);
  } catch {}
  upsertCloudOutfit(outfit).catch(() => {});
  state.outfits.unshift(outfit);
  renderSavedOutfits();
  toast(`Saved outfit "${outfit.name}".`);
}

function renderSavedOutfits() {
  $("savedOutfitsCount").textContent = state.outfits.length;
  const grid = $("savedOutfitsGrid");

  if (!state.outfits.length) {
    grid.innerHTML = `<p style="color:var(--ink-muted)">No saved outfits yet. Pick pieces above or click <strong>Suggest Outfit</strong>.</p>`;
    return;
  }

  grid.innerHTML = state.outfits
    .map((o) => {
      const thumbs = o.itemIds
        .map((id) => state.items.find((i) => i.id === id))
        .filter(Boolean)
        .slice(0, 6);
      return `
        <article class="saved-outfit-card">
          <div class="outfit-collage">
            ${thumbs.map((i) => `<img src="${escapeHtml(i.image)}" alt="${escapeHtml(i.name)}" />`).join("")}
          </div>
          <div class="saved-outfit-meta">
            <div>
              <strong>${escapeHtml(o.name)}</strong>
              <div><span>${escapeHtml(o.occasion)} · ${thumbs.length} pieces</span></div>
            </div>
            <button type="button" class="btn btn-danger-ghost btn-sm" data-del-outfit="${escapeHtml(o.id)}">Remove</button>
          </div>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll("[data-del-outfit]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.delOutfit;
      state.outfits = state.outfits.filter((o) => o.id !== id);
      markDeleted(id);
      try {
        await deleteOutfitById(id);
      } catch {}
      deleteCloudOutfit(id).catch(() => {});
      renderSavedOutfits();
      toast("Outfit removed.");
    });
  });
}

/* ==================== INSIGHTS VIEW ==================== */

function renderInsights() {
  const total = state.items.length;
  const totalValue = state.items.reduce((s, i) => s + (Number(i.price) || 0), 0);
  const totalWears = state.items.reduce((s, i) => s + (Number(i.wearCount) || 0), 0);
  const videoCount = state.items.filter((i) => i.sourceType === "video").length;

  $("insightsKpis").innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Total Pieces</div>
      <div class="kpi-value">${total}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Est. Wardrobe Value</div>
      <div class="kpi-value">$${totalValue.toLocaleString()}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Wears Logged</div>
      <div class="kpi-value">${totalWears}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">From Videos</div>
      <div class="kpi-value">${videoCount}</div>
    </div>
  `;

  // Category chart
  const catCounts = {};
  for (const item of state.items) {
    catCounts[item.category] = (catCounts[item.category] || 0) + 1;
  }
  const catEntries = Object.entries(catCounts).sort((a, b) => b[1] - a[1]);
  const maxCat = catEntries[0]?.[1] || 1;
  $("categoryChart").innerHTML = catEntries.length
    ? catEntries
        .map(
          ([label, val]) => `
        <div class="bar-row">
          <span>${escapeHtml(label)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${(val / maxCat) * 100}%"></div></div>
          <span class="bar-val">${val}</span>
        </div>
      `
        )
        .join("")
    : `<p style="color:var(--ink-muted)">No items yet.</p>`;

  // Color palette
  const colorMap = new Map();
  for (const item of state.items) {
    const key = item.colorName || "Other";
    const existing = colorMap.get(key) || { count: 0, hex: item.colorHex || "#ccc" };
    existing.count++;
    colorMap.set(key, existing);
  }
  $("colorPaletteChart").innerHTML = [...colorMap.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .map(
      ([name, info]) => `
      <span class="palette-chip">
        <span class="swatch-dot" style="background:${escapeHtml(info.hex)}"></span>
        <span>${escapeHtml(name)}</span>
        <strong style="color:var(--ink-muted)">${info.count}</strong>
      </span>
    `
    )
    .join("");

  // Season chart
  const seasonCounts = {};
  for (const item of state.items) {
    const s = item.season || "All-Season";
    seasonCounts[s] = (seasonCounts[s] || 0) + 1;
  }
  const seasonEntries = Object.entries(seasonCounts).sort((a, b) => b[1] - a[1]);
  const maxSeason = seasonEntries[0]?.[1] || 1;
  $("seasonChart").innerHTML = seasonEntries
    .map(
      ([label, val]) => `
      <div class="bar-row">
        <span>${escapeHtml(label)}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${(val / maxSeason) * 100}%;background:var(--sage)"></div></div>
        <span class="bar-val">${val}</span>
      </div>
    `
    )
    .join("");

  // Most worn
  const topWorn = [...state.items].sort((a, b) => (b.wearCount || 0) - (a.wearCount || 0)).slice(0, 5);
  $("mostWornList").innerHTML = topWorn.length
    ? topWorn
        .map(
          (i) => `
        <div class="top-worn-row" data-open-id="${escapeHtml(i.id)}">
          <img src="${escapeHtml(i.image)}" alt="${escapeHtml(i.name)}" />
          <div class="top-worn-info">
            <strong>${escapeHtml(i.name)}</strong>
            <span>${escapeHtml(i.category)} · ${escapeHtml(i.colorName || "")}</span>
          </div>
          <span class="wear-pill">${i.wearCount || 0}×</span>
        </div>
      `
        )
        .join("")
    : `<p style="color:var(--ink-muted)">Log wears on any garment to see favorites here.</p>`;

  $("mostWornList").querySelectorAll("[data-open-id]").forEach((row) => {
    row.addEventListener("click", () => openItemDrawer(row.dataset.openId));
  });
}

/* ==================== EXPORT / IMPORT ==================== */

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportCsv() {
  const cols = ["Name", "Category", "Subcategory", "Color", "Fabric", "Pattern", "Season", "Formality", "Brand", "Size", "Price", "WearCount", "Tags", "Notes"];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = state.items.map((i) => [
    i.name, i.category, i.subcategory, i.colorName, i.fabric, i.pattern, i.season, i.formality,
    i.brand, i.size, i.price, i.wearCount || 0, (i.tags || []).join("; "), i.notes,
  ].map(esc).join(","));
  downloadFile("vestra-wardrobe-catalog.csv", [cols.join(","), ...rows].join("\n"), "text/csv;charset=utf-8;");
  toast("Exported catalog CSV.");
}

function exportJson() {
  const payload = JSON.stringify({ app: "Vestra", exportedAt: new Date().toISOString(), items: state.items, outfits: state.outfits }, null, 2);
  downloadFile("vestra-wardrobe-backup.json", payload, "application/json");
  toast("Downloaded JSON backup.");
}

async function importJson(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const items = Array.isArray(data.items) ? data.items : Array.isArray(data) ? data : [];
    if (!items.length) {
      toast("No catalog items found in JSON file.");
      return;
    }
    await saveItemsBulk(items);
    clearDeleted(items.map((i) => i.id));
    upsertCloudItemsBulk(items.filter((i) => !i.isDemo)).catch(() => {});
    state.items = await getAllItems();
    renderAll();
    toast(`Imported ${items.length} pieces.`);
  } catch (err) {
    toast("Invalid JSON backup file.");
  }
}

/* ==================== EVENT BINDINGS ==================== */

function bindEvents() {
  // Brand link returns to Catalog tab
  $("brandLink").addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelector('.nav-tab[data-view="catalog"]')?.click();
  });

  // Weather-synced "What to Wear Today"
  $("weatherCityForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const city = $("weatherCityInput").value.trim();
    if (!city) return toast("Enter a city name.");
    const btn = $("weatherSearchBtn");
    btn.disabled = true;
    btn.textContent = "Loading...";
    try {
      const geo = await geocodeCity(city);
      const w = await fetchForecast(geo.lat, geo.lon, geo.city);
      state.weather = w;
      renderWeatherWidget(true);
      toast(`Updated forecast for ${w.city}!`);
    } catch (err) {
      toast(err.message || "Could not load weather.");
    } finally {
      btn.disabled = false;
      btn.textContent = "Get Forecast";
    }
  });
  $("weatherLocateBtn").addEventListener("click", () => {
    if (!navigator.geolocation) return toast("Geolocation not supported in this browser.");
    const btn = $("weatherLocateBtn");
    btn.disabled = true;
    btn.textContent = "Locating...";
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const city = await reverseGeocode(latitude, longitude);
          const w = await fetchForecast(latitude, longitude, city);
          state.weather = w;
          $("weatherCityInput").value = w.city;
          renderWeatherWidget(true);
          toast(`Forecast loaded for ${w.city}!`);
        } catch {
          toast("Could not load weather for your location.");
        } finally {
          btn.disabled = false;
          btn.textContent = "Locate me";
        }
      },
      () => {
        btn.disabled = false;
        btn.textContent = "Locate me";
        toast("Location permission denied — type your city instead.");
      },
      { timeout: 8000 }
    );
  });
  $("weatherUnitBtn").addEventListener("click", () => {
    state.weatherUnit = state.weatherUnit === "C" ? "F" : "C";
    renderWeatherWidget(false);
  });
  $("weatherShuffleBtn").addEventListener("click", () => {
    renderWeatherWidget(true);
    toast("Refreshed weather-matched outfit.");
  });
  $("weatherOpenOutfitsBtn").addEventListener("click", () => {
    if (!state.weatherOutfit.length) return;
    Object.keys(state.outfitDraft).forEach((k) => (state.outfitDraft[k] = null));
    for (const item of state.weatherOutfit) {
      const slot = OUTFIT_SLOTS.some((s) => s.key === item.category) ? item.category : "Accessories";
      state.outfitDraft[slot] = item.id;
    }
    if (state.weather) {
      $("outfitNameInput").value = `${state.weather.city} · ${fmtTemp(state.weather.tempC)}`;
    }
    document.querySelector('.nav-tab[data-view="outfits"]')?.click();
    toast("Loaded today's weather outfit into Outfits!");
  });

  // Navigation tabs
  document.querySelectorAll(".nav-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.view;
      state.view = target;
      document.querySelectorAll(".nav-tab").forEach((t) => {
        const active = t.dataset.view === target;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", active);
      });
      document.querySelectorAll(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${target}`));
      if (target === "insights") renderInsights();
      if (target === "outfits") {
        renderOutfitBuilder();
        renderSavedOutfits();
      }
    });
  });

  // Close modal / drawer buttons & backdrop click
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll(".modal-backdrop, .drawer-backdrop").forEach((bd) => {
    bd.addEventListener("click", (e) => {
      if (e.target === bd) closeModal(bd.id);
    });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      ["uploadModal", "itemDrawer", "settingsModal", "authModal"].forEach((id) => {
        if (!$(id).hidden) closeModal(id);
      });
    }
  });

  // Upload triggers
  ["openUploadBtn", "bannerUploadBtn", "emptyUploadBtn"].forEach((id) => {
    $(id).addEventListener("click", () => openUploadFlow(false));
  });
  $("chooseFilesBtn").addEventListener("click", () => $("fileUploadInput").click());
  $("takePhotoBtn").addEventListener("click", () => $("cameraInput").click());
  $("addMoreMediaBtn").addEventListener("click", () => showUploadStep("select"));
  $("fileUploadInput").addEventListener("change", (e) => {
    handleIncomingFiles(e.target.files);
    e.target.value = "";
  });
  $("cameraInput").addEventListener("change", (e) => {
    handleIncomingFiles(e.target.files);
    e.target.value = "";
  });

  // Drag & drop on quick strip and modal dropzone
  const wireDropzone = (el, clickOpens = false) => {
    if (clickOpens) {
      el.addEventListener("click", () => openUploadFlow(false));
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openUploadFlow(false);
        }
      });
    }
    ["dragenter", "dragover"].forEach((evt) =>
      el.addEventListener(evt, (e) => {
        e.preventDefault();
        el.classList.add("is-dragover");
      })
    );
    ["dragleave", "drop"].forEach((evt) =>
      el.addEventListener(evt, (e) => {
        e.preventDefault();
        el.classList.remove("is-dragover");
      })
    );
    el.addEventListener("drop", (e) => handleIncomingFiles(e.dataTransfer.files));
  };
  wireDropzone($("quickDropzone"), true);
  wireDropzone($("modalDropzone"), false);

  // Staged review controls
  $("selectAllStagedBtn").addEventListener("click", () => {
    state.staged.forEach((s) => (s.selected = true));
    renderStagedReview();
  });
  $("deselectAllStagedBtn").addEventListener("click", () => {
    state.staged.forEach((s) => (s.selected = false));
    renderStagedReview();
  });
  $("commitStagedBtn").addEventListener("click", commitStagedItems);

  // Search & Filters
  $("searchInput").addEventListener("input", (e) => {
    state.filters.search = e.target.value;
    $("searchClearBtn").hidden = !e.target.value;
    renderCatalog();
  });
  $("searchClearBtn").addEventListener("click", () => {
    $("searchInput").value = "";
    state.filters.search = "";
    $("searchClearBtn").hidden = true;
    renderCatalog();
  });
  $("seasonFilter").addEventListener("change", (e) => {
    state.filters.season = e.target.value;
    renderCatalog();
  });
  $("colorFilter").addEventListener("change", (e) => {
    state.filters.color = e.target.value;
    renderCatalog();
  });
  $("sortSelect").addEventListener("change", (e) => {
    state.filters.sort = e.target.value;
    renderCatalog();
  });
  $("favoritesOnlyBtn").addEventListener("click", (e) => {
    state.filters.favoritesOnly = !state.filters.favoritesOnly;
    e.currentTarget.classList.toggle("is-active", state.filters.favoritesOnly);
    e.currentTarget.setAttribute("aria-pressed", state.filters.favoritesOnly);
    renderCatalog();
  });

  const resetFilters = () => {
    state.filters = { search: "", category: "All", season: "all", color: "all", favoritesOnly: false, sort: "newest" };
    $("searchInput").value = "";
    $("searchClearBtn").hidden = true;
    $("seasonFilter").value = "all";
    $("colorFilter").value = "all";
    $("sortSelect").value = "newest";
    $("favoritesOnlyBtn").classList.remove("is-active");
    renderCategoryPills();
    renderCatalog();
  };
  $("resetFiltersBtn").addEventListener("click", resetFilters);
  $("emptyResetBtn").addEventListener("click", resetFilters);

  // Layout toggle
  document.querySelectorAll(".view-toggle-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.layout = btn.dataset.layout;
      document.querySelectorAll(".view-toggle-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderCatalog();
    });
  });

  // Demo controls
  $("clearDemoBtn").addEventListener("click", async () => {
    const remaining = state.items.filter((i) => !i.isDemo);
    for (const d of state.items.filter((i) => i.isDemo)) {
      try {
        await deleteItemById(d.id);
      } catch {}
    }
    state.items = remaining;
    renderAll();
    toast("Sample items cleared.");
  });
  const restoreDemo = async () => {
    const demo = createDemoItems();
    try {
      await saveItemsBulk(demo);
      state.items = await getAllItems();
    } catch {
      state.items = [...demo, ...state.items];
    }
    renderAll();
    toast("Loaded starter sample catalog.");
  };
  $("restoreDemoBtn").addEventListener("click", restoreDemo);

  // Drawer actions
  $("itemEditForm").addEventListener("submit", saveDrawerChanges);
  $("drawerFavBtn").addEventListener("click", () => state.activeItemId && toggleFavorite(state.activeItemId));

  let pendingScanField = "all";
  const triggerLabelScan = (field) => {
    pendingScanField = field;
    $("labelScanInput").click();
  };
  $("scanAllLabelBtn").addEventListener("click", () => triggerLabelScan("all"));
  document.querySelectorAll("[data-scan-field]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      triggerLabelScan(btn.dataset.scanField);
    });
  });
  $("labelScanInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    toast("Scanning label...");
    try {
      const dataUrl = await fileToResizedDataUrl(file, 1024, 0.88);
      const authToken = await getAccessToken().catch(() => null);
      const res = await scanLabelImage(dataUrl, state.settings, authToken);
      if (!res.ok || !res.data) {
        if (res.error) {
          toast(res.error);
        } else {
          toast("Add a Gemini API key in Settings (or GEMINI_API_KEY on Vercel) to read label text.");
        }
        return;
      }
      const d = res.data;
      let filled = 0;
      const apply = (id, val) => {
        if (val && String(val).trim()) {
          $(id).value = String(val).trim();
          filled++;
        }
      };
      if (pendingScanField === "all") {
        apply("editFabric", d.fabric);
        apply("editBrand", d.brand);
        apply("editSize", d.size);
        apply("editNotes", d.notes);
        if (d.colorName && !$("editColorName").value) apply("editColorName", d.colorName);
      } else if (pendingScanField === "fabric") {
        apply("editFabric", d.fabric);
      } else if (pendingScanField === "brand") {
        apply("editBrand", d.brand);
      } else if (pendingScanField === "size") {
        apply("editSize", d.size);
      } else if (pendingScanField === "notes") {
        apply("editNotes", d.notes);
      }
      toast(filled > 0 ? `Filled ${filled} field${filled > 1 ? "s" : ""} from label!` : "No readable text found on label.");
    } catch {
      toast("Could not scan label image.");
    }
  });
  $("logWearBtn").addEventListener("click", async () => {
    const idx = state.items.findIndex((i) => i.id === state.activeItemId);
    if (idx === -1) return;
    state.items[idx] = { ...state.items[idx], wearCount: (state.items[idx].wearCount || 0) + 1, updatedAt: Date.now() };
    $("drawerWearCount").textContent = state.items[idx].wearCount;
    try {
      await saveItem(state.items[idx]);
    } catch {}
    upsertCloudItem(state.items[idx]).catch(() => {});
    renderHeroStats();
    renderCatalog();
    toast("Wear logged!");
  });
  $("deleteItemBtn").addEventListener("click", async () => {
    if (!state.activeItemId) return;
    const delId = state.activeItemId;
    const orig = state.items.find((i) => i.id === delId);
    state.items = state.items.filter((i) => i.id !== delId);
    markDeleted(delId);
    try {
      await deleteItemById(delId);
    } catch {}
    deleteCloudItem(delId, orig?.storagePath || null).catch(() => {});
    closeModal("itemDrawer");
    renderAll();
    toast("Item deleted from catalog.");
  });
  $("duplicateItemBtn").addEventListener("click", async () => {
    const orig = state.items.find((i) => i.id === state.activeItemId);
    if (!orig) return;
    const now = Date.now();
    const copy = { ...orig, id: generateId("garment"), name: `${orig.name} (Copy)`, wearCount: 0, isDemo: false, createdAt: now, updatedAt: now };
    state.items.unshift(copy);
    try {
      await saveItem(copy);
    } catch {}
    upsertCloudItem(copy).catch(() => {});
    renderAll();
    openItemDrawer(copy.id);
    toast("Duplicated item.");
  });
  $("replacePhotoInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file || !state.activeItemId) return;
    try {
      const dataUrl = await fileToResizedDataUrl(file);
      const idx = state.items.findIndex((i) => i.id === state.activeItemId);
      if (idx !== -1) {
        state.items[idx].image = dataUrl;
        delete state.items[idx].originalImage;
        state.items[idx].updatedAt = Date.now();
        $("drawerImage").src = dataUrl;
        $("restoreBgDrawerBtn").hidden = true;
        await saveItem(state.items[idx]);
        upsertCloudItem(state.items[idx]).catch(() => {});
        renderCatalog();
        toast("Photo updated.");
      }
    } catch {
      toast("Could not update photo.");
    }
    e.target.value = "";
  });

  // Outfits
  $("pickerCategorySelect").addEventListener("change", (e) => {
    state.pickerCategory = e.target.value;
    renderOutfitBuilder();
  });
  $("generateOutfitBtn").addEventListener("click", suggestRandomOutfit);
  $("stylistGoBtn").addEventListener("click", async () => {
    const prompt = $("stylistPromptInput").value.trim();
    if (!prompt) return toast("Describe an occasion or weather (e.g. 'rainy office day').");
    if (!state.items.length) return toast("Add some clothes first.");
    toast("Styling your outfit...");
    let result = null;
    const simplifiedItems = state.items.map(({ id, name, category, colorName, season, formality, fabric }) => ({ id, name, category, colorName, season, formality, fabric }));
    if (window.location.protocol !== "file:") {
      try {
        const authToken = await getAccessToken().catch(() => null);
        const headers = { "Content-Type": "application/json" };
        if (authToken) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers,
          body: JSON.stringify({
            mode: "stylist",
            prompt,
            model: state.settings.geminiModel || "gemini-3.8-flash",
            items: simplifiedItems,
          }),
        });
        if (res.ok) {
          const j = await res.json();
          if (j.result && Array.isArray(j.result.itemIds)) result = j.result;
        }
      } catch {}
    }
    if (!result && isAiEnabled()) {
      try {
        const localAi = await styleOutfitWithGemini(prompt, simplifiedItems, state.settings);
        if (localAi && Array.isArray(localAi.itemIds)) result = localAi;
      } catch {}
    }
    if (result) {
      Object.keys(state.outfitDraft).forEach((k) => (state.outfitDraft[k] = null));
      for (const id of result.itemIds) {
        const item = state.items.find((i) => i.id === id);
        if (item) {
          const slot = OUTFIT_SLOTS.some((s) => s.key === item.category) ? item.category : "Accessories";
          state.outfitDraft[slot] = item.id;
        }
      }
      if (result.title) $("outfitNameInput").value = result.title;
      if (result.occasion) $("outfitOccasionSelect").value = result.occasion;
      $("stylistNoteText").textContent = result.note || "";
      $("stylistNoteBanner").hidden = !result.note;
      renderOutfitBuilder();
      toast("AI Stylist picked an outfit!");
    } else {
      suggestRandomOutfit();
      $("stylistNoteText").textContent = `Local match for "${prompt}" — add GEMINI_API_KEY on Vercel for full AI styling.`;
      $("stylistNoteBanner").hidden = false;
    }
  });

  $("cleanBgDrawerBtn").addEventListener("click", async () => {
    const idx = state.items.findIndex((i) => i.id === state.activeItemId);
    if (idx === -1) return;
    toast("Cleaning background...");
    if (!state.items[idx].originalImage) {
      state.items[idx].originalImage = state.items[idx].image;
    }
    const cleaned = await cleanStudioBackground(state.items[idx].originalImage);
    state.items[idx].image = cleaned;
    state.items[idx].updatedAt = Date.now();
    $("drawerImage").src = cleaned;
    $("restoreBgDrawerBtn").hidden = false;
    try { await saveItem(state.items[idx]); } catch {}
    upsertCloudItem(state.items[idx]).catch(() => {});
    renderCatalog();
    toast("Studio background applied! Click 'Restore photo' anytime to undo.");
  });

  $("restoreBgDrawerBtn").addEventListener("click", async () => {
    const idx = state.items.findIndex((i) => i.id === state.activeItemId);
    if (idx === -1 || !state.items[idx].originalImage) return;
    state.items[idx].image = state.items[idx].originalImage;
    delete state.items[idx].originalImage;
    state.items[idx].updatedAt = Date.now();
    $("drawerImage").src = state.items[idx].image;
    $("restoreBgDrawerBtn").hidden = true;
    try { await saveItem(state.items[idx]); } catch {}
    upsertCloudItem(state.items[idx]).catch(() => {});
    renderCatalog();
    toast("Original photo restored.");
  });

  const generatePackingList = () => {
    const tripName = $("packingTripInput").value.trim() || "Trip Checklist";
    const days = Math.max(1, Math.min(30, Number($("packingDaysInput").value) || 4));
    const vibe = $("packingVibeSelect").value;
    const pool = state.items.filter((i) => vibe === "All-Season" || i.season === vibe || i.season === "All-Season" || i.formality === vibe);
    const source = pool.length >= 4 ? pool : state.items;
    const pick = (cat, count) => source.filter((i) => i.category === cat).slice(0, count);
    const itemIds = [
      ...pick("Tops", Math.min(days, 5)),
      ...pick("Bottoms", Math.max(1, Math.ceil(days / 2))),
      ...pick("Outerwear", vibe === "Summer" ? 1 : 2),
      ...pick("Dresses", vibe === "Summer" ? 2 : 1),
      ...pick("Footwear", 2),
      ...pick("Accessories", 2),
    ].map((i) => i.id);
    savePackingState({ tripName, days, vibe, itemIds, packedIds: [] });
    renderPackingList(tripName, itemIds, []);
  };
  $("generatePackingBtn").addEventListener("click", () => { generatePackingList(); toast("Packing list saved!"); });
  $("printPackingBtn").addEventListener("click", () => window.print());
  $("saveOutfitBtn").addEventListener("click", handleSaveOutfit);
  $("clearOutfitSlotsBtn").addEventListener("click", () => {
    Object.keys(state.outfitDraft).forEach((k) => (state.outfitDraft[k] = null));
    renderOutfitBuilder();
  });

  // Export / Import / Print
  $("exportCsvBtn").addEventListener("click", exportCsv);
  $("exportJsonBtn").addEventListener("click", exportJson);
  $("importJsonBtn").addEventListener("click", () => $("importJsonInput").click());
  $("importJsonInput").addEventListener("change", (e) => {
    importJson(e.target.files?.[0]);
    e.target.value = "";
  });
  $("printCatalogBtn").addEventListener("click", () => window.print());

  // Settings & Auth
  const setAuthError = (msg = "") => {
    const el = $("authErrorMsg");
    el.textContent = msg;
    el.hidden = !msg;
  };
  const setAuthStatus = (msg = "") => {
    const el = $("authStatusMsg");
    if (!el) return;
    $("authStatusText").textContent = msg || "Working...";
    el.hidden = !msg;
  };
  const setAuthBusy = (busy, action = "", statusMsg = "") => {
    const signInBtn = $("cloudSignInBtn");
    const signUpBtn = $("cloudSignUpBtn");
    const resetBtn = $("cloudResetPwdBtn");
    const tabs = document.querySelectorAll("[data-auth-tab]");
    [signInBtn, signUpBtn, resetBtn, ...tabs].forEach((b) => {
      if (b) b.disabled = busy;
    });
    signInBtn.classList.toggle("is-loading", busy && action === "signin");
    signUpBtn.classList.toggle("is-loading", busy && action === "signup");
    resetBtn.classList.toggle("is-loading", busy && action === "reset");
    signInBtn.innerHTML = busy && action === "signin"
      ? `<span class="btn-spinner" aria-hidden="true"></span><span>Signing in...</span>`
      : "Sign In";
    signUpBtn.innerHTML = busy && action === "signup"
      ? `<span class="btn-spinner" aria-hidden="true"></span><span>Creating account...</span>`
      : "Create Account";
    resetBtn.innerHTML = busy && action === "reset"
      ? `<span class="btn-spinner" aria-hidden="true"></span><span>Sending...</span>`
      : "Forgot password?";
    setAuthStatus(busy ? statusMsg : "");
  };
  const switchAuthTab = (tab) => {
    setAuthError("");
    setAuthStatus("");
    document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
      const active = btn.dataset.authTab === tab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active);
    });
    $("signInForm").hidden = tab !== "signin";
    $("signUpForm").hidden = tab !== "signup";
    $("authModalTitle").textContent = tab === "signup" ? "Create Your Account" : "Welcome Back";
  };
  document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab));
  });
  $("openAuthBtn").addEventListener("click", async () => {
    switchAuthTab("signin");
    await refreshCloudAuthUI();
    openModal("authModal");
  });
  $("openSettingsBtn").addEventListener("click", () => {
    $("geminiApiKeyInput").value = state.settings.geminiApiKey || "";
    const sel = $("geminiModelSelect");
    const targetModel = state.settings.geminiModel || "gemini-3.8-flash";
    if (![...sel.options].some((o) => o.value === targetModel)) {
      const opt = document.createElement("option");
      opt.value = targetModel;
      opt.textContent = targetModel;
      sel.appendChild(opt);
    }
    sel.value = targetModel;
    $("testGeminiResult").textContent = "";
    openModal("settingsModal");
  });
  $("refreshModelsBtn").addEventListener("click", async () => {
    const btn = $("refreshModelsBtn");
    const out = $("testGeminiResult");
    const sel = $("geminiModelSelect");
    btn.disabled = true;
    out.textContent = "Loading models...";
    out.style.color = "var(--ink-secondary)";
    try {
      const res = await fetchAvailableGeminiModels($("geminiApiKeyInput").value);
      if (!res.ok || !res.models?.length) {
        out.textContent = res.error || "No models found.";
        out.style.color = "var(--danger)";
        return;
      }
      const prev = sel.value;
      sel.innerHTML = res.models
        .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.id)} — ${escapeHtml(m.label)}</option>`)
        .join("");
      if (res.models.some((m) => m.id === prev)) sel.value = prev;
      out.textContent = `Loaded ${res.models.length} active models!`;
      out.style.color = "var(--sage)";
    } finally {
      btn.disabled = false;
    }
  });
  $("testGeminiKeyBtn").addEventListener("click", async () => {
    const btn = $("testGeminiKeyBtn");
    const out = $("testGeminiResult");
    btn.disabled = true;
    out.textContent = "Testing...";
    out.style.color = "var(--ink-secondary)";
    try {
      const res = await testGeminiKey($("geminiApiKeyInput").value, $("geminiModelSelect").value);
      if (res.ok) {
        out.textContent = "Key works! Remember to click Save Settings.";
        out.style.color = "var(--sage)";
      } else {
        out.textContent = res.error || "Key test failed.";
        out.style.color = "var(--danger)";
      }
    } finally {
      btn.disabled = false;
    }
  });
  $("saveSettingsBtn").addEventListener("click", () => {
    state.settings = saveSettings({
      geminiApiKey: $("geminiApiKeyInput").value.trim(),
      geminiModel: $("geminiModelSelect").value,
    });
    updateAiIndicators();
    closeModal("settingsModal");
    toast(isAiEnabled() ? "Gemini AI Vision enabled!" : "Settings saved.");
  });
  $("signInForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    setAuthError("");
    const email = $("cloudEmailInput").value.trim();
    const pwd = $("cloudPasswordInput").value;
    if (!email || !email.includes("@")) return setAuthError("Please enter a valid email address.");
    if (pwd.length < 6) return setAuthError("Password must be at least 6 characters.");
    setAuthBusy(true, "signin", "Signing you in and syncing your wardrobe...");
    try {
      await initCloud(state.settings.supabaseUrl, state.settings.supabaseKey);
      await signInCloud(email, pwd);
      setAuthStatus("Syncing your catalog...");
      await refreshCloudAuthUI();
      await syncWithCloud(true);
      closeModal("authModal");
    } catch (err) {
      setAuthError(err.message || "Sign in failed.");
    } finally {
      setAuthBusy(false);
    }
  });
  $("signUpForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    setAuthError("");
    const email = $("signUpEmailInput").value.trim();
    const pwd = $("signUpPasswordInput").value;
    const confirmPwd = $("signUpConfirmInput").value;
    if (!email || !email.includes("@")) return setAuthError("Please enter a valid email address.");
    if (pwd.length < 6) return setAuthError("Password must be at least 6 characters.");
    if (pwd !== confirmPwd) return setAuthError("Passwords do not match.");
    setAuthBusy(true, "signup", "Creating your Vestra account...");
    try {
      await initCloud(state.settings.supabaseUrl, state.settings.supabaseKey);
      await signUpCloud(email, pwd);
      const user = await getCloudUser();
      if (user) {
        setAuthStatus("Finishing setup...");
        await refreshCloudAuthUI();
        await syncWithCloud(false);
        closeModal("authModal");
        toast("Account created & signed in!");
      } else {
        setAuthError("Account created! Disable 'Confirm email' in Supabase Auth settings to allow instant login without verification.");
      }
    } catch (err) {
      setAuthError(err.message || "Sign up failed.");
    } finally {
      setAuthBusy(false);
    }
  });
  $("cloudResetPwdBtn").addEventListener("click", async () => {
    setAuthError("");
    const email = $("cloudEmailInput").value.trim();
    if (!email || !email.includes("@")) return setAuthError("Enter your email first to receive a reset link.");
    setAuthBusy(true, "reset", "Sending password reset link...");
    try {
      await initCloud(state.settings.supabaseUrl, state.settings.supabaseKey);
      await resetPasswordCloud(email);
      toast("Password reset link sent to your email.");
    } catch (err) {
      setAuthError(err.message || "Could not send reset email.");
    } finally {
      setAuthBusy(false);
    }
  });
  $("cloudSignOutBtn").addEventListener("click", async () => {
    const btn = $("cloudSignOutBtn");
    btn.disabled = true;
    btn.classList.add("is-loading");
    btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>Signing out...</span>`;
    try {
      await signOutCloud();
      // Clear cached user items from local DB so another account won't inherit them
      state.items = state.items.filter((i) => i.isDemo);
      state.outfits = [];
      try {
        await clearAllItems();
        await clearAllOutfits();
        if (state.items.length) await saveItemsBulk(state.items);
      } catch {}
      await refreshCloudAuthUI();
      renderAll();
      closeModal("authModal");
      toast("Signed out and cleared local session cache.");
    } finally {
      btn.disabled = false;
      btn.classList.remove("is-loading");
      btn.textContent = "Sign out";
    }
  });
  $("cloudSyncNowBtn").addEventListener("click", async () => {
    const btn = $("cloudSyncNowBtn");
    btn.disabled = true;
    btn.classList.add("is-loading");
    btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>Syncing...</span>`;
    try {
      await syncWithCloud(true);
    } finally {
      btn.disabled = false;
      btn.classList.remove("is-loading");
      btn.textContent = "Sync now";
    }
  });
  $("settingsRestoreDemoBtn").addEventListener("click", async () => {
    await restoreDemo();
    closeModal("settingsModal");
  });
  $("settingsWipeAllBtn").addEventListener("click", async () => {
    if (!confirm("Delete all garments and saved outfits?")) return;
    state.items = [];
    state.outfits = [];
    try {
      await clearAllItems();
      await clearAllOutfits();
    } catch {}
    clearAllCloudData().catch(() => {});
    renderAll();
    closeModal("settingsModal");
    toast("Wardrobe cleared.");
  });
}

init();
