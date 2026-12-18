# Snow Stake: project notes for Claude Code

Snow Stake is Mac's OpenSnow-style snowfall forecast app for his iPhone. It's an installable web app (PWA), published with GitHub Pages and added to the iPhone home screen from Safari. It's not an App Store app: Mac is on Windows, so a native app was ruled out. These notes carry over from the claude.ai chat where the app was built.

## Mountains
Whistler Blackcomb (BC), plus six close to home (Mac lives near Baltimore): Wisp (MD), Timberline (Davis, WV, not Oregon), Seven Springs (PA), Whitetail (PA), Roundtop (PA), Liberty (PA). All of them are defined in `site/mountains.js`.

## How it works
- `site/index.html`, `site/app.js`: the whole app, plain JS, no build step. Open `site/index.html` directly to try it.
- Forecasts: the Open-Meteo forecast API. Ski days run 6 PM to 6 PM, with an overnight bar and a daytime bar. Bars are blue for snow, green for rain, blue/green stripes for a mix, and orange for 6"+ days. These colours passed the dataviz palette validator; keep them.
- Whistler splits rain from snow by wet-bulb temperature at three elevations (Peak, Roundhouse, Village). The US mountains use the model's own snowfall figure, which is effectively 7:1.
- Ensemble: 51 European + 31 American runs give the chance of 6"+ per day and a likely range.
- National Weather Service (US mountains only): alerts, forecast discussion, snow level, NWS snowfall and current conditions. Each mountain's `obs` lists its current-conditions stations. Liberty tries Raven Rock (KXIF/XIF) first, but its NWS id is unconfirmed.
- Snow on the ground: NOAA NOHRSC for the US mountains, and SNOTEL MF Nooksack and Wells Creek (near Mt. Baker) for Whistler. `scripts/update-ground.mjs` refreshes it in `.github/workflows/publish.yml` four times a day.
- Wisp's own Earth Networks station is shown as a link only. Its data comes through a private feed, so don't copy it into the app.

## Not done yet
0. The two GitHub Actions files are in `move-to-github-workflows/` because the chat couldn't write into `.github` on this PC. Move them to `.github/workflows/` (create it), delete the empty folder, then go on.
1. The repo doesn't exist. Create it public as `PandaSlash/snow-stake`, push, set Pages source to GitHub Actions, and give workflows read and write permission. Mac is signed in with `gh auth login`; ask before each step.
2. Run the **Snow ratio check** (`.github/workflows/ratio-check.yml` → `scripts/ratio-check.mjs`). It compares four ways of turning water into snow: the model's own snowfall, 10:1, Kuchera, and temperature-based 8–15:1. It checks them against volunteer snowfall stations (`snowRef` in `site/mountains.js`) over the 2024-25 and 2025-26 winters and this season so far. Then switch each US mountain to the method with the smallest typical miss. It has only been tested with made-up data, because Open-Meteo's historical forecast API and ACIS couldn't be reached from the chat's workspace, so check the first real run carefully.
3. Known weak spots:
   - Timberline's current-conditions station is Elkins, about 2,000 ft lower than the summit.
   - Whitetail's snowfall reference is Hagerstown 1E, 15 miles away in the valley at 532 ft.
   - Roundtop and Liberty also have only valley-floor snowfall stations.
   - Davis 3SE and Canaan Valley #2 are the good Timberline references. Hidden Valley is good for Seven Springs, and Oakland 1 SE for Wisp.
   - Observed hint: Oakland logged 16" from 2.17" of water on Jan 25–27, 2026 (about 7:1), so Kuchera may not win everywhere.

## Mac's preferences
Concrete numbers and actionable steps. He's direct and likes to refine in rounds. Explain the GitHub steps plainly; he's new to Actions and Pages.
