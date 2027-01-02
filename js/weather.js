/* ============================================================
   Vestra — Weather-Synced Forecast (Open-Meteo, No API Key)
   ============================================================ */

const WEATHER_CACHE_KEY = "vestra_weather_v1";

const WMO_CODES = {
  0: { label: "Clear sky", icon: "sun", rainy: false },
  1: { label: "Mostly clear", icon: "sun", rainy: false },
  2: { label: "Partly cloudy", icon: "partly", rainy: false },
  3: { label: "Overcast", icon: "cloud", rainy: false },
  45: { label: "Foggy", icon: "cloud", rainy: false },
  48: { label: "Freezing fog", icon: "cloud", rainy: false },
  51: { label: "Light drizzle", icon: "rain", rainy: true },
  53: { label: "Drizzle", icon: "rain", rainy: true },
  55: { label: "Heavy drizzle", icon: "rain", rainy: true },
  61: { label: "Light rain", icon: "rain", rainy: true },
  63: { label: "Rain", icon: "rain", rainy: true },
  65: { label: "Heavy rain", icon: "rain", rainy: true },
  71: { label: "Light snow", icon: "snow", rainy: true },
  73: { label: "Snow", icon: "snow", rainy: true },
  75: { label: "Heavy snow", icon: "snow", rainy: true },
  80: { label: "Rain showers", icon: "rain", rainy: true },
  81: { label: "Showers", icon: "rain", rainy: true },
  82: { label: "Heavy showers", icon: "rain", rainy: true },
  95: { label: "Thunderstorm", icon: "storm", rainy: true },
};

export function loadWeatherCache() {
  try {
    return JSON.parse(localStorage.getItem(WEATHER_CACHE_KEY) || "null");
  } catch {
    return null;
  }
}

export function saveWeatherCache(data) {
  try {
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(data));
  } catch {}
}

export function describeWeatherCode(code) {
  return WMO_CODES[code] || { label: "Mild", icon: "partly", rainy: false };
}

export function getWeatherSeasonProfile(tempC, rainy, precipProb = 0) {
  const isWet = rainy || precipProb >= 35;
  if (tempC < 10) {
    return {
      season: "Winter",
      needsOuterwear: true,
      isWet,
      tip: isWet
        ? "Cold & wet — layer a warm knit under weather-resistant outerwear."
        : "Chilly day — reach for cozy knits and structured outerwear.",
    };
  }
  if (tempC < 18) {
    return {
      season: "Fall",
      needsOuterwear: true,
      isWet,
      tip: isWet
        ? "Cool & rainy — a trench or jacket over breathable layers works best."
        : "Crisp weather — ideal for light layering and loafers or sneakers.",
    };
  }
  if (tempC < 25) {
    return {
      season: "Spring",
      needsOuterwear: isWet,
      isWet,
      tip: isWet
        ? "Mild with rain chance — keep a light outer layer handy."
        : "Comfortable temperatures — easy single-layer shirt or dress weather.",
    };
  }
  return {
    season: "Summer",
    needsOuterwear: false,
    isWet,
    tip: isWet
      ? "Warm & humid showers — lightweight breathable fabrics and easy shoes."
      : "Warm & bright — stick to linen, cotton tees, or breathable dresses.",
  };
}

export async function geocodeCity(cityName) {
  const q = (cityName || "").trim();
  if (!q) throw new Error("Enter a city name.");
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Could not look up city.");
  const data = await res.json();
  const hit = data?.results?.[0];
  if (!hit) throw new Error(`City "${q}" not found.`);
  return {
    lat: hit.latitude,
    lon: hit.longitude,
    city: hit.name,
    region: hit.admin1 || hit.country || "",
  };
}

export async function reverseGeocode(lat, lon) {
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`
    );
    if (res.ok) {
      const data = await res.json();
      const city = data.city || data.locality || data.principalSubdivision;
      if (city) return city;
    }
  } catch {}
  return `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
}

export async function fetchForecast(lat, lon, city = "Local") {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=precipitation_probability_max,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Weather service unavailable.");
  const json = await res.json();
  const current = json.current || {};
  const daily = json.daily || {};
  const info = describeWeatherCode(current.weather_code);
  const payload = {
    lat,
    lon,
    city,
    tempC: Math.round(current.temperature_2m ?? 20),
    feelsLikeC: Math.round(current.apparent_temperature ?? current.temperature_2m ?? 20),
    windKmh: Math.round(current.wind_speed_10m ?? 0),
    code: current.weather_code ?? 0,
    condition: info.label,
    icon: info.icon,
    rainy: info.rainy,
    precipProb: daily.precipitation_probability_max?.[0] ?? 0,
    highC: Math.round(daily.temperature_2m_max?.[0] ?? current.temperature_2m ?? 22),
    lowC: Math.round(daily.temperature_2m_min?.[0] ?? current.temperature_2m ?? 15),
    fetchedAt: Date.now(),
  };
  saveWeatherCache(payload);
  return payload;
}

export function pickWeatherOutfit(items, weather) {
  if (!items.length || !weather) return [];
  const profile = getWeatherSeasonProfile(weather.tempC, weather.rainy, weather.precipProb);
  const matchScore = (item) => {
    let score = 0;
    if (item.season === profile.season) score += 4;
    else if (item.season === "All-Season") score += 2;
    if (profile.isWet && item.tags?.some((t) => /rain|water|trench|boot|jacket/i.test(t))) score += 3;
    if (profile.isWet && /trench|coat|jacket|boot/i.test(item.subcategory || item.name || "")) score += 2;
    if (item.favorite) score += 1;
    // small random tiebreaker for shuffle variety
    score += Math.random() * 2.5;
    return score;
  };
  const pickBest = (cat) => {
    const pool = items.filter((i) => i.category === cat);
    if (!pool.length) return null;
    return [...pool].sort((a, b) => matchScore(b) - matchScore(a))[0];
  };

  const useDress = !profile.needsOuterwear && profile.season === "Summer" && Math.random() < 0.3 && items.some((i) => i.category === "Dresses");
  const picks = [
    profile.needsOuterwear ? pickBest("Outerwear") : null,
    useDress ? null : pickBest("Tops"),
    useDress ? null : pickBest("Bottoms"),
    useDress ? pickBest("Dresses") : null,
    pickBest("Footwear"),
    pickBest("Accessories"),
  ].filter(Boolean);

  return picks;
}
