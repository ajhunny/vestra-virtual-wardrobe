// Vercel Serverless Function: POST /api/analyze
// Keeps GEMINI_API_KEY private on the server.

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json({ fallback: true, reason: "GEMINI_API_KEY not configured on server" });
  }

  try {
    const { image, model = "gemini-2.5-flash", mode = "garment", prompt: customPrompt, items } = req.body || {};

    if (mode === "stylist") {
      if (!customPrompt || !Array.isArray(items)) {
        return res.status(400).json({ error: "Missing prompt or items" });
      }
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const stylistPrompt = `You are a personal fashion stylist. Given this wardrobe catalog (JSON array of {id, name, category, colorName, season, formality, fabric}) and the user's request: "${customPrompt}", pick the best matching outfit from the catalog. Return ONLY valid JSON:
{"title":"Short outfit title","occasion":"Casual|Smart Casual|Work|Evening|Travel|Active","note":"1-2 sentence styling tip","itemIds":["id1","id2",...]}
Catalog: ${JSON.stringify(items.slice(0, 60))}`;
      const geminiRes = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: stylistPrompt }] }],
          generationConfig: { temperature: 0.4, responseMimeType: "application/json" },
        }),
      });
      if (!geminiRes.ok) return res.status(502).json({ error: `Gemini API error: ${geminiRes.status}` });
      const json = await geminiRes.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      return res.status(200).json({ result: JSON.parse(text.replace(/```json|```/g, "").trim()) });
    }

    if (!image || typeof image !== "string" || !image.includes(",")) {
      return res.status(400).json({ error: "Missing base64 image data URL" });
    }

    const base64 = image.split(",")[1];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const prompt =
      mode === "label"
        ? `Read all text and care symbols on this clothing tag, care label, or receipt image and return ONLY a valid JSON object (no markdown fences) with these keys (use empty string "" if not visible):
{"brand":"Brand name","size":"Size (e.g. M, 32, US 9)","fabric":"Fabric composition (e.g. 100% Cotton)","notes":"Full wash & care instructions translated from text and laundry symbols","colorName":"Color name if printed on tag"}`
        : `Analyze the primary clothing item or accessory in this image and return ONLY a valid JSON object (no markdown fences) with these keys:
{"name":"Short editorial product name (2-5 words)","category":"Tops|Bottoms|Outerwear|Dresses|Footwear|Accessories","subcategory":"Specific type","colorName":"Single fashion color name","colorHex":"#hex","fabric":"Estimated material","pattern":"Solid|Striped|Plaid / Check|Textured / Knit|Printed|Denim","season":"All-Season|Spring|Summer|Fall|Winter","formality":"Casual|Smart Casual|Formal|Active","brand":"Visible brand or empty string","tags":["3-5 concise lowercase tags"]}`;

    const geminiRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: "image/jpeg", data: base64 } }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return res.status(502).json({ error: `Gemini API error: ${geminiRes.status}`, detail: errText });
    }

    const json = await geminiRes.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsed = JSON.parse(text.replace(/```json|```/g, "").trim());
    return res.status(200).json({ result: parsed });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Analysis failed" });
  }
}
