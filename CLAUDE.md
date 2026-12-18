# Snow Stake: project notes for Claude Code

Snow Stake is Mac's OpenSnow-style snowfall forecast app for his iPhone. It's an installable web app (PWA), published with GitHub Pages and added to the iPhone home screen from Safari. It's not an App Store app: Mac is on Windows, so a native app was ruled out. These notes carry over from the claude.ai chat where the app was built.

## Mountains
Whistler Blackcomb (BC), plus seven closer to home (Mac lives near Baltimore): Wisp (MD), Timberline (Davis, WV, not Oregon), Seven Springs (PA), Whitetail (PA), Roundtop (PA), Liberty (PA), Camelback (Tannersville, PA, Poconos; added 2026-12-18). All of them are defined in `site/mountains.js`.

## How it works
- `site/index.html`, `site/app.js`: the whole app, plain JS, no build step. Open `site/index.html` directly to try it.
- Forecasts: the Open-Meteo forecast API. Ski days run 6 PM to 6 PM, with an overnight bar and a daytime bar. Bars are blue for snow, green for rain, blue/green stripes for a mix, and orange for 6"+ days. These colours passed the dataviz palette validator; keep them.
- Whistler splits rain from snow by wet-bulb temperature at three elevations (Peak, Roundhouse, Village). For the US mountains the model decides how much water falls as snow, and each mountain's `ratio` in `site/mountains.js` turns it into snow: `"kuchera"` (Timberline, Seven Springs, Whitetail, Roundtop, Liberty, Camelback), `"temp"` 8–15:1 (Wisp), or none = the model's own figure, effectively 7:1 (no mountain now). Picked by the Snow ratio check on 2026-12-18. Whitetail's check narrowly favoured the model (1.4″ vs 1.6″ miss, 7 storms), but Mac chose Kuchera because the model totalled only 66% of measured snow vs Kuchera's 97%, and the reference station is far below the summit. Kuchera needs pressure-level temperatures, which are fetched for every point (and for the ensemble only on Kuchera mountains); if they're missing, it falls back to the temperature-based ratio.
- Ensemble: 51 European + 31 American runs give the chance of 6"+ per day and a likely range.
- National Weather Service (US mountains only): alerts, forecast discussion, snow level, NWS snowfall and current conditions. Each mountain's `obs` lists its current-conditions stations. Liberty tries Raven Rock (KXIF/XIF) first, but its NWS id is unconfirmed.
- Snow on the ground: NOAA NOHRSC for the US mountains, and SNOTEL MF Nooksack and Wells Creek (near Mt. Baker) for Whistler. `scripts/update-ground.mjs` refreshes it in `.github/workflows/publish.yml` four times a day.
- Mountain reported base ("Base depth" for Whistler): `update-ground.mjs` reads Wisp's "Current Base" and Timberline's "Base Lo/Hi" from their public snow report pages (`snowReport`, readers in `GROUND.parseReported`) into `ground.json` → `reported`. The Vail resorts (Whistler, Seven Springs, Whitetail, Roundtop, Liberty) block automated requests, so they get a "Snow report" link only. Mac decided against scraping around that block, and SnoCountry (all 7 resorts, but a paid key bought by phone) is the licensed alternative if that changes.
- Camelback's base is read from conditions.camelbackresort.com/conditions/snow-report/ (the report framed inside its snow report page; `reportedFrom`, robots.txt allows it). Its cams are WetMet frame players embedded the official way.
- Mountain cams: Wisp's two resortcams.com players open full screen in the app (outside `#app`, so redraws don't restart them), with Wisp's still photos as tiles. Brownrice (all Vail resorts) shows "This web site is not allowed to embed this webcam", and Timberline's HDRelay player plays on localhost but won't start on pandaslash.github.io (domain lock). So those are "Live cams" links to the resort's cam page. Don't work around either lock.
- Wisp's own Earth Networks station is shown as a link only. Its data comes through a private feed, so don't copy it into the app.

## Repo and publishing
- Public repo `PandaSlash/snow-stake`, live at https://pandaslash.github.io/snow-stake/. Pages source is GitHub Actions; workflows have read and write permission.
- Git and the GitHub CLI were installed with winget on 2026-12-18; `gh` is Git's credential helper (expiring token that gh refreshes). Node isn't installed locally; the scripts run in Actions. `.claude/launch.json` serves `site/` on localhost:8765 with Python for testing.
- The ratio check commits its results with the workflow token, which doesn't trigger Publish, so new results reach the site at the next scheduled publish (within 6 hours).

## Snow ratio check results (2026-12-18, 2024-25 to 2026-12-17)
Typical miss per storm, model / 10:1 / Kuchera / temp:
- Wisp, Oakland 1 SE: 5.6 / 4.7 / 5.0 / **4.5″**
- Timberline, Davis 3SE: 6.8 / 5.9 / **5.3** / 5.3″; Canaan Valley #2: 5.1 / 4.5 / **3.7** / 4.0″
- Seven Springs, Hidden Valley: 4.5 / 3.4 / **2.8** / 2.8″
- Whitetail, Hagerstown 1E: **1.4** / 1.5 / 1.6 / 1.5″ (only 7 storms; the model totals only 66% of measured, Kuchera 97%)
- Roundtop, Harrisburg: 1.7 / 1.2 / **0.9** / 1.2″; Liberty, Cashtown 1S: 1.3 / 1.3 / **1.1** / 1.4″
- Camelback (run 2026-12-18): Mount Pocono 0.7 N (CoCoRaHS, 1,890 ft, 6 mi, 19 storms): 2.1 / 1.6 / **1.4** / 1.6″, Kuchera totals 96% of measured; Canadensis East (1,111 ft, 14 storms): 2.8 / 2.3 / 2.2 / 2.2″.
- At the high stations even the best method totals only 44–55% of measured snow: the forecast's water itself runs low (e.g. Davis, Jan 1–25, 2025: 3.5″ forecast vs 5.0″ measured, 73″ of snow). Upslope snow is under-forecast before any ratio is applied.
- The ratio test (all-snow days with measured water) found only 0–2 qualifying days per station, so it doesn't tell us much yet.

## Known weak spots
   - Timberline's current-conditions station is Elkins, about 2,000 ft lower than the summit.
   - Whitetail's snowfall reference is Hagerstown 1E, 15 miles away in the valley at 532 ft.
   - Roundtop and Liberty also have only valley-floor snowfall stations.
   - Davis 3SE and Canaan Valley #2 are the good Timberline references. Hidden Valley is good for Seven Springs, and Oakland 1 SE for Wisp.
   - Observed hint: Oakland logged 16" from 2.17" of water on Jan 25–27, 2026 (about 7:1), so Kuchera may not win everywhere.

## Mac's preferences
Concrete numbers and actionable steps. He's direct and likes to refine in rounds. Explain the GitHub steps plainly; he's new to Actions and Pages.
