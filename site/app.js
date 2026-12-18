"use strict";
const $app = document.getElementById("app");
const IN = 2.54, DAYS = 10, PAST = 2, BIG = 6;
const MODELS = [["ecmwf_ifs025", "European (ECMWF)"], ["gfs_seamless", "American (GFS)"], ["gem_seamless", "Canadian (GEM)"]];
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem("snowstake:" + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem("snowstake:" + k, JSON.stringify(v)); } catch {} },
};
let state = { open: null, band: 0, day: 0, span: [3, 5, 10].includes(store.get("span")) ? store.get("span") : 5,
  forecast: null, ground: store.get("ground"), extra: {}, busy: false, error: "" };

/* ---------- time ---------- */
const pad = n => String(n).padStart(2, "0");
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
// Local clock at the mountain as "2026-12-17T17:00"
const localAt = (ms, off) => new Date(ms + off * 1000).toISOString().slice(0, 13) + ":00";
// A ski day runs 6 PM the evening before to 6 PM, and is named for its daytime.
const skiDate = at => +at.slice(11, 13) >= 18 ? addDays(at.slice(0, 10), 1) : at.slice(0, 10);
const isNight = at => { const h = +at.slice(11, 13); return h >= 18 || h < 6; };
const c2f = c => c * 9 / 5 + 32;

/* ---------- snow maths ---------- */
// One hour: snow (cm), and how much of the water fell as snow vs rain (mm).
// Whistler splits rain from snow by wet-bulb temperature at each elevation. Elsewhere the model decides how much
// water fell as snow, and each mountain's `ratio` (picked by the Snow ratio check) turns that water into snow:
// "kuchera" (Kuchera ratio), "temp" (8 to 15:1 by temperature), or none (the model's own snowfall, about 7:1).
const LEVELS = [1000, 925, 850, 700, 600, 500];
const LEVEL_VARS = LEVELS.map(l => `temperature_${l}hPa`).join() + ",surface_pressure";
const tempRatio = c => Math.min(15, Math.max(8, 10 - c * 0.6));    // colder snow is fluffier
// Kuchera: from the warmest temperature (K) between the ground and 500 hPa. Same formula as scripts/ratio-check.mjs.
const kucheraRatio = k => Math.max(0, k > 271.16 ? 12 + 2 * (271.16 - k) : 12 + (271.16 - k));
function splitHour(byElev, p, s, t, wb, ratio) {
  p = p || 0; s = s || 0;
  if (!byElev || t == null) { const sw = Math.min(p, s / 0.7); return { snow: ratio == null ? s : sw * ratio / 10, snowWater: sw, rain: Math.max(0, p - sw) }; }
  if (wb == null) wb = t;
  const frac = Math.min(1, Math.max(0, 1.5 - wb));                 // all snow at 0.5C and below, all rain at 1.5C
  return { snow: p * frac * tempRatio(t) / 10, snowWater: p * frac, rain: p * (1 - frac) };
}
// The Kuchera ratio for hour i, or the temperature-based ratio if the upper-air temperatures are missing.
function hourRatio(h, suffix, i, t, ft) {
  if (t == null) return null;
  const sp = h["surface_pressure" + suffix]?.[i] ?? 1013.25 * Math.exp(-ft * .3048 / 8400);
  const temps = LEVELS.filter(l => l < sp).map(l => h[`temperature_${l}hPa` + suffix]?.[i]).filter(v => v != null);
  return temps.length >= 2 ? kucheraRatio(Math.max(t, ...temps) + 273.15) : tempRatio(t);
}
const sum = (a, k) => a.reduce((n, x) => n + (x[k] || 0), 0);
// Snow, mix or rain, by how much of the water fell as snow. Orange for any 6"+ day.
function kind(x) {
  const w = x.snowWater + x.rain;
  if (w < .005) return "";
  const share = x.snowWater / w;
  return share >= .85 ? "snow" : share <= .15 ? "rain" : "mix";
}
// Group hours into ski days, starting with the one under way now.
function skiDays(hours, now) {
  const first = skiDate(now);
  return Array.from({ length: DAYS }, (_, n) => {
    const date = addDays(first, n), hs = hours.filter(x => skiDate(x.at) === date);
    const half = night => { const h = hs.filter(x => isNight(x.at) === night); return { snow: sum(h, "snow"), snowWater: sum(h, "snowWater"), rain: sum(h, "rain") }; };
    const f = hs.map(x => x.f).filter(x => x != null), w = hs.map(x => x.mph).filter(x => x != null);
    const d = { date, hours: hs, missing: !hs.length || hs.every(x => x.missing), snow: sum(hs, "snow"), snowWater: sum(hs, "snowWater"), rain: sum(hs, "rain"),
      night: half(true), day: half(false), hi: f.length ? Math.max(...f) : null, lo: f.length ? Math.min(...f) : null, gust: w.length ? Math.max(...w) : null };
    d.kind = d.snow >= BIG ? "big" : kind(d);
    return d;
  });
}
// One Open-Meteo location into hours and ski days. Amounts cover the hour before each timestamp.
function digest(loc, byElev, suffix = "", method) {
  const h = loc.hourly, g = k => h[k + suffix] || [];
  const [P, S, T, W, G] = ["precipitation", "snowfall", "temperature_2m", "wet_bulb_temperature_2m", "wind_gusts_10m"].map(g);
  const now = localAt(Date.now(), loc.utc_offset_seconds), ft = (loc.elevation ?? 0) / .3048;
  const hours = h.time.slice(1).map((end, k) => {
    const i = k + 1, ratio = byElev || T[i] == null ? null : method === "kuchera" ? hourRatio(h, suffix, i, T[i], ft) : method === "temp" ? tempRatio(T[i]) : null;
    const r = splitHour(byElev, P[i], S[i], T[i], W[i], ratio);
    return { at: h.time[i - 1], missing: P[i] == null && S[i] == null, snow: r.snow / IN, snowWater: r.snowWater / 25.4, rain: r.rain / 25.4,
      f: T[i] == null ? null : c2f(T[i]), wbC: W[i] ?? null, mph: G[i] ?? null };
  });
  const ni = hours.findIndex(x => x.at >= now), past = ni < 0 ? [] : hours.slice(Math.max(0, ni - 24), ni);
  return { now, off: loc.utc_offset_seconds, days: skiDays(hours, now), last24: sum(past, "snow"), next72: ni < 0 ? [] : hours.slice(ni, ni + 72) };
}
const total = (d, n) => sum(d.days.slice(0, n), "snow");
const quantile = (a, q) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };

// Ensemble: every run of the European and American ensembles, run through the same snow maths.
function digestEnsemble(j, byElev, method) {
  const h = j.hourly, runs = [];
  for (const k of Object.keys(h)) {
    if (!k.startsWith("precipitation")) continue;
    const rest = k.slice(13), hourly = { time: h.time };
    for (const v of ["precipitation", "snowfall", "temperature_2m", ...LEVEL_VARS.split(",")]) if (h[v + rest]) hourly[v] = h[v + rest];
    const d = digest({ utc_offset_seconds: j.utc_offset_seconds, elevation: j.elevation, hourly }, byElev, "", method);
    runs.push(d.days.map(x => x.missing ? null : x.snow));
  }
  const odds = Array.from({ length: DAYS }, (_, n) => { const v = runs.map(r => r[n]).filter(x => x != null); return v.length < 10 ? null : v.filter(x => x >= BIG).length / v.length; });
  const range = n => { const v = runs.filter(r => r.slice(0, n).every(x => x != null)).map(r => r.slice(0, n).reduce((a, b) => a + b, 0)); return v.length < 10 ? null : [quantile(v, .25), quantile(v, .75)]; };
  return { count: runs.length, odds, ranges: { 3: range(3), 5: range(5), 10: range(10) } };
}

/* ---------- data ---------- */
async function getJSON(url, ms = 20000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal, headers: url.includes("weather.gov") ? { Accept: "application/geo+json" } : {} });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || j.error) throw new Error(j?.reason || `HTTP ${r.status}`);
    return j;
  } finally { clearTimeout(t); }
}
const meteoQuery = pts => "latitude=" + pts.map(p => p.lat).join() + "&longitude=" + pts.map(p => p.lon).join() +
  "&elevation=" + pts.map(p => Math.round(p.ft * .3048)).join() + `&timezone=auto&past_days=${PAST}&forecast_days=${DAYS + 1}`;
const meteoUrl = (pts, extra) => "https://api.open-meteo.com/v1/forecast?" + meteoQuery(pts) +
  "&hourly=precipitation,snowfall,temperature_2m,wet_bulb_temperature_2m,wind_gusts_10m," + LEVEL_VARS + "&wind_speed_unit=mph" + extra;

const points = MOUNTAINS.flatMap(m => m.bands.map((b, i) => ({ key: m.id + i, m, lat: m.lat, lon: m.lon, ft: b.ft })));
const sig = "3;" + points.map(p => [p.key, p.lat, p.lon, p.ft].join()).join(";");
function useForecast(saved) {
  const by = {};
  points.forEach((p, i) => { by[p.key] = digest(saved.raw[i], p.m.byElevation, "", p.m.ratio); });
  state.forecast = { at: saved.at, by };
}
async function refresh() {
  if (state.busy) return;
  state.busy = true; state.error = ""; render();
  const ground = loadGround();
  try {
    const raw = await getJSON(meteoUrl(points, ""));
    const saved = { at: Date.now(), sig, raw: [].concat(raw) };
    useForecast(saved); store.set("forecast", saved); state.extra = {};
  } catch (e) {
    state.error = (navigator.onLine === false ? "You're offline." : "The forecast service didn't answer.") +
      (state.forecast ? " Showing the last saved forecast." : " Check your connection, then tap Refresh.");
  }
  state.busy = false; render();
  if (state.open) loadDetail(MOUNTAINS.find(m => m.id === state.open));
  await ground; render();
}
// Scheduled copy first; ask NOAA and SNOTEL directly only if that copy is missing or old.
async function loadGround() {
  let g = null;
  if (location.protocol !== "file:") try { g = await getJSON("data/ground.json?" + Date.now()); } catch {}
  const age = g && (Object.keys(g.noaa).length || Object.keys(g.snotel).length) ? Date.now() - Date.parse(g.updated) : Infinity;
  if (age > 12 * 36e5) {
    const live = { updated: new Date().toISOString(), noaa: {}, snotel: {}, reported: g?.reported || state.ground?.reported || {} }, jobs = [];
    for (const m of MOUNTAINS) if (!m.snotel) jobs.push(getJSON(GROUND.noaaUrl(m)).then(j => { live.noaa[m.id] = GROUND.parseNoaa(j); }));
    const ids = MOUNTAINS.flatMap(m => m.snotel || []).map(s => s.id);
    if (ids.length) jobs.push(getJSON(GROUND.snotelUrl(ids)).then(j => { live.snotel = GROUND.parseSnotel(j); }));
    if ((await Promise.allSettled(jobs)).some(r => r.status === "fulfilled")) g = live;
  }
  if (g && (!state.ground || g.updated > state.ground.updated)) { state.ground = g; store.set("ground", g); }
}

// Extra data for one mountain's page, fetched when it opens: model comparison, ensemble odds, National Weather Service.
function loadDetail(m) {
  const x = state.extra[m.id] ||= {};
  const main = { ...m, ft: m.bands[m.main].ft };
  const job = (key, fn) => {
    if (x[key] && x[key] !== "failed") return;
    x[key] = "loading";
    fn().then(v => { x[key] = v; }, () => { x[key] = "failed"; }).finally(render);
  };
  job("models", async () => {
    const j = await getJSON(meteoUrl([main], "&models=" + MODELS.map(x => x[0]).join()));
    return MODELS.map(([id, name]) => { const d = digest(j, m.byElevation, "_" + id, m.ratio);
      return { name, totals: [3, 5].map(n => d.days.slice(0, n).some(x => x.missing) ? null : total(d, n)) }; });
  });
  job("ens", async () => digestEnsemble(await getJSON("https://ensemble-api.open-meteo.com/v1/ensemble?" + meteoQuery([main]).replace(`past_days=${PAST}`, "past_days=1") +
    "&hourly=precipitation,snowfall,temperature_2m" + (m.ratio === "kuchera" ? "," + LEVEL_VARS : "") + "&models=ecmwf_ifs025,gfs025", 45000), m.byElevation, m.ratio));
  if (!m.snotel) job("nws", () => loadNws(m));
  render();
}

/* ---------- National Weather Service (US mountains) ---------- */
const nwsKey = m => "nws:" + m.id + ":" + m.lat + "," + m.lon;
async function loadNws(m) {
  let pt = store.get(nwsKey(m));
  if (!pt || Date.now() - pt.at > 30 * 864e5) {
    const p = (await getJSON(`https://api.weather.gov/points/${m.lat},${m.lon}`)).properties;
    pt = { at: Date.now(), grid: p.forecastGridData, office: p.gridId, stations: p.observationStations };
    store.set(nwsKey(m), pt);
  }
  const [grid, alerts, afd, obs] = await Promise.allSettled([
    getJSON(pt.grid),
    getJSON(`https://api.weather.gov/alerts/active?point=${m.lat},${m.lon}`),
    getJSON(`https://api.weather.gov/products/types/AFD/locations/${pt.office}`).then(l => getJSON(l["@graph"][0]["@id"])),
    latestObs(m, pt),
  ]);
  const ok = r => r.status === "fulfilled" ? r.value : null;
  if (!ok(grid) && !ok(alerts) && !ok(obs)) throw new Error("NWS didn't answer");
  return { office: pt.office, grid: ok(grid) ? nwsGrid(ok(grid).properties, m) : null,
    alerts: (ok(alerts)?.features || []).map(f => f.properties), afd: ok(afd)?.productText || null, obs: ok(obs) };
}
// The mountain's chosen stations first, then the closest one NWS lists. Skips stations with no recent temperature.
async function latestObs(m, pt) {
  const fresh = o => o.temperature?.value != null && Date.now() - Date.parse(o.timestamp) < 3 * 36e5;
  for (const id of m.obs || []) {
    try {
      const [st, o] = await Promise.all([getJSON(`https://api.weather.gov/stations/${id}`), getJSON(`https://api.weather.gov/stations/${id}/observations/latest`)]);
      if (fresh(o.properties)) return { name: st.properties.name, elevFt: st.properties.elevation?.value * 3.28084, ...o.properties, geometry: st.geometry };
    } catch {}
  }
  const s = await getJSON(pt.stations), st = s.features[0], o = await getJSON(st.id + "/observations/latest");
  return { name: st.properties.name, elevFt: st.properties.elevation?.value * 3.28084, ...o.properties, geometry: st.geometry };
}
// "2026-12-18T00:00:00+00:00/PT6H" into start (ms) and hours
function interval(v) {
  const [a, dur] = v.split("/"), m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(dur) || [];
  return { start: Date.parse(a), hours: (+m[1] || 0) * 24 + (+m[2] || 0) || 1 };
}
// NWS snowfall and snow level by ski day
function nwsGrid(p, m) {
  const off = state.forecast.by[m.id + m.main].off, hourly = (prop, conv, spread) => {
    const out = {}; let end = 0;
    for (const v of prop?.values || []) {
      if (v.value == null) continue;
      const { start, hours } = interval(v.validTime);
      for (let k = 0; k < hours; k++) out[localAt(start + k * 36e5, off)] = conv(v.value) / (spread ? hours : 1);
      end = Math.max(end, start + hours * 36e5);
    }
    return { out, end: end ? localAt(end, off) : "" };
  };
  const unit = (prop, want) => (prop?.uom || "").includes(want);
  const snow = hourly(p.snowfallAmount, v => unit(p.snowfallAmount, "mm") ? v / 25.4 : v * 39.37, true);
  const level = hourly(p.snowLevel, v => unit(p.snowLevel, "ft") ? v : v * 3.28084, false);
  const days = state.forecast.by[m.id + m.main].days.map(d => {
    const at = Object.keys(snow.out).filter(k => skiDate(k) === d.date), lv = Object.entries(level.out).filter(([k]) => skiDate(k) === d.date).map(e => e[1]);
    return { date: d.date, snow: d.date + "T18:00" <= snow.end ? at.reduce((n, k) => n + snow.out[k], 0) : null, level: lv.length ? Math.min(...lv) : null };
  });
  const tot = n => days.slice(0, n).some(d => d.snow == null) ? null : days.slice(0, n).reduce((a, d) => a + d.snow, 0);
  return { days, totals: [tot(3), tot(5)] };
}

/* ---------- words ---------- */
const inch = v => v < .05 ? "0″" : v < 10 ? v.toFixed(1) + "″" : Math.round(v) + "″";
const deg = v => v == null ? "–" : Math.round(v) + "°";
const pct = v => v == null ? "–" : v === 0 ? "0%" : v < .05 ? "<5%" : Math.round(v * 100) + "%";
const dayFmt = (d, o) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", ...o });
const short = d => dayFmt(d, { weekday: "short" }), long = d => dayFmt(d, { weekday: "long", month: "short", day: "numeric" });
const hourName = t => { const h = +t.slice(11, 13); return (h % 12 || 12) + (h < 12 ? " AM" : " PM"); };
const when = t => new Date(t).toLocaleString("en-US", Date.now() - t < 864e5 / 2 ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const miles = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return Math.round(7918 * Math.asin(Math.sqrt(x))); };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const kindWord = { snow: "snow", mix: "snow and rain mixed", rain: "mostly rain", big: "snow, 6″ or more", "": "dry" };

function headline() {
  const n = state.span, fc = state.forecast.by;
  const ranked = MOUNTAINS.filter(m => m.home).map(m => ({ m, d: fc[m.id + m.main] })).map(x => ({ ...x, t: total(x.d, n) })).sort((a, b) => b.t - a.t);
  const best = ranked[0]; if (!best) return "Your mountains";
  const last = best.d.days[n - 1].date, by = n > 7 ? dayFmt(last, { month: "short", day: "numeric" }) : dayFmt(last, { weekday: "long" });
  if (best.t < .5) return `No real snow close to home through ${by}`;
  return `${best.m.name} gets the most close to home: ${inch(best.t)} by ${by}`;
}

/* ---------- views ---------- */
// Bar height is the day's snow plus 10 inches for each inch of rain, so a rainy day still shows up.
const height = x => x.snow + x.rain * 10;
const piece = (x, max, px, big) => { const h = height(x); return h < .05 ? `<i class="bar"></i>` :
  `<i class="bar ${big ? "huge" : kind(x)}" style="height:${Math.max(3, Math.round(h / max * px))}px"></i>`; };
const label = x => x.snow >= .05 ? `<span class="amt">${x.snow < 10 ? x.snow.toFixed(1) : Math.round(x.snow)}</span>` : x.rain >= .02 ? `<span class="amt">rain</span>` : "";
function columns(d, max, big) {
  const px = big ? 118 : 36;
  return `<div class="cols ${big ? "big" : "small"}" ${big ? "" : 'aria-hidden="true"'}>` + d.days.map((x, i) => {
    const isBig = x.kind === "big";
    const inner = `<span class="well">${label(x)}<span class="pair">${piece(x.night, max, px, isBig)}${piece(x.day, max, px, isBig)}</span></span><span class="dow">${big ? short(x.date) : short(x.date).slice(0, 2)}</span>`;
    return big ? `<button class="day ${i > 4 ? "far" : ""}" data-day="${i}" aria-pressed="${i === state.day}" aria-label="${long(x.date)}: ${inch(x.snow)} of new snow, ${kindWord[x.kind]}">${inner}</button>`
      : `<span class="day ${i > 4 ? "far" : ""}">${inner}</span>`; }).join("") + "</div>";
}
const legend = `<p class="legend note"><span><i class="sw snow"></i>Snow</span><span><i class="sw mix"></i>Mix</span><span><i class="sw rain"></i>Rain</span><span><i class="sw huge"></i>6″+ day</span></p>`;
const topBar = left => `<div class="top">${left}<button data-refresh ${state.busy ? "disabled" : ""}>${state.busy ? "Refreshing…" : "Refresh"}</button></div>` +
  (state.error ? `<p class="alert" role="status">${state.error}</p>` : "");

function homeView() {
  const fc = state.forecast.by;
  const section = (title, ms) => {
    if (!ms.length) return "";
    const max = Math.max(4, ...ms.flatMap(m => fc[m.id + m.main].days.flatMap(d => [height(d.night), height(d.day)])));
    return `<h2>${title}</h2>` + ms.map(m => {
      const d = fc[m.id + m.main], t = total(d, state.span), g = state.ground?.noaa?.[m.id];
      const onGround = g ? `, ${g.depthIn < .5 ? "bare ground" : Math.round(g.depthIn) + "″ on the ground"}` : "";
      return `<button class="row" data-open="${m.id}"><span class="row-head"><span><span class="row-name">${m.name}</span><span class="note">${m.bands[m.main].ft.toLocaleString()} ft${onGround}</span></span>
        <span class="num total ${t < .05 ? "none" : ""}">${inch(t)}</span></span>${columns(d, max)}</button>`; }).join("");
  };
  return topBar(`<span>Updated ${when(state.forecast.at)}</span>`) + `<h1>${headline()}</h1>
    <div class="seg" role="group" aria-label="Snowfall total for">${[3, 5, 10].map(n => `<button data-span="${n}" aria-pressed="${state.span === n}">${n} days</button>`).join("")}</div>` + legend +
    section("Close to home", MOUNTAINS.filter(m => m.home)) + section("Whistler", MOUNTAINS.filter(m => !m.home)) +
    `<p class="note foot">Each day runs 6 PM the evening before to 6 PM. The left bar is overnight, the right bar is daytime, and the number is that day's new snow. A rainy day's bar counts each inch of rain as 10 inches. Faded days are 6 or more days out. Bars in each section share one scale.</p>
     <p class="note" style="margin-top:8px">Forecast: <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0) and the National Weather Service. Snow on the ground: NOAA and USDA SNOTEL. Not for avalanche or backcountry safety decisions.</p>`;
}

function detailView(m) {
  const d = state.forecast.by[m.id + state.band], x = d.days[state.day], ex = state.extra[m.id] || {};
  const max = Math.max(4, ...d.days.flatMap(y => [height(y.night), height(y.day)]));
  const ens = typeof ex.ens === "object" ? ex.ens : null, nws = typeof ex.nws === "object" ? ex.nws : null, onMain = state.band === m.main;
  const hs = x.hours.filter(h => state.day > 0 || h.at >= d.now), hmax = Math.max(.5, ...hs.map(height));
  const lvl = nws?.grid?.days[state.day]?.level;
  const fact = (t, v, sub = "") => `<div><dt>${t}</dt><dd class="num">${v}</dd>${sub ? `<dd class="note">${sub}</dd>` : ""}</div>`;
  return topBar(`<button data-back>‹ All mountains</button>`) + `<h1 style="margin-bottom:2px" tabindex="-1">${m.name}</h1><p class="note" style="margin-bottom:16px">${m.place}</p>` +
    alertsView(nws) +
    (m.bands.length > 1 ? `<div class="seg" role="group" aria-label="Elevation">${m.bands.map((b, i) => `<button data-band="${i}" aria-pressed="${i === state.band}">${b.name}</button>`).join("")}</div>
      <p class="note" style="margin:8px 0 4px">${m.bands[state.band].ft.toLocaleString()} ft</p>` : "") +
    columns(d, max, true) + legend +
    `<h2>${long(x.date)}</h2><p class="note">6 PM the evening before to 6 PM</p>
     <dl class="facts">${fact("New snow", inch(x.snow), x.snow >= .05 ? `${inch(x.night.snow)} overnight, ${inch(x.day.snow)} daytime` : "")}
       ${fact("Rain", x.rain < .01 ? "None" : x.rain.toFixed(2) + "″", x.kind === "mix" ? "Mixed with snow" : "")}
       ${fact("High and low", `${deg(x.hi)} / ${deg(x.lo)}`)}${fact("Top wind gust", x.gust == null ? "–" : Math.round(x.gust) + " mph")}
       ${onMain && ens ? fact("Chance of 6″+", pct(ens.odds[state.day]), `${ens.count} forecast runs`) : ""}
       ${lvl != null ? fact("Snow level", Math.round(lvl / 100) * 100 + " ft", lvl > m.bands[state.band].ft ? "Above the summit: rain likely" : "NWS") : ""}</dl>
     <div class="hours" tabindex="0" aria-label="Hour by hour">${hs.map(h => `<div class="hour"><div class="well"><span class="pair">${piece(h, hmax, 36)}</span></div><div class="dow">${hourName(h.at)}</div><b>${deg(h.f)}</b></div>`).join("")}</div>` +
    nowView(m, nws) +
    `<h2>Totals</h2><table><tr><th>Period</th><th>Snow</th>${onMain ? "<th>Likely range</th>" : ""}</tr><tr><td>Last 24 hours (modeled)</td><td>${inch(d.last24)}</td>${onMain ? "<td></td>" : ""}</tr>` +
      [3, 5, 10].map(n => { const r = ens?.ranges[n]; return `<tr><td>Next ${n} days</td><td>${inch(total(d, n))}</td>${onMain ? `<td>${r ? (Math.round(r[1]) < 1 ? "0–1″" : `${Math.round(r[0])}–${Math.max(1, Math.round(r[1]))}″`) : ex.ens === "loading" ? "…" : "–"}</td>` : ""}</tr>`; }).join("") + `</table>` +
    (onMain ? `<p class="note" style="margin-top:8px">${ens ? `Likely range is the middle half of ${ens.count} runs of the European and American ensembles.` : ex.ens === "failed" ? "The likely range didn't load. Tap Refresh to try again." : ""}</p>` : "") +
    groundView(m) + reportedView(m) + camsView(m) +
    (m.home ? `<h2>Snowmaking weather</h2><div class="reading"><span class="num">${d.next72.filter(h => h.wbC != null && h.wbC <= -2.2).length} hr</span><span class="note">of the next 72 are cold and dry enough to make snow (wet-bulb 28° or lower). Resorts here depend on it.</span></div>` : "") +
    modelView(m, ex, nws) +
    `<h2>Day by day</h2><table><tr><th>Day</th><th>Snow</th><th>Rain</th>${onMain && ens ? "<th>6″+</th>" : ""}<th>Hi / Lo</th></tr>${d.days.map((y, i) => `<tr><td>${dayFmt(y.date, { weekday: "short", day: "numeric" })}</td><td class="${y.snow >= 1 ? "hit" : ""}">${y.missing ? "–" : inch(y.snow)}</td><td>${y.rain < .01 ? "–" : y.rain.toFixed(2) + "″"}</td>${onMain && ens ? `<td>${pct(ens.odds[i])}</td>` : ""}<td>${deg(y.hi)} / ${deg(y.lo)}</td></tr>`).join("")}</table>` +
    (nws?.afd ? `<details class="afd"><summary>National Weather Service forecast discussion (${nws.office})</summary><pre>${esc(nws.afd.replace(/^[\s\S]*?\.SYNOPSIS/, ".SYNOPSIS"))}</pre></details>` : "") +
    `<h2>Check before you drive</h2><div class="links">` + (m.station ? `<a href="${m.station.url}" target="_blank" rel="noopener">${m.station.name}</a>` : "") +
    `<a href="${m.report}" target="_blank" rel="noopener">${m.name} official site</a>` +
     (m.snotel ? `<a href="https://weather.gc.ca/" target="_blank" rel="noopener">Environment Canada</a>` : `<a href="https://forecast.weather.gov/MapClick.php?lat=${m.lat}&lon=${m.lon}" target="_blank" rel="noopener">National Weather Service forecast</a>`) + `</div>`;
}
function alertsView(nws) {
  if (!nws?.alerts?.length) return "";
  return nws.alerts.map(a => `<details class="alert"><summary><strong>${esc(a.event)}</strong>${a.ends || a.expires ? ` until ${esc(new Date(a.ends || a.expires).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }))}` : ""}</summary><p class="note" style="margin-top:6px;white-space:pre-line">${esc(a.description || a.headline || "")}</p></details>`).join("");
}
function nowView(m, nws) {
  const o = nws?.obs;
  if (!o || o.temperature?.value == null) return "";
  const t = o.temperature.unitCode?.includes("degF") ? o.temperature.value : c2f(o.temperature.value);
  const kmh = v => v?.value == null ? null : v.unitCode?.includes("km_h") ? v.value / 1.609 : v.unitCode?.includes("m_s") ? v.value * 2.237 : v.value;
  const gust = kmh(o.windGust), wind = kmh(o.windSpeed);
  return `<h2>Right now nearby</h2><div class="reading"><span class="num">${deg(t)}</span><span class="note"><strong>${esc(o.name)}</strong>${o.elevFt ? ` (${Math.round(o.elevFt).toLocaleString()} ft)` : ""}, ${(n => n < 1 ? "less than a mile" : n === 1 ? "1 mile" : n + " miles")(miles(m, { lat: o.geometry?.coordinates?.[1] ?? m.lat, lon: o.geometry?.coordinates?.[0] ?? m.lon }))} away${o.textDescription ? ". " + esc(o.textDescription) : ""}${wind != null ? `. Wind ${Math.round(wind)} mph` : ""}${gust != null ? `, gusts ${Math.round(gust)}` : ""}. Observed ${when(Date.parse(o.timestamp))}</span></div>` +
    (m.station ? `<p class="note"><a href="${m.station.url}" target="_blank" rel="noopener">${m.station.name}</a> reads the base directly.</p>` : "");
}
// Live cams. Players that allow it open full screen in the app (outside #app, so redraws don't restart them);
// the rest link to the resort's cam page.
function camsView(m) {
  if (!m.camsPage) return "";
  const link = `<div class="links"><a href="${m.camsPage}" target="_blank" rel="noopener">${m.cams ? "All cams on the resort's site" : "Live cams"}</a></div>`;
  if (!m.cams) return `<h2>Mountain cams</h2>` + link + `<p class="note">These cams only play on the resort's own site, so they open there.</p>`;
  const fresh = Math.floor(Date.now() / 3e5);                       // new preview photo every 5 minutes
  return `<h2>Mountain cams</h2><div class="cams">` + m.cams.map((c, i) => `<button class="cam" data-cam="${i}" aria-label="Watch ${c.name} live">` +
    (c.still ? `<img src="${c.still}?t=${fresh}" alt="" loading="lazy" onerror="this.remove()">` : "") +
    `<span class="cam-play" aria-hidden="true"></span><span class="cam-name">${c.name}${c.note ? `<small>${c.note}</small>` : ""}</span></button>`).join("") + `</div>` + link;
}
function openCam(c, from) {
  closeCam();
  const o = document.createElement("div");
  o.className = "cam-view"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", c.name);
  o.innerHTML = `<div class="cam-bar"><strong>${c.name}</strong><button data-close>Close</button></div>` +
    `<div class="cam-frame"><iframe src="${c.embed}" title="${c.name}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe></div>`;
  o.querySelector("[data-close]").addEventListener("click", () => { closeCam(); $app.querySelector(`[data-cam="${from?.dataset.cam}"]`)?.focus(); });
  document.body.append(o); document.body.classList.add("cam-open");
  o.querySelector("[data-close]").focus();
}
function closeCam() { document.querySelector(".cam-view")?.remove(); document.body.classList.remove("cam-open"); }
addEventListener("keydown", e => { if (e.key === "Escape") closeCam(); });
// The resort's own posted base: read by the scheduled job for Wisp, Timberline and Camelback, a link for the rest.
function reportedView(m) {
  if (!m.snowReport) return "";
  const link = `<div class="links"><a href="${m.snowReport}" target="_blank" rel="noopener">Snow report</a></div>`;
  const head = `<h2>${m.home ? "Mountain reported base" : "Base depth"}</h2>`;
  if (!m.reportedBase) return head + link + `<p class="note">The resort's site doesn't let apps read its report, so tap through to see the base it posts.</p>`;
  const r = state.ground?.reported?.[m.id];
  if (!r) return head + `<p class="note">The resort's number didn't load this time.</p>` + link;
  const stale = Date.now() - Date.parse(r.fetched) > 2 * 864e5;
  if (r.lo == null) return head + `<p class="note">${m.name} hasn't posted a base depth${r.posted ? ` (its report was last updated ${when(Date.parse(r.posted))})` : ""}. Checked ${when(Date.parse(r.fetched))}.</p>` + link;
  return head + `<div class="reading"><span class="num">${r.lo === r.hi ? r.lo : `${r.lo}–${r.hi}`}″</span><span class="note">Posted by ${m.name}${r.lo === r.hi ? "" : " (low to high)"}` +
    `${r.posted ? `, updated ${when(Date.parse(r.posted))}` : ""}. Checked ${when(Date.parse(r.fetched))}${stale ? " (old: the scheduled check may have stopped)" : ""}. Usually includes machine-made snow.</span></div>` + link;
}
function groundView(m) {
  const g = state.ground, upd = g ? when(Date.parse(g.updated)) : "";
  const gone = `<p class="note">No reading available right now. It loads from the scheduled update on your GitHub site.</p>`;
  if (!m.snotel) {
    const r = g?.noaa?.[m.id];
    return `<h2>Natural snow on the ground</h2>` + (!r ? gone : `<div class="reading"><span class="num">${r.depthIn > 0 && r.depthIn < .5 ? "Trace" : Math.round(r.depthIn) + "″"}</span><span class="note">NOAA estimate, fetched ${upd}${r.waterIn == null ? "" : `. Holds ${r.waterIn.toFixed(1)}″ of water`}. Slopes with snowmaking are usually deeper.</span></div>`);
  }
  const rows = m.snotel.map(s => {
    const r = g?.snotel?.[s.id]; if (!r?.depth?.length) return "";
    const last = r.depth.at(-1), prev = r.depth.find(v => v.date === addDays(last.date.slice(0, 10), -1)), w = r.water.at(-1), ch = prev ? last.value - prev.value : null;
    return `<div class="reading"><span class="num">${last.value}″</span><span class="note"><strong>${s.name}</strong>, ${s.ft.toLocaleString()} ft, ${miles(m, s)} miles away<br>${ch == null ? "" : (ch > 0 ? `Up ${ch}″` : ch < 0 ? `Down ${-ch}″` : "No change") + " in a day. "}${w ? `Holds ${w.value}″ of water. ` : ""}Reading from ${dayFmt(last.date.slice(0, 10), { month: "short", day: "numeric" })}</span></div>`;
  }).join("");
  return `<h2>Nearest SNOTEL stations</h2>` + (rows || gone) + `<p class="note">SNOTEL stops at the US border. These are near Mt. Baker, Washington, so read them as the regional trend, not Whistler's depth.</p>`;
}
function modelView(m, ex, nws) {
  const v = ex.models, rows = Array.isArray(v) ? [...v] : [];
  if (nws?.grid) rows.push({ name: "National Weather Service", totals: nws.grid.totals });
  const body = rows.length ? `<table><tr><th>Forecast</th><th style="width:22%">3 days</th><th style="width:22%">5 days</th></tr>${rows.map(r => `<tr><td>${r.name}</td>${r.totals.map(t => `<td>${t == null ? "–" : inch(t)}</td>`).join("")}</tr>`).join("")}</table>
    <p class="note" style="margin-top:8px">Close numbers mean a surer forecast. Models at ${m.bands[m.main].ft.toLocaleString()} ft${nws?.grid ? "; the NWS figure is for its 2.5 km grid square" : ""}.</p>` : "";
  return `<h2>Do the forecasts agree?</h2>` + (body || `<p class="note">${v === "failed" ? "The model comparison didn't load. Tap Refresh to try again." : "Loading…"}</p>`);
}

let homeScroll = 0;
function render() {
  if (!state.forecast) { $app.innerHTML = topBar("<span></span>") + `<h1>Snow Stake</h1>` + (state.busy ? "<p>Loading the forecast…</p>" : ""); return; }
  const m = MOUNTAINS.find(x => x.id === state.open), hx = $app.querySelector(".hours")?.scrollLeft || 0;
  const openDetails = [...$app.querySelectorAll("details[open] summary")].map(s => s.textContent);
  const a = document.activeElement, key = a && a.dataset && Object.entries(a.dataset)[0];
  $app.innerHTML = m ? detailView(m) : homeView();
  $app.querySelectorAll("details summary").forEach(s => { if (openDetails.includes(s.textContent)) s.parentElement.open = true; });
  const hr = $app.querySelector(".hours"); if (hr && state.keepHours) hr.scrollLeft = hx;
  state.keepHours = true;
  if (key) $app.querySelector(`[data-${key[0]}="${key[1]}"]`)?.focus({ preventScroll: true });
}
function route() {
  const m = MOUNTAINS.find(x => "#" + x.id === location.hash), was = state.open;
  state.open = m ? m.id : null;
  if (m) { state.band = m.main; state.day = 0; state.keepHours = false; }
  render();
  if (m && m.id !== was) { scrollTo(0, 0); $app.querySelector("h1")?.focus({ preventScroll: true }); if (state.forecast) loadDetail(m); }
  else if (!m) scrollTo(0, homeScroll);
}
$app.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if ("refresh" in d) return refresh();
  if ("back" in d) { location.hash = ""; return; }
  if (d.cam) { const c = MOUNTAINS.find(x => x.id === state.open)?.cams?.[+d.cam]; if (c) openCam(c, b); return; }
  if (d.open) { homeScroll = scrollY; location.hash = d.open; return; }
  if (d.span) { state.span = +d.span; store.set("span", state.span); }
  if (d.band) state.band = +d.band;
  if (d.day) { state.day = +d.day; state.keepHours = false; }
  render();
});
addEventListener("hashchange", () => { closeCam(); route(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - (state.forecast?.at || 0) > 18e5) refresh(); });
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

const saved = store.get("forecast");
if (saved && saved.sig === sig && Date.now() - saved.at < 3 * 864e5) try { useForecast(saved); } catch {}
route(); refresh();
