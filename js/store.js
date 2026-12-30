/* ============================================================
   Vestra — IndexedDB Persistence & Settings Store
   ============================================================ */

const DB_NAME = "vestra_wardrobe_db";
const DB_VERSION = 1;
const STORE_ITEMS = "items";
const STORE_OUTFITS = "outfits";
const SETTINGS_KEY = "vestra_settings_v1";

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_ITEMS)) {
        const itemsStore = db.createObjectStore(STORE_ITEMS, { keyPath: "id" });
        itemsStore.createIndex("createdAt", "createdAt", { unique: false });
        itemsStore.createIndex("category", "category", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_OUTFITS)) {
        db.createObjectStore(STORE_OUTFITS, { keyPath: "id" });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
  });

  return dbPromise;
}

async function runTx(storeName, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const result = fn(store);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
  });
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/* ==================== ITEMS ==================== */

export async function getAllItems() {
  const db = await openDB();
  const tx = db.transaction(STORE_ITEMS, "readonly");
  const req = tx.objectStore(STORE_ITEMS).getAll();
  const items = await reqToPromise(req);
  return items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function saveItem(item) {
  return runTx(STORE_ITEMS, "readwrite", (store) => {
    store.put(item);
    return item;
  });
}

export async function saveItemsBulk(items) {
  return runTx(STORE_ITEMS, "readwrite", (store) => {
    for (const item of items) {
      store.put(item);
    }
    return items.length;
  });
}

export async function deleteItemById(id) {
  return runTx(STORE_ITEMS, "readwrite", (store) => {
    store.delete(id);
  });
}

export async function clearAllItems() {
  return runTx(STORE_ITEMS, "readwrite", (store) => {
    store.clear();
  });
}

/* ==================== OUTFITS ==================== */

export async function getAllOutfits() {
  const db = await openDB();
  const tx = db.transaction(STORE_OUTFITS, "readonly");
  const req = tx.objectStore(STORE_OUTFITS).getAll();
  const outfits = await reqToPromise(req);
  return outfits.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function saveOutfit(outfit) {
  return runTx(STORE_OUTFITS, "readwrite", (store) => {
    store.put(outfit);
    return outfit;
  });
}

export async function deleteOutfitById(id) {
  return runTx(STORE_OUTFITS, "readwrite", (store) => {
    store.delete(id);
  });
}

export async function clearAllOutfits() {
  return runTx(STORE_OUTFITS, "readwrite", (store) => {
    store.clear();
  });
}

/* ==================== SETTINGS ==================== */

const DEFAULT_SETTINGS = {
  geminiApiKey: "",
  geminiModel: "gemini-3.8-flash",
  supabaseUrl: "https://quogvubeguzwkeoyrska.supabase.co",
  supabaseKey: "sb_publishable_Sg3lYD0dAJNaDpA5nvR95A_gvXUX86h",
  initialized: false,
};

const RETIRED_MODELS = new Set(["gemini-1.5-flash", "gemini-2.0-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"]);

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const merged = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    if (!merged.geminiModel || RETIRED_MODELS.has(merged.geminiModel)) {
      merged.geminiModel = DEFAULT_SETTINGS.geminiModel;
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(partial) {
  const next = { ...loadSettings(), ...partial };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota error
  }
  return next;
}

export function generateId(prefix = "item") {
  if (crypto && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}
