import { APP_CONFIG } from "./config.js?v=5";
import {
  clearStoredSession,
  decryptActiveBuffer,
  tryRestoreSession,
  unlockWithPassword,
} from "./crypto.js?v=5";

const cache = {
  stations: null,
  daily: null,
  series: new Map(),
  images: new Map(),
};

let rawStationsEncBuf = null;
const utf8Decoder = new TextDecoder("utf-8");

function buildUrl(staticRelPath, apiRelPath) {
  if (APP_CONFIG.DATA_MODE === "api") {
    return `${APP_CONFIG.API_BASE_URL}${apiRelPath}`;
  }
  return staticRelPath;
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Adatbetöltési hiba (${res.status}): ${url}`);
  }
  return res.json();
}

async function fetchEncryptedBuffer(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) {
    throw new Error(`Adatbetöltési hiba (${res.status}): ${url}`);
  }
  return res.arrayBuffer();
}

function decodeJsonBuffer(plainBuf) {
  return JSON.parse(utf8Decoder.decode(plainBuf));
}

export async function tryAutoUnlock() {
  if (APP_CONFIG.DATA_MODE === "api") {
    await getStationsPayload();
    return true;
  }
  rawStationsEncBuf = await fetchEncryptedBuffer("data/stations.enc");
  const plainBuf = await tryRestoreSession(rawStationsEncBuf);
  if (!plainBuf) return false;
  cache.stations = decodeJsonBuffer(plainBuf);
  return true;
}

export async function unlockApp(password, remember = true) {
  if (APP_CONFIG.DATA_MODE === "api") {
    await getStationsPayload();
    return true;
  }
  if (!rawStationsEncBuf) {
    rawStationsEncBuf = await fetchEncryptedBuffer("data/stations.enc");
  }
  const plainBuf = await unlockWithPassword(password, rawStationsEncBuf, remember);
  cache.stations = decodeJsonBuffer(plainBuf);
  return true;
}

export function logoutApp() {
  clearStoredSession();
  for (const url of cache.images.values()) {
    URL.revokeObjectURL(url);
  }
  cache.images.clear();
  cache.series.clear();
  cache.stations = null;
  cache.daily = null;
  rawStationsEncBuf = null;
}

export async function getDecryptedImageUrl(relPath) {
  if (cache.images.has(relPath)) {
    return cache.images.get(relPath);
  }
  if (APP_CONFIG.DATA_MODE === "api") {
    return relPath;
  }
  const encBuf = await fetchEncryptedBuffer(`${relPath}.enc`);
  const plainBuf = await decryptActiveBuffer(encBuf);
  const blobUrl = URL.createObjectURL(new Blob([plainBuf], { type: "image/webp" }));
  cache.images.set(relPath, blobUrl);
  return blobUrl;
}

export async function getStationsPayload() {
  if (cache.stations) return cache.stations;
  if (APP_CONFIG.DATA_MODE === "api") {
    cache.stations = await fetchJson(buildUrl("data/stations.json", "/api/stations"));
    return cache.stations;
  }
  const encBuf = rawStationsEncBuf || (await fetchEncryptedBuffer("data/stations.enc"));
  rawStationsEncBuf = encBuf;
  cache.stations = decodeJsonBuffer(await decryptActiveBuffer(encBuf));
  return cache.stations;
}

export async function getDailySummary() {
  if (cache.daily) return cache.daily;
  let raw;
  if (APP_CONFIG.DATA_MODE === "api") {
    raw = await fetchJson(buildUrl("data/daily_summary.json", "/api/daily-summary"));
  } else {
    const encBuf = await fetchEncryptedBuffer("data/daily_summary.enc");
    raw = decodeJsonBuffer(await decryptActiveBuffer(encBuf));
  }

  // Build fast lookup index: stationId -> Map(dateStr -> rowIdx)
  const dateLookup = {};
  for (const [sid, stData] of Object.entries(raw.stations)) {
    const map = new Map();
    stData.idx.forEach((dateIdx, rowPos) => {
      map.set(raw.dates[dateIdx], rowPos);
    });
    dateLookup[sid] = map;
  }
  raw._lookup = dateLookup;
  cache.daily = raw;
  return raw;
}

export async function getStationSeries(stationId) {
  if (cache.series.has(stationId)) {
    return cache.series.get(stationId);
  }
  let data;
  if (APP_CONFIG.DATA_MODE === "api") {
    data = await fetchJson(
      buildUrl(
        `data/series/${encodeURIComponent(stationId)}.json`,
        `/api/stations/${encodeURIComponent(stationId)}/series`
      )
    );
  } else {
    const encBuf = await fetchEncryptedBuffer(`data/series/${encodeURIComponent(stationId)}.enc`);
    data = decodeJsonBuffer(await decryptActiveBuffer(encBuf));
  }
  cache.series.set(stationId, data);
  return data;
}

export function getDailyValue(dailySummary, stationId, dateStr, fieldKey, statIdx = 0) {
  const lookup = dailySummary?._lookup?.[stationId];
  if (!lookup) return null;
  const pos = lookup.get(dateStr);
  if (pos === undefined) return null;
  const arr = dailySummary.stations[stationId]?.[fieldKey];
  if (!arr || !arr[pos]) return null;
  return arr[pos][statIdx];
}

export function getDailyRecord(dailySummary, stationId, dateStr) {
  const lookup = dailySummary?._lookup?.[stationId];
  if (!lookup) return null;
  const pos = lookup.get(dateStr);
  if (pos === undefined) return null;
  const st = dailySummary.stations[stationId];
  const rec = {
    date: dateStr,
    n: st.n[pos],
    dev: st.dev[pos],
  };
  for (const m of dailySummary.metrics) {
    rec[m] = st[m][pos]; // [avg, min, max] or null
  }
  return rec;
}
