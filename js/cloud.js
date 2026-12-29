/* ============================================================
   Vestra — Optional Supabase Cloud Sync & Auth Client
   ============================================================ */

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

/* ==================== ITEMS SYNC ==================== */

export async function fetchCloudItems() {
  const user = await getCloudUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("wardrobe_items")
    .select("data")
    .eq("user_id", user.id);
  if (error) throw error;
  return (data || []).map((row) => row.data);
}

export async function upsertCloudItem(item) {
  const user = await getCloudUser();
  if (!user) return;
  const { error } = await supabase.from("wardrobe_items").upsert({
    id: item.id,
    user_id: user.id,
    data: item,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function upsertCloudItemsBulk(items) {
  const user = await getCloudUser();
  if (!user || !items.length) return;
  const rows = items.map((item) => ({
    id: item.id,
    user_id: user.id,
    data: item,
    updated_at: new Date().toISOString(),
  }));
  const { error } = await supabase.from("wardrobe_items").upsert(rows);
  if (error) throw error;
}

export async function deleteCloudItem(id) {
  const user = await getCloudUser();
  if (!user) return;
  await supabase.from("wardrobe_items").delete().eq("id", id).eq("user_id", user.id);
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
  return (data || []).map((row) => row.data);
}

export async function upsertCloudOutfit(outfit) {
  const user = await getCloudUser();
  if (!user) return;
  const { error } = await supabase.from("wardrobe_outfits").upsert({
    id: outfit.id,
    user_id: user.id,
    data: outfit,
    updated_at: new Date().toISOString(),
  });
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
  const { error } = await supabase.from("wardrobe_outfits").upsert(rows);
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
}
