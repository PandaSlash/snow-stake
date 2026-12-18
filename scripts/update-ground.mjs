// Saves NOAA and SNOTEL snow-on-the-ground readings, and Wisp's, Timberline's and Camelback's posted base, to site/data/ground.json.
// Runs on GitHub on a schedule, because those feeds may refuse direct requests from a phone.
import "../site/mountains.js";
import { mkdir, writeFile } from "node:fs/promises";
const get = async u => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 3000)); }
  }
};
const out = { updated: new Date().toISOString(), noaa: {}, snotel: {}, reported: {} };
// Resort-posted base depth, from the resorts' own public snow report pages (Wisp, Timberline and Camelback).
for (const m of MOUNTAINS.filter(m => m.reportedBase)) {
  try {
    const r = await fetch(m.reportedFrom || m.snowReport, { signal: AbortSignal.timeout(30000),
      headers: { "User-Agent": "SnowStake/1.0 (personal snow forecast; +https://github.com/PandaSlash/snow-stake)" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    out.reported[m.id] = { ...GROUND.parseReported[m.reportedBase](await r.text()), fetched: new Date().toISOString() };
  } catch (e) { console.warn(`${m.name} reported base: ${e.message}`); }
}
for (const m of MOUNTAINS.filter(m => !m.snotel)) {
  try { out.noaa[m.id] = GROUND.parseNoaa(await get(GROUND.noaaUrl(m))); }
  catch (e) { console.warn(`${m.name}: ${e.message}`); }
}
const ids = MOUNTAINS.flatMap(m => m.snotel || []).map(s => s.id);
if (ids.length) try { out.snotel = GROUND.parseSnotel(await get(GROUND.snotelUrl(ids))); } catch (e) { console.warn(`SNOTEL: ${e.message}`); }
await mkdir(new URL("../site/data/", import.meta.url), { recursive: true });
await writeFile(new URL("../site/data/ground.json", import.meta.url), JSON.stringify(out));
console.log(JSON.stringify(out, null, 1));
