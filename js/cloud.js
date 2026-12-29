/* ============================================================
   Vestra — Supabase Auth, Postgres Sync & Private Storage Client
   ============================================================ */

const STORAGE_BUCKET = "wardrobe-images";

let supabase = null;
let currentUrl = "";
let currentKey = "";

export async function initCloud(url, anonKey) {
  const cleanUrl = (url || "").trim();
  const cleanKey = (anonKey || "").trim();
  if (!cleanUrl || !cleanKey) {
    supabase = null;
    currentUrl = "";
    currentKey = "";
    return null;
  }
  if (supabase && currentUrl === cleanUrl && currentKey === cleanKey) {
    return supabase;
  }

  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  supabase = createClient(cleanUrl, cleanKey);
  currentUrl = cleanUrl;
  currentKey = cleanKey;
  return supabase;
}

export function isCloudConfigured() {
  return Boolean(supabase);
}

export async function getCloudUser() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data?.user || null;
}

export async function getAccessToken() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data?.session?.access_token || null;
}

export async function signInCloud(email, password) {
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.user;
}

export async function signUpCloud(email, password) {
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw error;
  return data.user;
}

export async function signOutCloud() {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function resetPasswordCloud(email) {
  if (!supabase) throw new Error("Supabase not configured");
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin,
  });
  if (error) throw error;
}

/* ==================== STORAGE HELPERS ==================== */

function dataUrlToBlob(dataUrl) {
  const [meta, b64] = dataUrl.split(",");
  const mime = (meta.match(/data:([^;]+);/) || [])[1] || "image/jpeg";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { blob: new Blob([bytes], { type: mime }), mime };
}

async function prepareItemForCloud(userId, item) {
  const clone = { ...item };
  delete clone.originalImage; // keep undo copy local to avoid doubling cloud storage

  if (typeof clone.image === "string" && clone.image.startsWith("data:image/") && !clone.image.startsWith("data:image/svg")) {
    try {
      const { blob, mime } = dataUrlToBlob(clone.image);
      const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const path = `${userId}/${clone.id}.${ext}`;
      const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, blob, {
        contentType: mime,
        upsert: true,
      });
      if (!error) {
        clone.storagePath = path;
        clone.image = ""; // stored in private Storage bucket instead of Postgres jsonb
      }
    } catch {
      // Fallback: keep dataUrl if storage upload fails
    }
  } else if (clone.storagePath && /^https?:\/\//i.test(clone.image || "")) {
    clone.image = ""; // don't persist ephemeral signed URL
  }
  return clone;
}

/* ==================== ITEMS SYNC ==================== */

export async function fetchCloudItems() {
  const user = await getCloudUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("wardrobe_items")
    .select("data")
    .eq("user_id", user.id);
  if (error) throw error;

  const items = (data || []).map((row) => row.data).filter(Boolean);
  const paths = items.map((i) => i.storagePath).filter(Boolean);

  if (paths.length) {
    try {
      const { data: signed } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUrls(paths, 60 * 60);
      const urlMap = new Map();
      (signed || []).forEach((s) => {
        if (s.path && s.signedUrl) urlMap.set(s.path, s.signedUrl);
      });
      for (const item of items) {
        if (item.storagePath && urlMap.has(item.storagePath)) {
          item.image = urlMap.get(item.storagePath);
        }
      }
    } catch {
      // ignore signed URL errors
    }
  }
  return items;
}

export async function upsertCloudItem(item) {
  const user = await getCloudUser();
  if (!user) return;
  const cloudData = await prepareItemForCloud(user.id, item);
  const { error } = await supabase
    .from("wardrobe_items")
    .upsert(
      {
        id: item.id,
        user_id: user.id,
        data: cloudData,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,id" }
    );
  if (error) throw error;
}

export async function upsertCloudItemsBulk(items) {
  const user = await getCloudUser();
  if (!user || !items.length) return;
  const prepared = await Promise.all(items.map((item) => prepareItemForCloud(user.id, item)));
  const rows = prepared.map((data) => ({
    id: data.id,
    user_id: user.id,
    data,
    updated_at: new Date().toISOString(),
  }));
  const { error } = await supabase
    .from("wardrobe_items")
    .upsert(rows, { onConflict: "user_id,id" });
  if (error) throw error;
}

export async function deleteCloudItem(id, storagePath = null) {
  const user = await getCloudUser();
  if (!user) return;
  await supabase.from("wardrobe_items").delete().eq("id", id).eq("user_id", user.id);
  const paths = storagePath
    ? [storagePath]
    : [`${user.id}/${id}.jpg`, `${user.id}/${id}.png`, `${user.id}/${id}.webp`];
  await supabase.storage.from(STORAGE_BUCKET).remove(paths).catch(() => {});
}

/* ==================== OUTFITS SYNC ==================== */

export async function fetchCloudOutfits() {
  const user = await getCloudUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("wardrobe_outfits")
    .select("data")
    .eq("user_id", user.id);
  if (error) throw error;
  return (data || []).map((row) => row.data).filter(Boolean);
}

export async function upsertCloudOutfit(outfit) {
  const user = await getCloudUser();
  if (!user) return;
  const { error } = await supabase
    .from("wardrobe_outfits")
    .upsert(
      {
        id: outfit.id,
        user_id: user.id,
        data: outfit,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,id" }
    );
  if (error) throw error;
}

export async function upsertCloudOutfitsBulk(outfits) {
  const user = await getCloudUser();
  if (!user || !outfits.length) return;
  const rows = outfits.map((outfit) => ({
    id: outfit.id,
    user_id: user.id,
    data: outfit,
    updated_at: new Date().toISOString(),
  }));
  const { error } = await supabase
    .from("wardrobe_outfits")
    .upsert(rows, { onConflict: "user_id,id" });
  if (error) throw error;
}

export async function deleteCloudOutfit(id) {
  const user = await getCloudUser();
  if (!user) return;
  await supabase.from("wardrobe_outfits").delete().eq("id", id).eq("user_id", user.id);
}

export async function clearAllCloudData() {
  const user = await getCloudUser();
  if (!user) return;
  await Promise.all([
    supabase.from("wardrobe_items").delete().eq("user_id", user.id),
    supabase.from("wardrobe_outfits").delete().eq("user_id", user.id),
  ]);
  try {
    const { data: files } = await supabase.storage.from(STORAGE_BUCKET).list(user.id);
    if (files?.length) {
      await supabase.storage
        .from(STORAGE_BUCKET)
        .remove(files.map((f) => `${user.id}/${f.name}`));
    }
  } catch {
    // ignore cleanup error
  }
}
