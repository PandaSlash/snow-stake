# Snow Stake

Ten-day snowfall forecasts for Whistler Blackcomb, Wisp, Timberline (WV), Seven Springs, Whitetail, Roundtop and Liberty. It installs on an iPhone from Safari. No Mac, App Store account or API key needed.

**Try it on your PC first:** unzip the folder and double-click `site/index.html`. Snow on the ground may be blank until the app is on GitHub.

## Put it on your iPhone

1. On github.com, create a new **public** repository named `snow-stake`.
2. Open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Back on the repository's main page, choose **uploading an existing file**. Drag in everything inside the unzipped `snow-stake` folder: `site`, `scripts`, `.github` and `README.md`. Click **Commit changes**.
4. Open the **Actions** tab and wait for the green check. If no run is listed, `.github` didn't upload: choose **Add file > Create new file**, name it `.github/workflows/publish.yml`, and paste in that file's contents.
5. On the iPhone, open `https://YOUR-USERNAME.github.io/snow-stake/` in **Safari**, then tap **Share > Add to Home Screen**.

## Change the mountains

Edit `site/mountains.js`. Copy an entry, then change its id, name, coordinates and elevation.

## Check which snow ratio works best

The **Snow ratio check** job compares past forecasts with snowfall measured at volunteer weather stations near each mountain (listed as `snowRef` in `site/mountains.js`). It tries four ways of turning forecast water into snow: the model's own figure (what the app uses now), 10:1, Kuchera, and a temperature-based 8 to 15:1.

To run it: open the **Actions** tab, choose **Snow ratio check**, then **Run workflow**. It takes a few minutes. Click the finished run to see the results table. They're also saved to `site/data/ratio-check.json` and appear on your site after the next publish.

## Where the numbers come from

| What | Source |
|---|---|
| Snowfall, rain, temperature, wind | Open-Meteo (free for non-commercial use, CC BY 4.0) |
| Chance of 6"+ and likely range | Open-Meteo ensemble API: 51 European (ECMWF) and 31 American (GFS) runs |
| Alerts, forecast discussion, snow level, NWS snowfall, current conditions (US mountains) | National Weather Service, api.weather.gov |
| Snow on the ground, US mountains | NOAA NOHRSC snow analysis, 1 km grid |
| Snow on the ground near Whistler | USDA SNOTEL stations MF Nooksack and Wells Creek, in Washington |

Each ski day runs 6 PM the evening before to 6 PM, split into an overnight bar and a daytime bar. Bars are blue for snow, green for rain, blue-and-green stripes for a mix, and orange for a 6"+ day. A rainy day's bar counts each inch of rain as 10 inches, so it still shows.

Whistler's rain/snow split is calculated here, hour by hour, from the wet-bulb temperature at each elevation. The other mountains use the weather model's own snowfall figure.

GitHub refreshes the snow-on-the-ground readings four times a day. It pauses scheduled jobs in public repositories after 60 days without activity; if that happens, press **Enable workflow** in the Actions tab.
