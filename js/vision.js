/* ============================================================
   Vestra — Video Keyframe Extraction & Clothing Vision Engine
   ============================================================ */

import { generateId } from "./store.js";

const FASHION_COLORS = [
  { name: "Ivory", hex: "#f3efe6" },
  { name: "White", hex: "#f4f4f2" },
  { name: "Cream", hex: "#ebe2d2" },
  { name: "Oatmeal", hex: "#d8ccb8" },
  { name: "Sand", hex: "#c8b79e" },
  { name: "Camel", hex: "#be9466" },
  { name: "Tan", hex: "#b08458" },
  { name: "Khaki", hex: "#9c9473" },
  { name: "Espresso", hex: "#4a3226" },
  { name: "Chocolate", hex: "#5c3d2e" },
  { name: "Silver", hex: "#bfc2c6" },
  { name: "Stone", hex: "#9d9890" },
  { name: "Slate", hex: "#676c75" },
  { name: "Charcoal", hex: "#35373b" },
  { name: "Black", hex: "#1b1b1d" },
  { name: "Sky Blue", hex: "#8eb2cc" },
  { name: "Denim", hex: "#4f6d8c" },
  { name: "Indigo", hex: "#2f4668" },
  { name: "Navy", hex: "#202c40" },
  { name: "Teal", hex: "#2f6b70" },
  { name: "Mint", hex: "#a8c7b8" },
  { name: "Sage", hex: "#7c907f" },
  { name: "Olive", hex: "#626b47" },
  { name: "Forest", hex: "#2f4a39" },
  { name: "Blush", hex: "#e4beb8" },
  { name: "Rose", hex: "#b97378" },
  { name: "Coral", hex: "#d77c66" },
  { name: "Terracotta", hex: "#b45e45" },
  { name: "Rust", hex: "#94462f" },
  { name: "Burgundy", hex: "#6c2b36" },
  { name: "Mustard", hex: "#c39a3b" },
  { name: "Lavender", hex: "#a898b8" },
  { name: "Plum", hex: "#5a3752" },
];

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function findClosestFashionColor(r, g, b) {
  let best = FASHION_COLORS[0];
  let bestDist = Infinity;

  for (const c of FASHION_COLORS) {
    const cr = hexToRgb(c.hex);
    const dr = r - cr.r;
    const dg = g - cr.g;
    const db = b - cr.b;
    // Weighted Euclidean distance (human eye sensitivity)
    const dist = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }
  return best;
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, "0")}`;
}

/* ==================== IMAGE RESIZE ==================== */

export async function fileToResizedDataUrl(file, maxDim = 920, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not load image: ${file.name}`));
    };
    img.src = url;
  });
}

/* ==================== VIDEO KEYFRAME EXTRACTION ==================== */

function computeFrameMetrics(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;

  // Brightness & edge sharpness
  let lumSum = 0;
  let edgeSum = 0;
  const hist = new Array(24).fill(0); // 8 bins per channel

  const lum = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const l = lum(i);
      lumSum += l;

      hist[Math.floor((data[i] / 256) * 8)]++;
      hist[8 + Math.floor((data[i + 1] / 256) * 8)]++;
      hist[16 + Math.floor((data[i + 2] / 256) * 8)]++;

      if (x < width - 1 && y < height - 1) {
        const right = lum(i + 4);
        const down = lum(i + width * 4);
        edgeSum += Math.abs(l - right) + Math.abs(l - down);
      }
    }
  }

  const pixels = width * height;
  return {
    brightness: lumSum / pixels,
    sharpness: edgeSum / pixels,
    hist: hist.map((v) => v / pixels),
  };
}

function histDistance(h1, h2) {
  let diff = 0;
  for (let i = 0; i < h1.length; i++) {
    diff += Math.abs(h1[i] - h2[i]);
  }
  return diff;
}

export async function extractVideoKeyframes(file, maxFrames = 10, skipDuplicates = true, onProgress) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;

  await new Promise((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error(`Unable to read video: ${file.name}`));
  });

  const duration = Math.max(0.5, video.duration || 1);
  // Sample slightly more candidates so we can drop blurry/duplicate frames
  const candidateCount = Math.min(36, Math.max(maxFrames * (skipDuplicates ? 2 : 1), 6));
  const startPad = duration > 2 ? 0.25 : 0;
  const endPad = duration > 2 ? 0.25 : 0;
  const span = Math.max(0.2, duration - startPad - endPad);

  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = 64;
  thumbCanvas.height = 64;
  const thumbCtx = thumbCanvas.getContext("2d", { willReadFrequently: true });

  const outCanvas = document.createElement("canvas");
  const outScale = Math.min(1, 900 / Math.max(video.videoWidth || 720, video.videoHeight || 720));
  outCanvas.width = Math.max(1, Math.round((video.videoWidth || 720) * outScale));
  outCanvas.height = Math.max(1, Math.round((video.videoHeight || 720) * outScale));
  const outCtx = outCanvas.getContext("2d");

  const seekTo = (t) =>
    new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        video.removeEventListener("seeked", finish);
        resolve();
      };
      const timer = setTimeout(finish, 3000);
      video.addEventListener("seeked", finish);
      try {
        video.currentTime = Math.min(duration - 0.05, Math.max(0, t));
      } catch {
        finish();
      }
    });

  const frames = [];
  const acceptedHists = [];

  for (let i = 0; i < candidateCount; i++) {
    const t = startPad + (span * i) / Math.max(1, candidateCount - 1);
    await seekTo(t);

    thumbCtx.drawImage(video, 0, 0, 64, 64);
    const metrics = computeFrameMetrics(thumbCanvas);

    if (skipDuplicates) {
      // Skip overly dark frames
      if (metrics.brightness < 18) continue;
      // Check similarity against accepted frames
      const isDup = acceptedHists.some((h) => histDistance(h, metrics.hist) < 0.34);
      if (isDup) continue;
    }

    outCtx.drawImage(video, 0, 0, outCanvas.width, outCanvas.height);
    const dataUrl = outCanvas.toDataURL("image/jpeg", 0.84);

    frames.push({
      dataUrl,
      timestamp: formatTime(t),
      seconds: t,
      sharpness: metrics.sharpness,
      fileName: file.name,
    });
    acceptedHists.push(metrics.hist);

    if (onProgress) {
      onProgress((i + 1) / candidateCount);
    }

    if (frames.length >= maxFrames && !skipDuplicates) break;
  }

  URL.revokeObjectURL(url);

  // If filtering was too strict, keep up to maxFrames sorted by timestamp
  if (frames.length > maxFrames) {
    // Keep highest sharpness spread evenly
    const kept = [...frames]
      .sort((a, b) => b.sharpness - a.sharpness)
      .slice(0, maxFrames)
      .sort((a, b) => a.seconds - b.seconds);
    return kept;
  }

  return frames;
}

/* ==================== LOCAL VISUAL ANALYSIS ==================== */

export async function analyzeImageVisuals(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = 96;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      // Weight pixels in center 65% where the garment usually sits
      const buckets = new Map();
      let horizVar = 0;
      let vertVar = 0;
      let samples = 0;

      const x0 = Math.floor(size * 0.18);
      const x1 = Math.floor(size * 0.82);
      const y0 = Math.floor(size * 0.14);
      const y1 = Math.floor(size * 0.86);

      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * size + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          // Skip pure background whites/very light gray corners if we have enough samples
          const isNearWhite = r > 240 && g > 240 && b > 240;
          const weight = isNearWhite ? 0.2 : 1;

          const qr = Math.round(r / 24) * 24;
          const qg = Math.round(g / 24) * 24;
          const qb = Math.round(b / 24) * 24;
          const key = `${qr},${qg},${qb}`;
          buckets.set(key, (buckets.get(key) || 0) + weight);

          if (x < x1 - 1 && y < y1 - 1) {
            const ri = i + 4;
            const di = i + size * 4;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const lumR = 0.299 * data[ri] + 0.587 * data[ri + 1] + 0.114 * data[ri + 2];
            const lumD = 0.299 * data[di] + 0.587 * data[di + 1] + 0.114 * data[di + 2];
            horizVar += Math.abs(lum - lumR);
            vertVar += Math.abs(lum - lumD);
            samples++;
          }
        }
      }

      const sorted = [...buckets.entries()].sort((a, b) => b[1] - a[1]);
      const parseKey = (k) => k.split(",").map(Number);

      const primaryRgb = sorted.length ? parseKey(sorted[0][0]) : [180, 175, 165];
      const primaryColor = findClosestFashionColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);

      const secondaryColors = [];
      for (let i = 1; i < sorted.length && secondaryColors.length < 2; i++) {
        const rgb = parseKey(sorted[i][0]);
        const col = findClosestFashionColor(rgb[0], rgb[1], rgb[2]);
        if (col.name !== primaryColor.name && !secondaryColors.includes(col.hex)) {
          secondaryColors.push(col.hex);
        }
      }

      // Simple pattern cue from edge anisotropy
      const avgH = samples ? horizVar / samples : 0;
      const avgV = samples ? vertVar / samples : 0;
      const avgTotal = (avgH + avgV) / 2;

      let pattern = "Solid";
      if (avgTotal > 22) {
        pattern = "Printed";
      } else if (Math.abs(avgH - avgV) > 4.2 && Math.max(avgH, avgV) > 10) {
        pattern = "Striped";
      } else if (avgTotal > 12) {
        pattern = "Textured / Knit";
      }

      // Luminance for season heuristic
      const luma = 0.299 * primaryRgb[0] + 0.587 * primaryRgb[1] + 0.114 * primaryRgb[2];
      const season = luma > 185 ? "Spring" : luma < 75 ? "Fall" : "All-Season";

      resolve({
        colorName: primaryColor.name,
        colorHex: rgbToHex(primaryRgb[0], primaryRgb[1], primaryRgb[2]),
        secondaryColors,
        pattern,
        season,
        brightness: luma,
      });
    };
    img.onerror = () => {
      resolve({
        colorName: "Stone",
        colorHex: "#9d9890",
        secondaryColors: [],
        pattern: "Solid",
        season: "All-Season",
        brightness: 150,
      });
    };
    img.src = dataUrl;
  });
}

/* ==================== FILENAME HEURISTICS ==================== */

const CATEGORY_RULES = [
  { category: "Outerwear", sub: "Jacket", keywords: ["jacket", "coat", "trench", "blazer", "parka", "bomber", "cardigan", "overshirt", "puffer", "windbreaker", "outerwear"] },
  { category: "Dresses", sub: "Dress", keywords: ["dress", "gown", "jumpsuit", "romper", "sundress", "maxi", "midi"] },
  { category: "Bottoms", sub: "Trousers", keywords: ["pant", "trouser", "jean", "denim", "short", "skirt", "legging", "chino", "cargo", "jogger", "bottom"] },
  { category: "Footwear", sub: "Sneakers", keywords: ["shoe", "sneaker", "boot", "loafer", "heel", "sandal", "flat", "trainer", "slipper", "footwear", "mule"] },
  { category: "Accessories", sub: "Accessory", keywords: ["bag", "tote", "purse", "belt", "hat", "cap", "scarf", "watch", "sunglass", "glass", "jewel", "necklace", "ring", "tie", "beanie", "accessory"] },
  { category: "Tops", sub: "Top", keywords: ["shirt", "tee", "tshirt", "t-shirt", "top", "blouse", "sweater", "hoodie", "knit", "polo", "tank", "sweatshirt", "crewneck", "vest"] },
];

function inferFromFilename(fileName = "") {
  const clean = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\b(img|dsc|pxl|photo|image|video|mov|mp4|frame|\d{3,})\b/gi, "")
    .trim();
  const lower = clean.toLowerCase();

  for (const rule of CATEGORY_RULES) {
    const hit = rule.keywords.find((kw) => lower.includes(kw));
    if (hit) {
      return {
        category: rule.category,
        subcategory: hit.charAt(0).toUpperCase() + hit.slice(1),
        cleanTitle: clean.length >= 3 && clean.length <= 42 ? toTitleCase(clean) : "",
      };
    }
  }

  return {
    category: "Tops",
    subcategory: "Garment",
    cleanTitle: "",
  };
}

function toTitleCase(str) {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

/* ==================== GEMINI VISION (OPTIONAL) ==================== */

async function analyzeWithGemini(dataUrl, apiKey, model = "gemini-3.8-flash") {
  const base64 = dataUrl.split(",")[1];
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = `Analyze the primary clothing item or accessory in this image and return ONLY a valid JSON object (no markdown fences) with these keys:
{
  "name": "Short editorial product name (2-5 words, e.g. 'Ivory Linen Shirt')",
  "category": "One of: Tops, Bottoms, Outerwear, Dresses, Footwear, Accessories",
  "subcategory": "Specific type (e.g. Oxford Shirt, Wide-Leg Jeans, Trench Coat, Loafers)",
  "colorName": "Single fashion color name (e.g. Ivory, Navy, Camel, Olive, Charcoal)",
  "colorHex": "Hex color code like #2c3e50",
  "fabric": "Estimated material (e.g. Cotton, Linen, Wool, Denim, Leather, Silk)",
  "pattern": "One of: Solid, Striped, Plaid / Check, Textured / Knit, Printed, Denim",
  "season": "One of: All-Season, Spring, Summer, Fall, Winter",
  "formality": "One of: Casual, Smart Casual, Formal, Active",
  "brand": "Visible brand name or empty string",
  "tags": ["3 to 5 concise lowercase styling tags"]
}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: "image/jpeg", data: base64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini API returned ${res.status}`);
  }

  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  const cleaned = text.replace(/```json|```/g, "").trim();
  return JSON.parse(cleaned);
}

/* ==================== UNIFIED CATALOG GENERATOR ==================== */

async function analyzeViaServer(dataUrl, model = "gemini-3.8-flash", mode = "garment", authToken = null) {
  if (window.location.protocol === "file:") return { result: null, error: null, fallback: true };
  const headers = { "Content-Type": "application/json" };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch("/api/analyze", {
    method: "POST",
    headers,
    body: JSON.stringify({ image: dataUrl, model, mode }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { result: null, error: json.error || `Server error (${res.status})`, fallback: false, status: res.status };
  }
  if (json.fallback || !json.result) {
    return { result: null, error: null, fallback: true };
  }
  return { result: json.result, error: null, fallback: false };
}

export async function cleanStudioBackground(dataUrl, bgHex = "#f5f2ec") {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;

      // Sample 4 corners + edge midpoints to estimate background color
      const pts = [
        [2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3],
        [Math.floor(w / 2), 2], [2, Math.floor(h / 2)], [w - 3, Math.floor(h / 2)],
      ];
      let br = 0, bg = 0, bb = 0;
      for (const [x, y] of pts) {
        const i = (Math.max(0, y) * w + Math.max(0, x)) * 4;
        br += d[i]; bg += d[i + 1]; bb += d[i + 2];
      }
      br /= pts.length; bg /= pts.length; bb /= pts.length;

      const target = hexToRgb(bgHex);
      const threshold = 44;
      const feather = 24;

      for (let i = 0; i < d.length; i += 4) {
        const dist = Math.sqrt((d[i] - br) ** 2 + (d[i + 1] - bg) ** 2 + (d[i + 2] - bb) ** 2);
        if (dist < threshold) {
          d[i] = target.r;
          d[i + 1] = target.g;
          d[i + 2] = target.b;
        } else if (dist < threshold + feather) {
          const t = (dist - threshold) / feather;
          d[i] = Math.round(target.r * (1 - t) + d[i] * t);
          d[i + 1] = Math.round(target.g * (1 - t) + d[i + 1] * t);
          d[i + 2] = Math.round(target.b * (1 - t) + d[i + 2] * t);
        }
      }
      ctx.putImageData(imgData, 0, 0);
      resolve(canvas.toDataURL("image/jpeg", 0.86));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function fetchAvailableGeminiModels(apiKey) {
  const key = (apiKey || "").trim();
  if (key.length <= 10) return { ok: false, error: "Please enter a Gemini API key first." };
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      return { ok: false, error: errBody?.error?.message || `HTTP ${res.status}` };
    }
    const data = await res.json();
    const models = (data.models || [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
      .map((m) => ({
        id: String(m.name || "").replace(/^models\//, ""),
        label: m.displayName || String(m.name || "").replace(/^models\//, ""),
      }))
      .filter((m) => m.id.startsWith("gemini-") && !m.id.includes("embedding") && !m.id.includes("tts"));
    return { ok: true, models };
  } catch (err) {
    return { ok: false, error: err.message || "Network error fetching models" };
  }
}

export async function testGeminiKey(apiKey, model = "gemini-3.8-flash") {
  const key = (apiKey || "").trim();
  if (key.length <= 10) return { ok: false, error: "Please enter a Gemini API key." };
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Return JSON: {"ok":true}' }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 16 },
      }),
    });
    if (res.ok) return { ok: true };
    const errBody = await res.json().catch(() => ({}));
    return { ok: false, error: errBody?.error?.message || `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: err.message || "Network error calling Gemini API" };
  }
}

export async function scanLabelImage(dataUrl, settings = {}, authToken = null) {
  const model = settings.geminiModel || "gemini-3.8-flash";
  let serverError = null;
  let serverConfigured = false;
  try {
    const srv = await analyzeViaServer(dataUrl, model, "label", authToken);
    if (srv.result) return { ok: true, data: srv.result };
    if (!srv.fallback && srv.error) {
      serverConfigured = true;
      serverError = srv.error;
    }
  } catch {
    // ignore server unavailability
  }

  const key = (settings.geminiApiKey || "").trim();
  if (key.length > 10) {
    const base64 = dataUrl.split(",")[1];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    const prompt = `Read all text and care symbols on this clothing tag, care label, or receipt image and return ONLY a valid JSON object (no markdown fences) with these keys (use empty string "" if not visible):
{"brand":"Brand name","size":"Size (e.g. M, 32, US 9)","fabric":"Fabric composition (e.g. 100% Cotton)","notes":"Full wash & care instructions translated from text and laundry symbols","colorName":"Color name if printed on tag"}`;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: "image/jpeg", data: base64 } }] }],
          generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        return { ok: true, data: JSON.parse(text.replace(/```json|```/g, "").trim()) };
      }
      const errBody = await res.json().catch(() => ({}));
      const msg = errBody?.error?.message || `HTTP ${res.status}`;
      return { ok: false, data: null, error: `Gemini error (${res.status}): ${msg}` };
    } catch (err) {
      return { ok: false, data: null, error: `Gemini request failed: ${err.message || "Network error"}` };
    }
  }

  if (serverConfigured && serverError) {
    return { ok: false, data: null, error: serverError };
  }
  return { ok: false, data: null, missingKey: true };
}

export async function styleOutfitWithGemini(prompt, items, settings = {}) {
  const apiKey = (settings.geminiApiKey || "").trim();
  if (apiKey.length <= 10) return null;
  const model = settings.geminiModel || "gemini-3.8-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const stylistPrompt = `You are a personal fashion stylist. Given this wardrobe catalog (JSON array of {id, name, category, colorName, season, formality, fabric}) and the user's request: "${prompt.slice(0, 300)}", pick the best matching outfit from the catalog. Return ONLY valid JSON:
{"title":"Short outfit title","occasion":"Casual|Smart Casual|Work|Evening|Travel|Active","note":"1-2 sentence styling tip","itemIds":["id1","id2",...]}
Catalog: ${JSON.stringify(items.slice(0, 60))}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: stylistPrompt }] }],
      generationConfig: { temperature: 0.4, responseMimeType: "application/json" },
    }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  return JSON.parse(text.replace(/```json|```/g, "").trim());
}

export async function analyzeGarmentImage({
  dataUrl,
  fileName = "",
  sourceType = "photo",
  sourceTimestamp = null,
  settings = {},
  indexLabel = 1,
  authToken = null,
}) {
  const localVisual = await analyzeImageVisuals(dataUrl);
  const nameHint = inferFromFilename(fileName);

  let aiResult = null;
  try {
    const srv = await analyzeViaServer(dataUrl, settings.geminiModel || "gemini-3.8-flash", "garment", authToken);
    if (srv.result) aiResult = srv.result;
  } catch {
    // ignore server unavailability
  }

  if (!aiResult && settings.geminiApiKey && settings.geminiApiKey.trim().length > 10) {
    try {
      aiResult = await analyzeWithGemini(
        dataUrl,
        settings.geminiApiKey.trim(),
        settings.geminiModel || "gemini-3.8-flash"
      );
    } catch (err) {
      console.warn("Gemini vision fallback to local analyzer:", err);
    }
  }

  const category = aiResult?.category || nameHint.category;
  const subcategory = aiResult?.subcategory || nameHint.subcategory;
  const colorName = aiResult?.colorName || localVisual.colorName;
  const colorHex = aiResult?.colorHex || localVisual.colorHex;
  const pattern = aiResult?.pattern || localVisual.pattern;
  const season = aiResult?.season || localVisual.season;
  const formality = aiResult?.formality || (category === "Footwear" ? "Casual" : "Smart Casual");
  const fabric = aiResult?.fabric || (pattern === "Textured / Knit" ? "Knit / Wool Blend" : "");

  const fallbackName =
    nameHint.cleanTitle ||
    (sourceType === "video"
      ? `${colorName} ${subcategory} #${indexLabel}`
      : `${colorName} ${subcategory === "Garment" ? "Wardrobe Piece" : subcategory}`);

  return {
    id: generateId("garment"),
    selected: true,
    name: aiResult?.name || fallbackName,
    category,
    subcategory,
    colorName,
    colorHex,
    secondaryColors: localVisual.secondaryColors,
    fabric,
    pattern,
    season,
    formality,
    brand: aiResult?.brand || "",
    size: "",
    price: "",
    tags: Array.isArray(aiResult?.tags)
      ? aiResult.tags
      : [colorName.toLowerCase(), pattern.toLowerCase().split(" ")[0], season.toLowerCase()],
    notes:
      sourceType === "video" && sourceTimestamp
        ? `Extracted from video ${fileName} at ${sourceTimestamp}.`
        : "",
    wearCount: 0,
    favorite: false,
    isDemo: false,
    sourceType,
    sourceTimestamp,
    aiAnalyzed: Boolean(aiResult),
    createdAt: Date.now() + indexLabel,
    image: dataUrl,
  };
}
