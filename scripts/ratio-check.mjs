// Which way of turning forecast water into snow best matches what was measured?
// For each mountain's snowfall reference station, over the past winters:
//   1. Storm test: forecast snowfall (four methods) vs measured snowfall, storm by storm.
//   2. Ratio test: measured water x each method's ratio vs measured snowfall, on all-snow days.
// Forecasts come from Open-Meteo's archive of past short-range forecasts, at the station's spot and height.
// Measurements come from NOAA ACIS. Results go to site/data/ratio-check.json and the GitHub job summary.
import "../site/mountains.js";
import { mkdir, writeFile, appendFile } from "node:fs/promises";

const TODAY = new Date().toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const yesterday = addDays(TODAY, -1);
// Snow seasons, November to mid-April, plus this one so far.
const SEASONS = [];
for (let y = 2024; y <= +TODAY.slice(0, 4); y++) {
  const start = `${y}-11-01`, end = `${y + 1}-04-15`;
  if (start <= yesterday) SEASONS.push([start, end < yesterday ? end : yesterday]);
}
const LEVELS = [1000, 925, 850, 700, 600, 500];
export const METHODS = {
  model: "Model's own snowfall (app today)",
  ten: "10:1",
  kuchera: "Kuchera",
  temp: "Temperature-based, 8 to 15:1",
};

async function get(url) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(90000) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || j.error) throw new Error(j?.reason || j?.error || `HTTP ${r.status}`);
      return j;
    } catch (e) {
      if (i === 3) throw e;
      await new Promise(r => setTimeout(r, 5000 * (i + 1)));
    }
  }
}
const num = v => { if (v == null || v === "M" || v === "S" || v === "") return null; if (v === "T") return 0; const n = parseFloat(v); return Number.isFinite(n) ? n : null; };

// Measured daily water (in) and new snow (in), by date.
async function measured(id, start, end) {
  const j = await get(`https://data.rcc-acis.org/StnData?sid=${id}&sdate=${start}&edate=${end}&elems=pcpn,snow`);
  const out = {};
  for (const [d, p, s] of j.data || []) out[d] = { water: num(p), snow: num(s) };
  return out;
}

// Kuchera ratio from the warmest temperature (K) between the ground and 500 hPa.
export function kucheraRatio(tmaxK) {
  const r = tmaxK > 271.16 ? 12 + 2 * (271.16 - tmaxK) : 12 + (271.16 - tmaxK);
  return Math.max(0, r);
}
export const tempRatio = c => Math.min(15, Math.max(8, 10 - c * 0.6));

// Past forecasts, hour by hour: water that fell as snow, and snow by each method.
async function forecastHours(st, start, end) {
  const vars = ["precipitation", "snowfall", "temperature_2m", "surface_pressure", ...LEVELS.map(l => `temperature_${l}hPa`)];
  const j = await get("https://historical-forecast-api.open-meteo.com/v1/forecast?" + new URLSearchParams({
    latitude: st.lat, longitude: st.lon, elevation: Math.round(st.ft * 0.3048),
    start_date: addDays(start, -1), end_date: end, hourly: vars.join(), timezone: "auto" }));
  const h = j.hourly, fallbackHpa = 1013.25 * Math.exp(-st.ft * 0.3048 / 8400);
  return h.time.map((at, i) => {
    const P = h.precipitation?.[i], S = h.snowfall?.[i], T = h.temperature_2m?.[i];
    if (P == null || S == null) return { at, missing: true };
    const snowWater = Math.min(P, S / 0.7);                    // mm of water that fell as snow
    const sp = h.surface_pressure?.[i] ?? fallbackHpa;
    const temps = LEVELS.filter(l => l < sp).map(l => h[`temperature_${l}hPa`]?.[i]).filter(v => v != null);
    const kOk = T != null && temps.length >= 2;
    const tmaxK = kOk ? Math.max(T, ...temps) + 273.15 : null;
    const toIn = ratio => snowWater * ratio / 25.4;
    return { at, water: P / 25.4, snowWater: snowWater / 25.4,
      model: S / 2.54, ten: toIn(10), kuchera: kOk ? toIn(kucheraRatio(tmaxK)) : null, temp: T == null ? null : toIn(tempRatio(T)),
      ratio: { model: 7, ten: 10, kuchera: kOk ? kucheraRatio(tmaxK) : null, temp: T == null ? null : tempRatio(T) } };
  });
}

// Group forecast hours into the station's measuring day (most read about 7 AM).
function dailyForecast(hours, endsHour = 7) {
  const days = {};
  for (const h of hours) {
    // Amounts at time t fell in the hour before t. That hour belongs to the day whose reading comes next.
    const t = Date.parse(h.at + ":00Z") - 1;
    const date = addDays(new Date(t - endsHour * 36e5).toISOString().slice(0, 10), 1);
    const d = days[date] ||= { hours: 0, missing: 0, water: 0, snowWater: 0, model: 0, ten: 0, kuchera: 0, temp: 0, kMissing: 0, wsum: {} };
    d.hours++;
    if (h.missing) { d.missing++; continue; }
    d.water += h.water; d.snowWater += h.snowWater;
    for (const k of Object.keys(METHODS)) {
      if (h[k] == null) { if (h.snowWater > 0) d.kMissing++; continue; }
      d[k] += h[k];
      if (h.snowWater > 0 && h.ratio[k] != null) d.wsum[k] = (d.wsum[k] || 0) + h.ratio[k] * h.snowWater;
    }
  }
  return days;
}

const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r1 = v => v == null ? null : Math.round(v * 10) / 10;
const r2 = v => v == null ? null : Math.round(v * 100) / 100;

function analyse(obs, fc) {
  const dates = Object.keys(obs).sort();
  // Storms: runs of days with measured or forecast snow, joined across a one-day gap.
  const active = d => (obs[d]?.snow ?? 0) >= 0.1 || Object.keys(METHODS).some(k => (fc[d]?.[k] ?? 0) >= 0.3);
  const storms = []; let cur = null, gap = 0;
  for (const d of dates) {
    if (active(d)) { if (cur && gap <= 1) cur.push(d); else storms.push(cur = [d]); gap = 0; }
    else if (cur) { gap++; if (gap <= 1) cur.push(d); else cur = null; }
  }
  const events = [];
  for (const s of storms) {
    const ds = s.filter(d => active(d) || s.indexOf(d) < s.length - 1);
    if (ds.some(d => obs[d]?.snow == null || !fc[d] || fc[d].missing > 2)) continue;   // skip storms with gaps
    const ev = { start: ds[0], end: ds.at(-1), measured: ds.reduce((n, d) => n + obs[d].snow, 0), water: ds.reduce((n, d) => n + (obs[d].water ?? 0), 0) };
    for (const k of Object.keys(METHODS)) ev[k] = ds.some(d => fc[d].kMissing > 3 && k === "kuchera") ? null : ds.reduce((n, d) => n + fc[d][k], 0);
    if (ev.measured >= 2 || Object.keys(METHODS).some(k => (ev[k] ?? 0) >= 2)) events.push(ev);
  }
  const storm = {};
  for (const k of Object.keys(METHODS)) {
    const ev = events.filter(e => e[k] != null);
    const obsSum = ev.reduce((n, e) => n + e.measured, 0), fcSum = ev.reduce((n, e) => n + e[k], 0);
    const big = ev.filter(e => e.measured >= 2);
    storm[k] = { storms: ev.length, percentOfMeasured: obsSum ? Math.round(fcSum / obsSum * 100) : null,
      typicalMissInches: r1(median(ev.map(e => Math.abs(e[k] - e.measured)))),
      within30Percent: big.length ? Math.round(big.filter(e => Math.abs(e[k] - e.measured) <= 0.3 * e.measured).length / big.length * 100) : null };
  }
  // Ratio test: all-snow days with measured water, so the forecast's water amount is taken out of it.
  const snowDays = dates.filter(d => (obs[d]?.snow ?? 0) >= 1 && (obs[d]?.water ?? 0) >= 0.05 && fc[d] && fc[d].water > 0.02 && fc[d].snowWater / fc[d].water >= 0.9);
  const ratio = { days: snowDays.length, measuredRatioMedian: r1(median(snowDays.map(d => obs[d].snow / obs[d].water))), methods: {} };
  for (const k of Object.keys(METHODS)) {
    const ok = snowDays.filter(d => fc[d].wsum[k] != null);
    const pred = ok.map(d => obs[d].water * fc[d].wsum[k] / fc[d].snowWater), meas = ok.map(d => obs[d].snow);
    const ps = pred.reduce((a, b) => a + b, 0), ms = meas.reduce((a, b) => a + b, 0);
    ratio.methods[k] = { days: ok.length, percentOfMeasured: ms ? Math.round(ps / ms * 100) : null,
      typicalMissInches: r1(median(pred.map((p, i) => Math.abs(p - meas[i])))), typicalRatio: r1(median(ok.map(d => fc[d].wsum[k] / fc[d].snowWater))) };
  }
  return { measuredTotal: r1(dates.reduce((n, d) => n + (obs[d]?.snow ?? 0), 0)), storms: storm, ratioTest: ratio,
    stormList: events.map(e => ({ start: e.start, end: e.end, measured: r1(e.measured), water: r2(e.water), ...Object.fromEntries(Object.keys(METHODS).map(k => [k, r1(e[k])])) })) };
}

export async function main() {
  const out = { updated: new Date().toISOString(), seasons: SEASONS, methods: METHODS, results: [] };
  for (const m of MOUNTAINS.filter(m => m.snowRef)) {
    for (const st of m.snowRef) {
      const res = { mountain: m.name, mountainId: m.id, station: st.name, stationId: st.id, stationFt: st.ft };
      try {
        const obs = {}, hours = [];
        for (const [a, b] of SEASONS) {
          Object.assign(obs, await measured(st.id, a, b));
          hours.push(...await forecastHours(st, a, b));
        }
        const fc = dailyForecast(hours, st.dayEndsHour ?? 7);
        for (const d of Object.keys(obs)) if (!fc[d]) delete obs[d];
        Object.assign(res, analyse(obs, fc));
        const best = Object.keys(METHODS).filter(k => res.storms[k].typicalMissInches != null)
          .sort((a, b) => res.storms[a].typicalMissInches - res.storms[b].typicalMissInches || Math.abs(res.storms[a].percentOfMeasured - 100) - Math.abs(res.storms[b].percentOfMeasured - 100))[0];
        res.closest = best || null;
      } catch (e) { res.error = e.message; }
      out.results.push(res);
      console.log(`${m.name} / ${st.name}: ${res.error || `${res.storms.model.storms} storms, closest: ${METHODS[res.closest]}`}`);
    }
  }
  await mkdir(new URL("../site/data/", import.meta.url), { recursive: true });
  await writeFile(new URL("../site/data/ratio-check.json", import.meta.url), JSON.stringify(out, null, 1));
  const md = summary(out);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, md);
  console.log("\n" + md);
  return out;
}

export function summary(out) {
  const ks = Object.keys(METHODS), pct = v => v == null ? "–" : v + "%", inch = v => v == null ? "–" : v + "″";
  let md = `## Snow ratio check\n\nSeasons: ${out.seasons.map(s => s.join(" to ")).join(", ")}\n\n` +
    `### Storm totals\n\nForecast snow as a share of measured snow, and the typical miss per storm. 100% and a small miss are best.\n\n` +
    `| Mountain | Station | Storms | Measured | ${ks.map(k => METHODS[k]).join(" | ")} | Closest |\n|---|---|---|---|${ks.map(() => "---|").join("")}---|\n`;
  for (const r of out.results) {
    if (r.error) { md += `| ${r.mountain} | ${r.station} | Failed: ${r.error} |\n`; continue; }
    md += `| ${r.mountain} | ${r.station} (${r.stationFt.toLocaleString()} ft) | ${r.storms.model.storms} | ${inch(r.measuredTotal)} | ` +
      ks.map(k => `${pct(r.storms[k].percentOfMeasured)}, miss ${inch(r.storms[k].typicalMissInches)}`).join(" | ") + ` | ${METHODS[r.closest] || "–"} |\n`;
  }
  md += `\n### Ratio test (all-snow days, measured water)\n\nTakes the forecast's water amount out of it: each method's ratio times the water the station measured.\n\n` +
    `| Mountain | Station | Days | Measured ratio | ${ks.map(k => METHODS[k]).join(" | ")} |\n|---|---|---|---|${ks.map(() => "---|").join("")}\n`;
  for (const r of out.results) if (!r.error) md += `| ${r.mountain} | ${r.station} | ${r.ratioTest.days} | ${r.ratioTest.measuredRatioMedian ?? "–"}:1 | ` +
    ks.map(k => { const x = r.ratioTest.methods[k]; return `${pct(x.percentOfMeasured)} (${x.typicalRatio ?? "–"}:1)`; }).join(" | ") + " |\n";
  return md + `\nStation gauges catch less water in windy snow, which makes measured ratios run a little high.\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
