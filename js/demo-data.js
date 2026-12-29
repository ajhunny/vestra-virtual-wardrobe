/* ============================================================
   Vestra — Curated Starter Wardrobe (Inline Studio SVG Cards)
   ============================================================ */

function svgCard(bg, bodySvg) {
  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 480" width="360" height="480">
    <defs>
      <radialGradient id="g" cx="50%" cy="38%" r="72%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.55" />
        <stop offset="100%" stop-color="${bg}" stop-opacity="1" />
      </radialGradient>
      <filter id="shadow" x="-15%" y="-10%" width="130%" height="130%">
        <feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#1b1916" flood-opacity="0.14"/>
      </filter>
    </defs>
    <rect width="360" height="480" fill="${bg}"/>
    <rect width="360" height="480" fill="url(#g)"/>
    <g filter="url(#shadow)">
      ${bodySvg}
    </g>
  </svg>`.trim();
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const garmentSvgs = {
  shirt: (fill, accent = "#d7d2c9") => `
    <path d="M128 118 L156 100 L180 124 L204 100 L232 118 L286 154 L264 202 L238 186 L238 352 L122 352 L122 186 L96 202 L74 154 Z" fill="${fill}" stroke="rgba(0,0,0,0.08)" stroke-width="2"/>
    <path d="M156 100 L180 144 L204 100 L180 116 Z" fill="${accent}" opacity="0.55"/>
    <line x1="180" y1="144" x2="180" y2="352" stroke="rgba(0,0,0,0.12)" stroke-width="2"/>
    <circle cx="180" cy="176" r="2.6" fill="rgba(0,0,0,0.28)"/>
    <circle cx="180" cy="212" r="2.6" fill="rgba(0,0,0,0.28)"/>
    <circle cx="180" cy="248" r="2.6" fill="rgba(0,0,0,0.28)"/>
    <circle cx="180" cy="284" r="2.6" fill="rgba(0,0,0,0.28)"/>
  `,
  knit: (fill, rib = "rgba(0,0,0,0.08)") => `
    <path d="M126 118 Q180 142 234 118 L292 162 L274 282 L242 276 L242 198 L236 356 L124 356 L118 198 L118 276 L86 282 L68 162 Z" fill="${fill}" stroke="rgba(0,0,0,0.08)" stroke-width="2"/>
    <path d="M138 118 Q180 148 222 118" fill="none" stroke="${rib}" stroke-width="10" stroke-linecap="round"/>
    <rect x="124" y="338" width="112" height="18" rx="4" fill="${rib}"/>
    <line x1="152" y1="156" x2="152" y2="334" stroke="rgba(255,255,255,0.22)" stroke-width="2" stroke-dasharray="4 6"/>
    <line x1="180" y1="156" x2="180" y2="334" stroke="rgba(255,255,255,0.22)" stroke-width="2" stroke-dasharray="4 6"/>
    <line x1="208" y1="156" x2="208" y2="334" stroke="rgba(255,255,255,0.22)" stroke-width="2" stroke-dasharray="4 6"/>
  `,
  tee: (fill, stripe = null) => `
    <path d="M132 120 Q180 146 228 120 L282 152 L262 196 L236 184 L236 346 L124 346 L124 184 L98 196 L78 152 Z" fill="${fill}" stroke="rgba(0,0,0,0.07)" stroke-width="2"/>
    ${stripe ? `
      <rect x="124" y="192" width="112" height="10" fill="${stripe}" opacity="0.82"/>
      <rect x="124" y="220" width="112" height="10" fill="${stripe}" opacity="0.82"/>
      <rect x="124" y="248" width="112" height="10" fill="${stripe}" opacity="0.82"/>
      <rect x="124" y="276" width="112" height="10" fill="${stripe}" opacity="0.82"/>
      <rect x="124" y="304" width="112" height="10" fill="${stripe}" opacity="0.82"/>
    ` : ""}
    <path d="M138 120 Q180 150 222 120" fill="none" stroke="rgba(0,0,0,0.1)" stroke-width="5"/>
  `,
  trousers: (fill, seam = "rgba(0,0,0,0.12)") => `
    <path d="M126 106 L234 106 L246 376 L192 376 L180 202 L168 376 L114 376 Z" fill="${fill}" stroke="rgba(0,0,0,0.08)" stroke-width="2"/>
    <rect x="124" y="106" width="112" height="22" rx="3" fill="${seam}"/>
    <line x1="180" y1="128" x2="180" y2="178" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
    <line x1="152" y1="146" x2="142" y2="366" stroke="rgba(255,255,255,0.16)" stroke-width="1.6"/>
    <line x1="208" y1="146" x2="218" y2="366" stroke="rgba(255,255,255,0.16)" stroke-width="1.6"/>
  `,
  trench: (fill, belt = "#9c7b56") => `
    <path d="M126 92 L156 80 L180 112 L204 80 L234 92 L292 142 L268 308 L244 304 L244 190 L254 394 L106 394 L116 190 L116 304 L92 308 L68 142 Z" fill="${fill}" stroke="rgba(0,0,0,0.1)" stroke-width="2"/>
    <path d="M156 80 L180 162 L134 134 Z" fill="rgba(0,0,0,0.08)"/>
    <path d="M204 80 L180 162 L226 134 Z" fill="rgba(0,0,0,0.08)"/>
    <rect x="114" y="218" width="132" height="16" rx="4" fill="${belt}"/>
    <rect x="171" y="214" width="18" height="24" rx="3" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="2.5"/>
    <circle cx="164" cy="180" r="3.5" fill="rgba(0,0,0,0.34)"/>
    <circle cx="196" cy="180" r="3.5" fill="rgba(0,0,0,0.34)"/>
    <circle cx="164" cy="256" r="3.5" fill="rgba(0,0,0,0.34)"/>
    <circle cx="196" cy="256" r="3.5" fill="rgba(0,0,0,0.34)"/>
  `,
  jacket: (fill) => `
    <path d="M124 110 L158 96 L180 124 L202 96 L236 110 L290 156 L270 296 L242 292 L240 198 L236 336 L124 336 L120 198 L118 292 L90 296 L70 156 Z" fill="${fill}" stroke="rgba(255,255,255,0.12)" stroke-width="2"/>
    <line x1="180" y1="124" x2="180" y2="336" stroke="rgba(255,255,255,0.18)" stroke-width="2"/>
    <path d="M138 190 L166 190 L166 226 L138 226 Z" fill="rgba(255,255,255,0.08)"/>
    <path d="M194 190 L222 190 L222 226 L194 226 Z" fill="rgba(255,255,255,0.08)"/>
    <circle cx="180" cy="162" r="3" fill="rgba(255,255,255,0.45)"/>
    <circle cx="180" cy="212" r="3" fill="rgba(255,255,255,0.45)"/>
    <circle cx="180" cy="262" r="3" fill="rgba(255,255,255,0.45)"/>
  `,
  dress: (fill) => `
    <path d="M148 94 L162 94 L168 148 L192 148 L198 94 L212 94 L224 176 L268 386 Q180 404 92 386 L136 176 Z" fill="${fill}" stroke="rgba(0,0,0,0.08)" stroke-width="2"/>
    <rect x="136" y="198" width="88" height="7" rx="3" fill="rgba(255,255,255,0.28)"/>
    <path d="M168 148 Q180 172 192 148" fill="none" stroke="rgba(0,0,0,0.14)" stroke-width="2"/>
  `,
  sneaker: (fill, sole = "#e8e3da") => `
    <g transform="translate(0, 26)">
      <path d="M72 260 L92 196 L154 214 L214 196 L288 238 Q298 248 292 272 L68 272 Q66 266 72 260 Z" fill="${fill}" stroke="rgba(0,0,0,0.1)" stroke-width="2"/>
      <path d="M64 270 L294 270 Q296 290 282 292 L78 292 Q62 290 64 270 Z" fill="${sole}" stroke="rgba(0,0,0,0.08)" stroke-width="2"/>
      <line x1="158" y1="218" x2="188" y2="230" stroke="rgba(0,0,0,0.22)" stroke-width="3" stroke-linecap="round"/>
      <line x1="176" y1="212" x2="206" y2="224" stroke="rgba(0,0,0,0.22)" stroke-width="3" stroke-linecap="round"/>
      <line x1="194" y1="206" x2="224" y2="218" stroke="rgba(0,0,0,0.22)" stroke-width="3" stroke-linecap="round"/>
    </g>
  `,
  bag: (fill, hardware = "#c7a96d") => `
    <g transform="translate(0, 20)">
      <path d="M138 192 C138 124 222 124 222 192" fill="none" stroke="${fill}" stroke-width="16" stroke-linecap="round"/>
      <path d="M108 192 L252 192 L268 326 Q268 340 254 340 L106 340 Q92 340 92 326 Z" fill="${fill}" stroke="rgba(0,0,0,0.12)" stroke-width="2"/>
      <path d="M108 192 L252 192 L240 248 Q180 264 120 248 Z" fill="rgba(255,255,255,0.08)"/>
      <circle cx="180" cy="252" r="7" fill="${hardware}"/>
    </g>
  `,
  loafer: (fill) => `
    <g transform="translate(0, 28)">
      <path d="M74 248 L96 196 L158 206 L216 218 L286 244 Q298 256 286 274 L74 274 Z" fill="${fill}" stroke="rgba(0,0,0,0.14)" stroke-width="2"/>
      <path d="M72 272 L134 272 L132 292 L76 292 Z" fill="#1e1b18"/>
      <path d="M142 272 L288 272 L280 286 L142 286 Z" fill="#2c2622"/>
      <rect x="172" y="216" width="38" height="10" rx="5" fill="rgba(255,255,255,0.18)"/>
    </g>
  `,
};

export function createDemoItems() {
  const now = Date.now();
  const day = 86400000;

  return [
    {
      id: "demo_01",
      name: "Relaxed Linen Oxford Shirt",
      category: "Tops",
      subcategory: "Button-Down Shirt",
      colorName: "Ivory",
      colorHex: "#f3efe6",
      secondaryColors: ["#e2dcd0"],
      fabric: "European Linen",
      pattern: "Solid",
      season: "Spring",
      formality: "Smart Casual",
      brand: "Studio Atelier",
      size: "M",
      price: 118,
      tags: ["capsule", "breathable", "layering"],
      notes: "Cold gentle wash, hang dry slightly damp for effortless drape.",
      wearCount: 14,
      favorite: true,
      isDemo: true,
      sourceType: "photo",
      createdAt: now - day * 1,
      image: svgCard("#ece8e1", garmentSvgs.shirt("#faf8f3", "#ded8cc")),
    },
    {
      id: "demo_02",
      name: "Belted Classic Trench Coat",
      category: "Outerwear",
      subcategory: "Trench Coat",
      colorName: "Camel",
      colorHex: "#c29b70",
      secondaryColors: ["#96724c"],
      fabric: "Cotton Gabardine",
      pattern: "Solid",
      season: "Fall",
      formality: "Smart Casual",
      brand: "Maison Nord",
      size: "M",
      price: 340,
      tags: ["outerwear", "timeless", "rain"],
      notes: "Iconic transition layer over knitwear or tailored suiting.",
      wearCount: 9,
      favorite: true,
      isDemo: true,
      sourceType: "photo",
      createdAt: now - day * 2,
      image: svgCard("#ede6dc", garmentSvgs.trench("#c49e74", "#8c6943")),
    },
    {
      id: "demo_03",
      name: "Selvedge Wide-Leg Denim",
      category: "Bottoms",
      subcategory: "Jeans",
      colorName: "Indigo",
      colorHex: "#314968",
      secondaryColors: ["#23344a"],
      fabric: "14oz Japanese Denim",
      pattern: "Denim",
      season: "All-Season",
      formality: "Casual",
      brand: "Kuroki Mills",
      size: "30",
      price: 195,
      tags: ["everyday", "capsule", "selvedge"],
      notes: "High rise with relaxed straight fall. Spot clean to preserve dye.",
      wearCount: 22,
      favorite: true,
      isDemo: true,
      sourceType: "photo",
      createdAt: now - day * 3,
      image: svgCard("#e6eaef", garmentSvgs.trousers("#314968", "#23344a")),
    },
    {
      id: "demo_04",
      name: "Ribbed Merino Crewneck",
      category: "Tops",
      subcategory: "Sweater",
      colorName: "Sage",
      colorHex: "#7c907f",
      secondaryColors: ["#5f7262"],
      fabric: "Merino Wool",
      pattern: "Textured / Knit",
      season: "Winter",
      formality: "Smart Casual",
      brand: "Oslo Knit",
      size: "M",
      price: 145,
      tags: ["warm", "minimal", "soft"],
      notes: "Fold flat to prevent shoulder stretch. Hand wash wool detergent.",
      wearCount: 11,
      favorite: false,
      isDemo: true,
      sourceType: "photo",
      createdAt: now - day * 4,
      image: svgCard("#e8ede8", garmentSvgs.knit("#7c907f", "rgba(40,56,42,0.16)")),
    },
    {
      id: "demo_05",
      name: "Slip Midi Dress",
      category: "Dresses",
      subcategory: "Midi Dress",
      colorName: "Terracotta",
      colorHex: "#b8634a",
      secondaryColors: ["#994d36"],
      fabric: "Silk Satin",
      pattern: "Solid",
      season: "Summer",
      formality: "Formal",
      brand: "Solène",
      size: "S",
      price: 210,
      tags: ["evening", "wedding", "silk"],
      notes: "Bias cut with adjustable straps. Steam gently before wearing.",
      wearCount: 4,
      favorite: true,
      isDemo: true,
      sourceType: "video",
      sourceTimestamp: "0:08",
      createdAt: now - day * 5,
      image: svgCard("#f2e7e2", garmentSvgs.dress("#b8634a")),
    },
    {
      id: "demo_06",
      name: "Tailored Pleated Trousers",
      category: "Bottoms",
      subcategory: "Trousers",
      colorName: "Sand",
      colorHex: "#cbbca4",
      secondaryColors: ["#b19f84"],
      fabric: "Wool Blend",
      pattern: "Solid",
      season: "All-Season",
      formality: "Smart Casual",
      brand: "Vesper",
      size: "30",
      price: 165,
      tags: ["office", "tailored", "neutral"],
      notes: "Double front pleats; pairs cleanly with loafers or minimalist sneakers.",
      wearCount: 16,
      favorite: false,
      isDemo: true,
      sourceType: "photo",
      createdAt: now - day * 6,
      image: svgCard("#efeae2", garmentSvgs.trousers("#cbbca4", "#a8977d")),
    },
    {
      id: "demo_07",
      name: "Breton Striped Heavy Tee",
      category: "Tops",
      subcategory: "T-Shirt",
      colorName: "Navy",
      colorHex: "#243147",
      secondaryColors: ["#f7f5f0"],
      fabric: "Organic Cotton",
      pattern: "Striped",
      season: "Summer",
      formality: "Casual",
      brand: "Côte",
      size: "M",
      price: 68,
      tags: ["coastal", "weekend", "stripes"],
      notes: "Boxy heavyweight jersey with timeless marinière stripe.",
      wearCount: 18,
      favorite: false,
      isDemo: true,
      sourceType: "photo",
      createdAt: now - day * 7,
      image: svgCard("#e9ecf0", garmentSvgs.tee("#f6f3ed", "#243147")),
    },
    {
      id: "demo_08",
      name: "Minimal Court Sneakers",
      category: "Footwear",
      subcategory: "Sneakers",
      colorName: "White",
      colorHex: "#f4f2ed",
      secondaryColors: ["#d9d4c9"],
      fabric: "Full-Grain Leather",
      pattern: "Solid",
      season: "All-Season",
      formality: "Casual",
      brand: "Arden",
      size: "42",
      price: 185,
      tags: ["everyday", "travel", "leather"],
      notes: "Keep cedar shoe trees inside after wear. Wipe clean with damp cloth.",
      wearCount: 29,
      favorite: true,
      isDemo: true,
      sourceType: "photo",
      createdAt: now - day * 8,
      image: svgCard("#eeece8", garmentSvgs.sneaker("#f8f7f4", "#e3ddd2")),
    },
    {
      id: "demo_09",
      name: "Structured Chore Jacket",
      category: "Outerwear",
      subcategory: "Work Jacket",
      colorName: "Charcoal",
      colorHex: "#313235",
      secondaryColors: ["#222326"],
      fabric: "Brushed Twill",
      pattern: "Solid",
      season: "Fall",
      formality: "Casual",
      brand: "Atelier Work",
      size: "M",
      price: 175,
      tags: ["layering", "utility", "monochrome"],
      notes: "Roomy patch pockets; easy outer layer over tees or Oxford shirts.",
      wearCount: 12,
      favorite: false,
      isDemo: true,
      sourceType: "video",
      sourceTimestamp: "0:14",
      createdAt: now - day * 9,
      image: svgCard("#e8e8e9", garmentSvgs.jacket("#333438")),
    },
    {
      id: "demo_10",
      name: "Penny Leather Loafers",
      category: "Footwear",
      subcategory: "Loafers",
      colorName: "Espresso",
      colorHex: "#493126",
      secondaryColors: ["#2b1c15"],
      fabric: "Calfskin Leather",
      pattern: "Solid",
      season: "All-Season",
      formality: "Formal",
      brand: "Bologna",
      size: "42",
      price: 260,
      tags: ["office", "classic", "leather"],
      notes: "Condition twice a season with neutral beeswax cream.",
      wearCount: 8,
      favorite: false,
      isDemo: true,
      sourceType: "photo",
      createdAt: now - day * 10,
      image: svgCard("#eee7e3", garmentSvgs.loafer("#4a3226")),
    },
    {
      id: "demo_11",
      name: "Everyday Saddle Tote",
      category: "Accessories",
      subcategory: "Handbag",
      colorName: "Burgundy",
      colorHex: "#6f2e38",
      secondaryColors: ["#c7a96d"],
      fabric: "Pebbled Leather",
      pattern: "Solid",
      season: "All-Season",
      formality: "Smart Casual",
      brand: "Marais",
      size: "One Size",
      price: 295,
      tags: ["leather", "office", "statement"],
      notes: "Brushed gold clasp; fits a 13-inch laptop and daily essentials.",
      wearCount: 19,
      favorite: true,
      isDemo: true,
      sourceType: "photo",
      createdAt: now - day * 11,
      image: svgCard("#f0e6e7", garmentSvgs.bag("#6f2e38", "#d2b372")),
    },
    {
      id: "demo_12",
      name: "Relaxed Cashmere Knit",
      category: "Tops",
      subcategory: "Sweater",
      colorName: "Oatmeal",
      colorHex: "#dfd4c3",
      secondaryColors: ["#c4b7a3"],
      fabric: "100% Cashmere",
      pattern: "Textured / Knit",
      season: "Winter",
      formality: "Casual",
      brand: "Alba",
      size: "M",
      price: 240,
      tags: ["luxury", "neutral", "winter"],
      notes: "Comb gently with a cashmere brush after heavy wear.",
      wearCount: 10,
      favorite: false,
      isDemo: true,
      sourceType: "photo",
      createdAt: now - day * 12,
      image: svgCard("#f0ece5", garmentSvgs.knit("#dfd4c3", "rgba(120,104,84,0.16)")),
    },
  ];
}
