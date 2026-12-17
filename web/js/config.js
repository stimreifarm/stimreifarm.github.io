export const APP_CONFIG = {
  // 'static' = 0 Ft static JSON files in web/data/ (GitHub Pages / Cloudflare Pages)
  // 'api'    = Flask + PostgreSQL backend endpoints (/api/...)
  DATA_MODE: "static",
  API_BASE_URL: "",
  DEFAULT_CENTER: [47.4825, 20.7105],
  DEFAULT_ZOOM: 13,
  PARCEL_FALLBACK_DATE: "2025-07-15",
  AGRONOMIC_THRESHOLDS_C: [
    { value: 0, label: "0 °C Fagyhatár", color: "#38bdf8", dash: [5, 5] },
    { value: 8, label: "8 °C Cukorrépa / borsó", color: "#2dd4bf", dash: [4, 4] },
    { value: 10, label: "10 °C Kukorica vetés", color: "#fbbf24", dash: [6, 4] },
    { value: 12, label: "12 °C Napraforgó / szója", color: "#fb7185", dash: [3, 4] },
  ],
};

export const DEPTHS = [
  { key: "1", cm: 10, label: "10 cm" },
  { key: "2", cm: 20, label: "20 cm" },
  { key: "3", cm: 30, label: "30 cm" },
  { key: "4", cm: 50, label: "50 cm" },
];

export const MAP_METRICS = {
  vwc: {
    id: "vwc",
    label: "Talajnedvesség",
    shortLabel: "Nedvesség",
    unit: "V/V%",
    hasDepth: true,
    decimals: 1,
    domain: [5, 45],
    // Dry amber -> moist emerald -> saturated deep blue
    stops: [
      { v: 5, color: "#f59e0b", label: "5%" },
      { v: 12, color: "#eab308", label: "12%" },
      { v: 20, color: "#10b981", label: "20%" },
      { v: 30, color: "#06b6d4", label: "30%" },
      { v: 45, color: "#3b82f6", label: "45%+" },
    ],
  },
  t: {
    id: "t",
    label: "Talajhőmérséklet",
    shortLabel: "Talajhőm.",
    unit: "°C",
    hasDepth: true,
    decimals: 1,
    domain: [-2, 28],
    stops: [
      { v: -2, color: "#38bdf8", label: "-2 °C" },
      { v: 5, color: "#22d3ee", label: "5 °C" },
      { v: 12, color: "#4ade80", label: "12 °C" },
      { v: 20, color: "#f59e0b", label: "20 °C" },
      { v: 28, color: "#f43f5e", label: "28 °C" },
    ],
  },
  temp_0cm: {
    id: "temp_0cm",
    label: "Felszíni hőmérséklet (0 cm)",
    shortLabel: "Felszín",
    unit: "°C",
    hasDepth: false,
    decimals: 1,
    domain: [-5, 35],
    stops: [
      { v: -5, color: "#38bdf8", label: "-5 °C" },
      { v: 5, color: "#22d3ee", label: "5 °C" },
      { v: 15, color: "#4ade80", label: "15 °C" },
      { v: 25, color: "#f59e0b", label: "25 °C" },
      { v: 35, color: "#f43f5e", label: "35 °C" },
    ],
  },
  air_temp: {
    id: "air_temp",
    label: "Levegő hőmérséklet",
    shortLabel: "Levegő",
    unit: "°C",
    hasDepth: false,
    decimals: 1,
    domain: [-5, 35],
    stops: [
      { v: -5, color: "#38bdf8", label: "-5 °C" },
      { v: 5, color: "#22d3ee", label: "5 °C" },
      { v: 15, color: "#4ade80", label: "15 °C" },
      { v: 25, color: "#f59e0b", label: "25 °C" },
      { v: 35, color: "#f43f5e", label: "35 °C" },
    ],
  },
  air_rh: {
    id: "air_rh",
    label: "Levegő páratartalom",
    shortLabel: "Páratart.",
    unit: "%",
    hasDepth: false,
    decimals: 0,
    domain: [30, 100],
    stops: [
      { v: 30, color: "#f59e0b", label: "30%" },
      { v: 50, color: "#84cc16", label: "50%" },
      { v: 70, color: "#14b8a6", label: "70%" },
      { v: 85, color: "#38bdf8", label: "85%" },
      { v: 100, color: "#6366f1", label: "100%" },
    ],
  },
  ec: {
    id: "ec",
    label: "Vezetőképesség (EC)",
    shortLabel: "EC",
    unit: "EC",
    hasDepth: true,
    decimals: 0,
    // Log-like visual stops to cover sand (~10k) through szolonyec (~1.5M)
    logScale: true,
    domain: [3000, 1200000],
    stops: [
      { v: 5000, color: "#34d399", label: "5k" },
      { v: 25000, color: "#a3e635", label: "25k" },
      { v: 100000, color: "#fbbf24", label: "100k" },
      { v: 400000, color: "#fb923c", label: "400k" },
      { v: 1200000, color: "#f43f5e", label: "1.2M+" },
    ],
  },
};

export function getMetricFieldKey(metricId, depthKey) {
  const meta = MAP_METRICS[metricId];
  if (!meta) return "vwc1";
  return meta.hasDepth ? `${metricId}${depthKey}` : metricId;
}

export function interpolateColor(metricId, value) {
  const meta = MAP_METRICS[metricId];
  if (value == null || Number.isNaN(value) || !meta) return "#64748b";
  const stops = meta.stops;
  const val = meta.logScale ? Math.log10(Math.max(1, value)) : value;

  const stopVals = stops.map((s) => (meta.logScale ? Math.log10(Math.max(1, s.v)) : s.v));
  if (val <= stopVals[0]) return stops[0].color;
  if (val >= stopVals[stopVals.length - 1]) return stops[stops.length - 1].color;

  for (let i = 0; i < stopVals.length - 1; i++) {
    if (val >= stopVals[i] && val <= stopVals[i + 1]) {
      const t = (val - stopVals[i]) / (stopVals[i + 1] - stopVals[i]);
      return lerpHexColor(stops[i].color, stops[i + 1].color, t);
    }
  }
  return stops[0].color;
}

function lerpHexColor(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

export function formatMetricValue(metricId, val) {
  if (val == null || Number.isNaN(val)) return "–";
  const meta = MAP_METRICS[metricId];
  if (metricId === "ec") {
    if (val >= 1000000) return `${(val / 1000000).toFixed(2)}M`;
    if (val >= 10000) return `${Math.round(val / 1000)}k`;
    return `${Math.round(val)}`;
  }
  return Number(val).toFixed(meta?.decimals ?? 1).replace(".", ",");
}

export const PERIOD_PRESETS = [
  { id: "all", label: "Teljes időszak", from: "2025-05-15", to: "2026-11-05" },
  { id: "summer25", label: "2025 nyár", from: "2025-06-01", to: "2025-08-31" },
  { id: "autumn25", label: "2025 ősz", from: "2025-09-01", to: "2025-11-30" },
  { id: "winter25", label: "2025/26 tél", from: "2025-12-01", to: "2026-02-28" },
  { id: "spring26", label: "2026 tavasz", from: "2026-03-01", to: "2026-05-31" },
  { id: "summer26", label: "2026 nyár", from: "2026-06-01", to: "2026-08-31" },
];
