// The list of mountains. Edit this file to add, remove or reorder them.
// `bands`: elevations to forecast; `main` is the one shown on the home screen.
// `snowRef`: volunteer stations that measure new snow daily (NOAA ACIS ids), used by scripts/ratio-check.mjs.
//   Most read at about 7 AM; dayEndsHour: 24 marks a midnight-to-midnight station.
// `obs`: weather stations for "Right now nearby", tried in order; the closest one the NWS lists is used if none answer.
// `ratio`: how snow water becomes snow, picked by the Snow ratio check: "kuchera" (Kuchera ratio) or "temp" (8 to 15:1 by temperature). Leave it out to use the model's own snowfall.
// `byElevation: true` splits rain from snow at each band (only worth it on big verticals).
// `snowReport`: the resort's own snow report page, linked as "Snow report".
// `reportedBase`: read the resort's posted base depth from that page in the scheduled job (scripts/update-ground.mjs has
//   one reader per site: "wisp", "timberline"). Vail's sites block automated requests, so those are a link only.
// `camsPage`: the resort's live cam page. `cams`: players that may be shown inside the app (opened full screen on a tap);
//   `still` is an optional preview photo. Vail's cam host (Brownrice) only plays on the resorts' own sites, so those are a link.
globalThis.MOUNTAINS = [
  { id: "whistler", name: "Whistler Blackcomb", place: "British Columbia", home: false,
    lat: 50.07, lon: -122.95, byElevation: true, main: 1,
    bands: [{ name: "Peak", ft: 7160 }, { name: "Roundhouse", ft: 6069 }, { name: "Village", ft: 2214 }],
    report: "https://www.whistlerblackcomb.com", camsPage: "https://www.whistlerblackcomb.com/the-mountain/mountain-conditions/mountain-cams.aspx", snowReport: "https://www.whistlerblackcomb.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx",
    snotel: [
      { id: "1011:WA:SNTL", name: "MF Nooksack", ft: 4970, lat: 48.8245, lon: -121.9295 },
      { id: "909:WA:SNTL", name: "Wells Creek", ft: 4030, lat: 48.8661, lon: -121.7898 } ] },
  { id: "wisp", ratio: "temp", snowRef: [{ id: "USC00186620", name: "Oakland 1 SE", ft: 2420, lat: 39.41317, lon: -79.40025 }], obs: ["2G4"], name: "Wisp", place: "Deep Creek Lake, Maryland", home: true,
    lat: 39.556, lon: -79.3613, main: 0, bands: [{ name: "Summit", ft: 3115 }], report: "https://www.wispresort.com", snowReport: "https://www.wispresort.com/the-mountain/mountain-report/", reportedBase: "wisp", camsPage: "https://www.wispresort.com/mountain-report-cams/",
    cams: [{ name: "Base Cam", note: "Frontside slopes", embed: "https://www.resortcams.com/webcams/wisp/iframe/?autoplay=1", still: "https://ftp.resortcams.com/wisp/image.jpg" },
      { name: "Mountain Park Cam", note: "Snow tubing hill", embed: "https://www.resortcams.com/webcams/wisp-resort-mountain-park/iframe?autoplay=1", still: "https://ftp.resortcams.com/wisp-resort-mountain-park/image.jpg" }],
    station: { name: "Wisp's weather station and live camera", url: "https://owc.enterprise.earthnetworks.com/OnlineWeatherCenter.aspx?aid=3183" } },
  { id: "timberline", ratio: "kuchera", snowRef: [{ id: "USC00462211", name: "Davis 3SE", ft: 3735, lat: 39.10256, lon: -79.42641 }, { id: "USC00461397", name: "Canaan Valley #2", ft: 3254, lat: 39.0483, lon: -79.4406 }], obs: ["KEKN"], name: "Timberline", place: "Davis, West Virginia", home: true,
    lat: 39.0369, lon: -79.3964, main: 0, bands: [{ name: "Summit", ft: 4268 }], report: "https://timberlinemountain.com", snowReport: "https://timberlinemountain.com/snow-report/", reportedBase: "timberline", camsPage: "https://timberlinemountain.com/snow-cams/",
    cams: [{ name: "Summit Snow Cam", embed: "https://watch.hdrelay.io/player.html?cam=cam_timberline_mountain___summit_camera_1796682333805&profile=p_mxdv28fcd5zl&sig=3d3c4c0017e940e14ff3d0e7&exp=1954364061986&dom=" },
      { name: "Base Cam", embed: "https://watch.hdrelay.io/player.html?cam=cam_timberline_mountain_camera_1796682274246&profile=p_mxdv66egq3yn&sig=0251c14815a041b18513d3ef&exp=1954364078750&dom=" }] },
  { id: "sevensprings", ratio: "kuchera", snowRef: [{ id: "USC00363928", name: "Hidden Valley", ft: 2876, lat: 40.04204, lon: -79.25661 }], obs: ["2G9"], name: "Seven Springs", place: "Laurel Highlands, Pennsylvania", home: true,
    lat: 40.0221, lon: -79.2938, main: 0, bands: [{ name: "Summit", ft: 2994 }], report: "https://www.7springs.com", camsPage: "https://www.7springs.com/the-mountain/mountain-conditions/mountain-cams.aspx", snowReport: "https://www.7springs.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx" },
  { id: "whitetail", ratio: "kuchera", snowRef: [{ id: "USC00181790", name: "Hagerstown 1E", ft: 532, lat: 39.64034, lon: -77.69778 }], obs: ["KHGR"], name: "Whitetail", place: "Mercersburg, Pennsylvania", home: true,
    lat: 39.7456, lon: -77.9392, main: 0, bands: [{ name: "Summit", ft: 1800 }], report: "https://www.skiwhitetail.com", camsPage: "https://www.skiwhitetail.com/the-mountain/mountain-conditions/mountain-cams.aspx", snowReport: "https://www.skiwhitetail.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx" },
  { id: "roundtop", ratio: "kuchera", snowRef: [{ id: "USW00014711", name: "Harrisburg International Airport", ft: 299, lat: 40.1962, lon: -76.77249, dayEndsHour: 24 }], obs: ["KCXY"], name: "Roundtop", place: "Lewisberry, Pennsylvania", home: true,
    lat: 40.106, lon: -76.9264, main: 0, bands: [{ name: "Summit", ft: 1335 }], report: "https://www.skiroundtop.com", camsPage: "https://www.skiroundtop.com/the-mountain/mountain-conditions/mountain-cams.aspx", snowReport: "https://www.skiroundtop.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx" },
  { id: "liberty", ratio: "kuchera", snowRef: [{ id: "USC00363226", name: "Cashtown 1S", ft: 710, lat: 39.88146, lon: -77.35063 }], obs: ["KXIF", "XIF", "KRSP", "KHGR"], name: "Liberty", place: "Carroll Valley, Pennsylvania", home: true,
    lat: 39.7585, lon: -77.368, main: 0, bands: [{ name: "Summit", ft: 1190 }], report: "https://www.libertymountainresort.com", camsPage: "https://www.libertymountainresort.com/the-mountain/mountain-conditions/mountain-cams.aspx", snowReport: "https://www.libertymountainresort.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx" },
];

// Snow on the ground. Used by the app and by the scheduled GitHub job.
globalThis.GROUND = {
  noaaUrl: (m) => "https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer/identify?" +
    new URLSearchParams({ geometry: `${m.lon},${m.lat}`, geometryType: "esriGeometryPoint", sr: "4326", layers: "all:3,7",
      tolerance: "1", mapExtent: [m.lon - .1, m.lat - .1, m.lon + .1, m.lat + .1].map(n => n.toFixed(4)).join(),
      imageDisplay: "400,400,96", returnGeometry: "false", f: "json" }),
  // NOAA gives depth in metres and water content in millimetres.
  parseNoaa(j) {
    const px = id => { const r = (j.results || []).find(r => r.layerId === id); const v = parseFloat(r?.attributes?.["Service Pixel Value"]); return v >= 0 && v < 50000 ? v : null; };
    const d = px(3), w = px(7);
    if (d === null) throw new Error("NOAA returned no depth");
    return { depthIn: d * 39.3701, waterIn: w === null ? null : w / 25.4 };
  },
  snotelUrl(ids, now = new Date()) {
    const day = o => new Date(now - o * 864e5).toISOString().slice(0, 10);
    return "https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data?stationTriplets=" + ids.join() +
      `&elements=SNWD,WTEQ&duration=DAILY&beginDate=${day(8)}&endDate=${day(0)}`;
  },
  // Resort-posted base depth, read from the resort's snow report page (see `reportedBase`). Inches; lo = hi for one number.
  parseReported: {
    wisp(html) {
      const m = html.match(/<h6>\s*Current Base\s*<\/h6>\s*<h3>\s*([\d.]+)/i);
      if (!m) throw new Error("Current Base not found on the page");
      const posted = html.match(/(?:article:modified_time|og:updated_time)"\s+content="([^"]+)"/)?.[1] || null;
      return { lo: +m[1], hi: +m[1], posted };
    },
    timberline(html) {
      const v = label => html.match(new RegExp(`>\\s*${label}\\s*</p>\\s*<p>\\s*([\\d.]+)\\s*in`, "i"))?.[1];
      const lo = v("Base Lo"), hi = v("Base Hi");
      if (lo == null && hi == null) throw new Error("Base Lo/Hi not found on the page");
      return { lo: +(lo ?? hi), hi: +(hi ?? lo), posted: null };
    },
  },
  parseSnotel(j) {
    const out = {};
    for (const s of j) {
      const get = c => (s.data.find(d => d.stationElement.elementCode === c)?.values || []).filter(v => v.value != null);
      out[s.stationTriplet] = { depth: get("SNWD"), water: get("WTEQ") };
    }
    return out;
  },
};
