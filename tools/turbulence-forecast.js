// Turbulence forecast: the GFS clear-air turbulence field on a map, the warnings and pilot reports over it, and a check of one route.
// The functions above "MARK: Page" are pure: the static pages were written with the same ones.

import { airport as airportOf } from "./airports.js";
import { CATEGORIES, LEVELS, category, field, manifest } from "./forecast-tiles.js";
import { Camera, glyph, html, outlines, project, svg, unproject, wireMap } from "./map-view.js";
import { ageText, decode, face, feedURL, parseFeed, sentence, thinned } from "./pirep-reports.js";
import { MAJORS, MONTHS, REGIONS } from "./turbulence-forecast-data.js";

const MINUTE = 60000, HOUR = 60 * MINUTE, RAD = Math.PI / 180;
const AHEAD = 48, STEP = 3;
export const CRUISE_KT = 460, LEG_MIN = 10, CLIMB_MIN = 20;
const NEAR_NM = 100;
const TONES = { turbulence: 0, wave: 1, storm: 2 };

// MARK: Warnings

const SERVICE = "https://mapservices.weather.noaa.gov/vector/rest/services/aviation/awc_aviation_weather/MapServer/";
const SOURCES = [
  { name: "US SIGMETs", layer: 111, where: "hazard IN ('TURB','CONVECTIVE')", fields: "hazard,raw_text,valid_time_from,valid_time_to,min_ft_msl,max_ft_msl", parse: usSigmet },
  { name: "international SIGMETs", layer: 112, where: "hazard IN ('TURB','MTW','TS')", fields: "hazard,qualifier,icaoid,firname,seriesid,validtimef,validtimet,base,top,rawsigmet", parse: worldSigmet },
  { name: "G-AIRMETs", layer: 110, where: "hazard IN ('TURB-HI','TURB-LO')", fields: "severity,validtime,base,top", parse: gairmet },
];
const queryURL = ({ layer, where, fields }) => `${SERVICE}${layer}/query?${new URLSearchParams({ where, outFields: fields, outSR: 4326, geometryPrecision: 3, f: "geojson" })}`;

/// "2026/12/25 18:00:00+00" as milliseconds.
const time = text => Date.parse(text.replace(/^(\d+)\/(\d+)\/(\d+) (.{8}).*$/, "$1-$2-$3T$4Z"));
/// Feet, `null` when the service left the field empty.
const feet = value => value === null || value === undefined || !String(value).trim() || Number.isNaN(Number(value)) ? null : Number(value);
const capital = text => text && text[0].toUpperCase() + text.slice(1);
const titled = text => text.toLowerCase().replace(/(^|[\s-])\S/g, letter => letter.toUpperCase());

function usSigmet({ hazard, raw_text: raw, valid_time_from: from, valid_time_to: to, min_ft_msl: base, max_ft_msl: top }) {
  const isStorm = hazard === "CONVECTIVE", states = (raw.match(/\n\s*([A-Z ,]+?)\s*\n\s*FROM /)?.[1] ?? "").split(/[\s,]+/).filter(word => /^[A-Z]{2}$/.test(word));
  // "BTN 070 AND FL220": the service leaves such a layer out of its own fields.
  const [, low, high] = !isStorm && feet(base) === null && feet(top) === null && raw.match(/BTN\s+(?:FL)?(\d{3})\s+AND\s+(?:FL)?(\d{3})/) || [];
  if (low) { base = low * 100; top = high * 100; }
  return {
    kind: "SIGMET", hazard: isStorm ? "storm" : "turbulence", title: isStorm ? "Thunderstorms" : "Severe turbulence",
    area: states.length > 6 ? `${states.slice(0, 5).join(", ")} and ${states.length - 5} more states` : states.join(", "), from, to, base: isStorm ? feet(base) || null : feet(base), top: feet(top), raw,
  };
}

const QUALIFIERS = { EMBD: "Embedded", FRQ: "Frequent", SQL: "Squall line", OBSC: "Obscured", ISOL: "Isolated", OCNL: "Occasional", SEV: "Severe" };

function worldSigmet({ hazard, qualifier, firname, validtimef, validtimet, base, top, rawsigmet: raw }) {
  const name = { TURB: "turbulence", MTW: "mountain wave", TS: "thunderstorms" }[hazard], how = QUALIFIERS[qualifier?.trim()];
  return {
    kind: "SIGMET", hazard: { TURB: "turbulence", MTW: "wave", TS: "storm" }[hazard], title: how ? `${how} ${name}` : capital(name),
    area: titled(firname.replace(/^[A-Z]{4} /, "")) + " region", from: time(validtimef), to: time(validtimet), base: feet(base), top: feet(top), raw,
  };
}

/// A G-AIRMET is a picture for one moment, issued every 3 hours: it counts for the hours around it.
function gairmet({ severity, validtime, base, top }) {
  const at = time(validtime), level = text => text === "SFC" ? 0 : feet(text) === null ? null : text * 100;
  return {
    kind: "G-AIRMET", hazard: "turbulence", title: severity?.trim() === "SEV" ? "Severe turbulence" : "Moderate turbulence",
    area: "", at, from: at - STEP * HOUR, to: at + STEP * HOUR, base: level(base), top: level(top), raw: "",
  };
}

/// Rings of a shape as [lon, lat] without a jump at the 180° meridian: each point lies within 180° of the one before it.
export function unwrap(geometry) {
  const rings = !geometry ? [] : geometry.type === "Polygon" ? geometry.coordinates : geometry.type === "MultiPolygon" ? geometry.coordinates.flat() : [];
  let first;
  return rings.map(ring => {
    let last = first ?? ring[0][0];
    const points = ring.map(([lon, lat]) => [last = lon + 360 * Math.round((last - lon) / 360), lat]);
    first ??= points[0][0];
    return points;
  });
}

/// The features of one layer as warnings. Shapes that repeat are left out.
export function parseWarnings(geojson, parse) {
  if (!Array.isArray(geojson.features)) throw new Error("not a warning feed");
  const found = new Map();
  for (const { geometry, properties } of geojson.features) {
    const rings = unwrap(geometry);
    if (!rings.length) continue;
    const warning = parse(properties), id = `${warning.kind} ${warning.from} ${warning.title} ${rings[0].slice(0, 3).join(" ")} ${warning.top}`;
    if (!found.has(id)) found.set(id, { ...warning, id, rings });
  }
  return [...found.values()];
}
export const PARSERS = { usSigmet, worldSigmet, gairmet };

const flightLevel = feet => feet === 0 ? "the surface" : feet >= 18000 ? `FL${feet / 100}` : `${String(feet).replace(/\B(?=(\d{3})+$)/g, ",")} ft`;

/// "FL290 to FL390", "up to FL430, base not given", "altitude not given".
export function layerText({ hazard, base, top }) {
  if (base === null && top === null) return "altitude not given";
  if (top === null) return `from ${flightLevel(base)}, top not given`;
  if (base === null && hazard === "storm") return `tops ${flightLevel(top)}`;
  if (base === null) return `up to ${flightLevel(top)}, base not given`;
  return `${flightLevel(base)} to ${flightLevel(top)}`.replace(/^the /, "");
}

export function contains({ rings }, lat, lon) {
  return [-360, 0, 360].some(turn => {
    let inside = false;
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[i], [x2, y2] = ring[j];
      if (y1 > lat !== y2 > lat && lon + turn < (x2 - x1) * (lat - y1) / (y2 - y1) + x1) inside = !inside;
    }
    return inside;
  });
}

const isActive = (warning, at) => warning.from <= at && at < warning.to;

// MARK: Regions

/// `box` is south, north, west, east; west above east crosses the 180° meridian.
export const inBox = ([south, north, west, east], lat, lon) => lat >= south && lat <= north && ((lon - west) % 360 + 360) % 360 <= ((east - west) % 360 + 360) % 360;

/// Places every `step` degrees over a box, its edges too.
export function grid([south, north, west, east], step) {
  const width = ((east - west) % 360 + 360) % 360, rows = Math.max(1, Math.round((north - south) / step)), columns = Math.max(1, Math.round(width / step));
  return Array.from({ length: (rows + 1) * (columns + 1) }, (_, i) => ({
    lat: south + (north - south) * Math.floor(i / (columns + 1)) / rows,
    lon: (west + width * (i % (columns + 1)) / columns + 540) % 360 - 180,
  }));
}

/// A warning touches a box: a corner of it inside the box, or a place of the box inside the warning.
export const touches = (warning, box) => warning.rings.some(ring => ring.some(([lon, lat]) => inBox(box, lat, lon))) || grid(box, 4).some(({ lat, lon }) => contains(warning, lat, lon));

/// The part of an area with medium or high potential, 0 to 1. `null` without any data.
export function share(places, value) {
  let area = 0, rough = 0;
  for (const { lat, lon } of places) {
    const step = category(value(lat, lon) ?? null), weight = Math.cos(lat * RAD);
    if (step === null) continue;
    area += weight;
    if (step >= 2) rough += weight;
  }
  return area ? rough / area : null;
}
const percent = part => part === 0 ? "0%" : part < 0.01 ? "less than 1%" : `${Math.round(part * 100)}%`;
const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

// MARK: Route

/// Great circle distance in nautical miles.
export function distance(a, b) {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.lon) * RAD / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h))) / RAD * 60;
}

/// The place at a part of the great circle, 0 to 1.
export function along(a, b, part) {
  const angle = distance(a, b) / 60 * RAD, from = Math.sin((1 - part) * angle) / Math.sin(angle), to = Math.sin(part * angle) / Math.sin(angle);
  const vector = ({ lat, lon }) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const p = vector(a), q = vector(b), [x, y, z] = p.map((value, i) => value * from + q[i] * to);
  return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD };
}

/// The frame nearest to a time; `undefined` when the run does not reach it.
export function frameAt(frames, at) {
  const near = frames.reduce((best, frame) => Math.abs(Date.parse(frame) - at) < Math.abs(Date.parse(best) - at) ? frame : best, frames[0]);
  return near && Math.abs(Date.parse(near) - at) <= STEP * HOUR / 2 ? near : undefined;
}

/// The flight in steps of 10 minutes, without wind: the minute after takeoff, the place, the time and the frame of the forecast for it.
export function flight(from, to, departure, frames) {
  const nm = distance(from, to), minutes = nm / CRUISE_KT * 60;
  return {
    nm, minutes,
    legs: Array.from({ length: Math.ceil(minutes / LEG_MIN) }, (_, i) => {
      const minute = i * LEG_MIN, middle = Math.min(minute + LEG_MIN / 2, minutes), at = departure + middle * MINUTE;
      return { minute, end: Math.min(minute + LEG_MIN, minutes), ...along(from, to, middle / minutes), at, frame: frameAt(frames, at), isCruise: minute >= CLIMB_MIN && minute + LEG_MIN <= minutes - CLIMB_MIN };
    }),
  };
}

/// "2 h 10 min", rounded to 10 minutes.
export function duration(minutes) {
  const tens = Math.round(minutes / 10) * 10, hours = Math.floor(tens / 60);
  return [hours && `${hours} h`, (tens % 60 || !hours) && `${tens % 60} min`].filter(Boolean).join(" ");
}

/// Stretches of the cruise with one category each. `values` has a value per leg, `null` without data. Clear stretches are left out.
export function stretches(legs, values) {
  const found = [];
  legs.forEach((leg, i) => {
    const step = category(values[i]), last = found.at(-1);
    if (!leg.isCruise || !step) return;
    if (last?.step === step && last.end === leg.minute) { last.end = leg.end; last.legs.push(leg); }
    else found.push({ step, start: leg.minute, end: leg.end, legs: [leg] });
  });
  return found;
}

/// The answer in one line.
export function verdict(legs, values, level) {
  const cruise = legs.map((leg, i) => ({ leg, value: values[i] })).filter(({ leg }) => leg.isCruise), known = cruise.filter(({ value }) => value !== null);
  if (!cruise.length) return "This flight is all climb and descent, below the levels of the model. Go by the warnings and pilot reports.";
  if (!known.length) return "No forecast for this route right now. Go by the warnings and pilot reports.";
  const missing = cruise.length - known.length, gap = missing ? ` No forecast yet for about ${duration(missing * LEG_MIN)} of the flight.` : "";
  const parts = stretches(legs, values), top = Math.max(0, ...parts.map(({ step }) => step));
  if (!top) return `The model shows no clear-air turbulence in cruise at ${level}.${gap}`;
  const total = step => parts.filter(part => part.step === step).reduce((sum, { start, end }) => sum + end - start, 0), first = parts.find(({ step }) => step === top);
  const rest = top === 3 && total(2) ? `, and medium for about ${duration(total(2))}` : "";
  return `${capital(CATEGORIES[top])} potential for about ${duration(total(top))}, starting ${duration(first.start)} after takeoff${rest}, at ${level}.${gap}`;
}

/// Turbulence and storm SIGMETs and G-AIRMETs under the line, with the first and last minute of the crossing.
export function crossings(warnings, from, to, { minutes }, departure) {
  const steps = Math.max(20, Math.ceil(minutes)), points = Array.from({ length: steps + 1 }, (_, i) => ({ ...along(from, to, i / steps), minute: i / steps * minutes }));
  return warnings.flatMap(warning => {
    const inside = points.filter(({ lat, lon }) => contains(warning, lat, lon));
    if (!inside.length) return [];
    const start = inside[0].minute, end = inside.at(-1).minute;
    // What tops out below the levels of the model matters only in climb and descent.
    if (warning.top !== null && warning.top < 18000 && start > CLIMB_MIN && end < minutes - CLIMB_MIN) return [];
    return [{ warning, start, end, isValid: warning.from <= departure + end * MINUTE && departure + start * MINUTE < warning.to }];
  }).sort((a, b) => a.start - b.start);
}

/// The SIGMETs in force on the line while the flight is there, one sentence for each kind, turbulence first. Empty without them: that is no proof of a clear line.
export function sigmetSentences(under, departure, minutes) {
  const total = Math.max(10, Math.round(minutes / 10) * 10), groups = new Map();
  for (const { warning, start, end, isValid } of under) {
    if (!isValid || warning.kind !== "SIGMET") continue;
    // Only the minutes before the SIGMET ends count, rounded to 10 like every time in the answer.
    const tens = at => Math.round(at / 10) * 10, from = Math.min(tens(Math.max(start, (warning.from - departure) / MINUTE)), total - 10);
    const to = Math.min(Math.max(tens(Math.min(end, (warning.to - departure) / MINUTE)), from + 10), total);
    groups.set(warning.title, [...groups.get(warning.title) ?? [], { warning, from, to }]);
  }
  return [...groups].sort(([, [a]], [, [b]]) => TONES[a.warning.hazard] - TONES[b.warning.hazard]).map(([title, found]) => {
    const name = title.toLowerCase().replace("thunderstorms", "thunderstorm"), from = Math.min(...found.map(({ from }) => from)), to = Math.max(...found.map(({ to }) => to));
    const isWhole = from === 0 && to === total;
    const when = isWhole ? "the whole flight" : from === 0 ? `the first ${duration(to)}` : to === total ? `the last ${duration(total - from)}` : `${duration(from)} to ${duration(to)} after takeoff`;
    if (found.length > 1) return `${found.length} ${name} SIGMETs cover parts of ${isWhole ? "the flight" : from && to !== total ? `the flight, ${when}` : when}.`;
    return `${/^[aeiou]/.test(name) ? "An" : "A"} ${name} SIGMET covers ${when}, ${layerText(found[0].warning)}.`;
  });
}

// MARK: Airports

const plain = text => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim().replace(/\s+/g, " ");
const hasIATA = ({ codes }) => codes.some(code => /^[A-Z]{3}$/.test(code));
/// The place in the list of large airports, -1 for the others. The coordinates tell Cape Town from Cleburne, both CPT.
const majorIndex = ({ codes, lat, lon }) => MAJORS.findIndex(major => codes.includes(major.code) && Math.abs(major.lat - lat) < 0.2 && Math.abs(major.lon - lon) < 0.2);
/// "JFK" for passengers, the first code when there is no IATA one.
export const shortCode = ({ codes }) => codes.find(code => /^[A-Z]{3}$/.test(code)) ?? codes[0];
export const airportLabel = airport => `${shortCode(airport)} ${airport.city || airport.name}`;

/// The exact code first, then the city, then the start of a code, then the name. Large airports lead within each.
export function searchAirports(list, text) {
  const query = plain(text);
  if (!query) return [];
  const rank = airport => airport.codes.includes(query) ? 0 : plain(airport.city).startsWith(query) ? 1
    : airport.codes.some(code => code.startsWith(query)) ? 2 : plain(airport.name).includes(query) ? 3 : 4;
  const found = list.map(airport => ({ airport, rank: rank(airport) })).filter(({ rank }) => rank < 4);
  if (!found.length && query.includes(" ")) {
    // "JFK New York", the label this page writes itself.
    const code = query.split(" ").find(word => /^[A-Z0-9]{3,4}$/.test(word) && list.some(({ codes }) => codes.includes(word)));
    return code ? searchAirports(list, code) : [];
  }
  const order = ({ airport, rank }) => [rank, (majorIndex(airport) + MAJORS.length + 1) % (MAJORS.length + 1), hasIATA(airport) ? 0 : 1, -airport.runways.length];
  return found.map(item => ({ ...item, order: order(item) }))
    .sort((a, b) => { const i = a.order.findIndex((value, i) => value !== b.order[i]); return i < 0 ? 0 : a.order[i] - b.order[i]; })
    .slice(0, 8).map(({ airport }) => airport);
}

// MARK: Time

const utc = at => `${new Date(at).toISOString().slice(11, 16)}Z`;
const local = (at, options = { weekday: "short", hour: "numeric", minute: "2-digit" }) => new Date(at).toLocaleString("en-US", options);
const both = at => `${utc(at)}, ${local(at)} your time`;

/// `null` for a departure the forecast covers, otherwise what to tell the visitor.
export function departureProblem(departure, now) {
  if (!Number.isFinite(departure)) return "Pick a date and time of departure.";
  if (departure < now - 12 * HOUR) return "That departure has passed. Pick a new time.";
  if (departure <= now + AHEAD * HOUR) return null;
  return `The forecast reaches ${AHEAD} hours ahead. For this departure, come back after ${local(departure - AHEAD * HOUR, { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}.`;
}

// MARK: Markup of the static pages

const LABELS = Array.from({ length: AHEAD / STEP + 1 }, (_, i) => i ? `+${i * STEP} h` : "Now");
const address = ({ slug }) => `/tools/turbulence-forecast/${slug}.html`;

export const regionLinks = current => `<nav class="chips" aria-label="Turbulence forecast by region">
          ${[{ name: "World", url: "/tools/turbulence-forecast.html", slug: undefined }, ...REGIONS.map(region => ({ ...region, url: address(region) }))]
    .map(({ name, url, slug }) => `<a href="${url}"${slug === current ? ' aria-current="page"' : ""}>${name}</a>`).join("\n          ")}
        </nav>`;

export const routeHTML = () => `<form class="route-form" id="route" autocomplete="off" novalidate>
          <div class="place">
            <label for="from">From</label>
            <input id="from" type="text" placeholder="JFK or New York" spellcheck="false" autocapitalize="off">
            <div class="matches" aria-live="polite"></div>
          </div>
          <div class="place">
            <label for="to">To</label>
            <input id="to" type="text" placeholder="LHR or London" spellcheck="false" autocapitalize="off">
            <div class="matches" aria-live="polite"></div>
          </div>
          <div class="when">
            <label for="departure">Departure, your local time</label>
            <input id="departure" type="datetime-local">
          </div>
          <button class="btn btn-sign" type="submit">Check my flight</button>
          <p class="problem" id="problem" role="alert"></p>
        </form>
        <section class="answer" id="answer" aria-live="polite" hidden></section>`;

export const mapHTML = region => `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
          <defs>
            <path id="glyph-turbulence" d="M-6-3.6q1.5-2 3 0t3 0 3 0 3 0M-6 .2q1.5-2 3 0t3 0 3 0 3 0M-6 4q1.5-2 3 0t3 0 3 0 3 0"/>
            <path id="glyph-urgent" d="M0-5.6V1.4M0 5.2v.2"/>
            <path id="glyph-plain" d="M-3.4 3.6a2.7 2.7 0 0 1-.2-5.3 3.6 3.6 0 0 1 6.9-.3 2.8 2.8 0 0 1 0 5.6Z"/>
          </defs>
        </svg>
        <div class="map-box">
          <svg class="map ground" id="ground" aria-hidden="true"><g id="land"><g id="world"></g><use id="west" href="#world" x="-1"/><use id="east" href="#world" x="1"/></g></svg>
          <canvas id="field" aria-hidden="true"></canvas>
          <svg class="map" id="map" role="img" aria-label="Turbulence forecast map${region ? ` of ${region.place}` : " of the world"}. The warnings and reports are listed below it.">
            <g id="over"><g id="shapes"></g><use id="over-west" href="#shapes" x="-1"/><use id="over-east" href="#shapes" x="1"/></g>
            <g id="cities"></g>
            <g id="marks"></g>
            <g id="home"></g>
          </svg>
          <div class="zoom">
            <button id="zoom-in" type="button" aria-label="Zoom in">+</button>
            <button id="zoom-out" type="button" aria-label="Zoom out">−</button>
          </div>
          <div class="first" id="first">
            <p id="first-text" aria-live="polite">Loading the forecast…</p>
            <button class="second" id="first-retry" type="button" hidden>Try again</button>
          </div>
        </div>
        <div class="times" id="times" role="group" aria-label="Forecast hour">
          ${LABELS.map((label, i) => `<button type="button" value="${i}" aria-pressed="${!i}"${i * STEP % 24 ? "" : ' class="day"'}>${label}<small>&nbsp;</small></button>`).join("\n          ")}
        </div>
        <div class="controls">
          <div class="jump" id="jump" role="group" aria-label="Jump to an hour">
            ${[0, 24, 48].map(hours => `<button type="button" value="${hours / STEP}" aria-pressed="${!hours}">${hours ? `+${hours} h` : "Now"}</button>`).join("\n            ")}
          </div>
          <div id="level" role="group" aria-label="Flight level">
            ${LEVELS.map(({ name }, i) => `<button type="button" value="${i}" aria-pressed="${!i}">${name}</button>`).join("\n            ")}
          </div>
          <fieldset class="shown" id="shown">
            <legend>On the map</legend>
            <label><input type="checkbox" value="warnings" checked> Warnings</label>
            <label><input type="checkbox" value="reports" checked> Pilot reports</label>
            <label><input type="checkbox" value="storms" checked> Storms</label>
          </fieldset>${region?.slug === "united-states" ? `
          <button class="second" id="denver" type="button">Denver and the Rockies</button>` : ""}
        </div>
        <ul class="legend" aria-label="Legend">
          <li><span class="swatch low"></span>Low potential</li>
          <li><span class="swatch medium"></span>Medium</li>
          <li><span class="swatch high"></span>High</li>
          <li><span class="edge sigmet"></span>Turbulence SIGMET</li>
          <li><span class="edge gairmet"></span>G-AIRMET</li>
          <li><span class="edge storm"></span>Storm SIGMET</li>
          <li><svg viewBox="-12 -12 24 24" aria-hidden="true"><g class="mark moderate"><circle r="11"/><use href="#glyph-turbulence"/></g></svg>Pilot report</li>
        </ul>`;

export const listHTML = region => `<div class="state">
          <p id="status" role="status"></p>
          <button class="second" id="retry" type="button" hidden>Try again</button>
        </div>
        <noscript><p>The map needs JavaScript. The Aviation Weather Center has a <a href="https://aviationweather.gov/gfa/?tab=turb">turbulence chart</a> for the United States.</p></noscript>
        <section class="panel" id="panel" aria-labelledby="panel-title" hidden>
          <div class="panel-head">
            <h2 id="panel-title"></h2>
            <button class="second" id="close" type="button">Close</button>
          </div>
          <div class="panel-reports" id="reports" role="group" tabindex="0" aria-labelledby="panel-title"></div>
        </section>
        <h2 class="list-title" id="list-title">Warnings and pilot reports${region ? ` over ${region.place}` : " on the map"}</h2>
        <ul class="report-list" id="list" aria-labelledby="list-title"></ul>
        <p class="nothing" id="nothing" hidden></p>
        <button class="second more" id="more" type="button" hidden>Show more</button>`;

/// The months whose average wind is `kt`, with the value, as HTML: "January and February, 71&nbsp;kt".
function monthsAt({ wind }, kt) {
  const months = MONTHS.filter((_, i) => wind[i] === kt), last = months.pop();
  return `${months.length ? `${months.join(", ")} and ` : ""}${last}, ${kt}&nbsp;kt`;
}

/// The part of the table of regions that never changes; loadRegions() adds the live columns.
export const regionRows = () => REGIONS.map(region => `<tr data-region="${region.slug}">
              <th scope="row"><a href="${address(region)}">${region.name}</a></th>
              <td>${monthsAt(region, Math.max(...region.wind))}</td>
              <td>${monthsAt(region, Math.min(...region.wind))}</td>
            </tr>`).join("\n            ");

/// Twelve bars of the average wind with the strongest months marked.
export function chartHTML({ place, wind, belt }) {
  const top = Math.max(...wind), scale = 150 / top, latitude = lat => `${Math.abs(lat)}° ${lat < 0 ? "S" : "N"}`;
  const bars = wind.map((kt, i) => {
    const x = 6 + i * 39, height = Math.round(kt * scale), middle = x + 15;
    return `<g${kt === top ? ' class="peak"' : ""}><title>${MONTHS[i]}: ${kt} kt on average, strongest near ${latitude(belt[i][0])} at ${belt[i][1]} kt</title><rect x="${x}" y="${182 - height}" width="30" height="${height}" rx="3"/><text class="kt" x="${middle}" y="${175 - height}">${kt}</text><text x="${middle}" y="202">${MONTHS[i].slice(0, 3)}</text></g>`;
  }).join("\n              ");
  const peaks = wind.map((kt, i) => kt === top ? i : -1).filter(i => i >= 0);
  return `<figure class="months">
            <svg viewBox="0 0 474 210" role="img" aria-label="Average wind near FL340 over ${place} by month, in knots: ${wind.map((kt, i) => `${MONTHS[i]} ${kt}`).join(", ")}.">
              ${bars}
            </svg>
            <p class="peak-line">${peaks.map(i => `<b>${MONTHS[i]}: ${top} kt</b> over the whole area, strongest near ${latitude(belt[i][0])} at ${belt[i][1]} kt.`).join("<br>")}</p>
            <figcaption>Average wind near FL340 by month in knots, 1991 to 2020. This is wind, not a count of bumps: turbulence is often found near <a href="https://www.faa.gov/travelers/fly_safe/turbulence">jet streams</a>. NCEP Reanalysis data provided by the NOAA PSL, Boulder, Colorado, USA, from their website at <a href="https://psl.noaa.gov">https://psl.noaa.gov</a>.</figcaption>
          </figure>`;
}

// MARK: Page

const $ = id => document.getElementById(id);
const PAGE = 12, REFRESH = 5 * MINUTE;
const WORLD = [-58, 74, -179.9, 179.9], DENVER = { place: "Denver and the Rockies", box: [36, 43.5, -110, -101] };
/// The app's colours by value: [value, red, green, blue, alpha].
const STOPS = [[0.2, 230, 200, 60, 0], [0.25, 230, 200, 60, 115], [0.5, 240, 140, 40, 153], [0.75, 220, 50, 50, 179], [1, 170, 40, 160, 191]];
const PALETTE = Uint8ClampedArray.from({ length: 256 * 4 }, (_, i) => {
  const value = (i >> 2) / 255, upper = STOPS.findIndex(([stop]) => stop >= value);
  if (upper === 0) return 0;
  const a = STOPS[upper - 1], b = STOPS[upper], part = (value - a[0]) / (b[0] - a[0]);
  return a[1 + i % 4] + (b[1 + i % 4] - a[1 + i % 4]) * part;
});

const camera = new Camera();
/// `scope` is the area of the list: a region, the Rockies, or `null` for what the map shows. `hour` is the index of the pressed time.
const state = { region: undefined, scope: null, isFirstView: true, run: null, frames: [], hour: 0, level: 0, warnings: [], reports: [], failed: new Set(), loadedAt: null, picked: null, limit: PAGE, route: null };
const shown = { warnings: true, reports: true, storms: true };
let cities = [], markers = [], isLoading = false;

const currentField = () => state.frames[state.hour] && field(state.run, state.frames[state.hour], LEVELS[state.level].hPa);
/// The time the map stands for: now, or the hour of the frame.
const mapTime = () => state.hour ? Date.parse(state.frames[state.hour]) : Date.now();
const warningsShown = () => state.warnings.filter(warning => (warning.hazard === "storm" ? shown.storms : shown.warnings) && isActive(warning, mapTime()));
const reportsShown = () => shown.reports && !state.hour ? state.reports : [];

// MARK: Drawing

const PIXEL = 2;
/// One read of the field for every 2 × 2 pixels, stretched by CSS.
function paint() {
  const canvas = $("field"), width = Math.ceil(camera.width / PIXEL), height = Math.ceil(camera.height / PIXEL);
  if (!width || !height) return;
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const context = canvas.getContext("2d"), image = context.createImageData(width, height), value = currentField()?.reader();
  if (value) {
    // Far out a pixel covers several nodes of the grid: the mean of four reads instead of whichever node it hits.
    const parts = PIXEL * 360 / camera.scale > 0.3 ? [0.25, 0.75] : [0.5];
    const lons = Array.from({ length: width }, (_, i) => parts.map(part => unproject(camera.place({ x: (i + part) * PIXEL, y: 0 })).lon));
    for (let j = 0; j < height; j++) {
      const lats = parts.map(part => unproject(camera.place({ x: 0, y: (j + part) * PIXEL })).lat);
      for (let i = 0; i < width; i++) {
        let strength = 0;
        for (const lat of lats) for (const lon of lons[i]) strength += value(lat, lon) ?? 0;
        strength /= parts.length ** 2;
        if (strength < 0.2) continue;
        const from = Math.min(255, Math.round(strength * 255)) * 4, to = (j * width + i) * 4;
        image.data[to] = PALETTE[from]; image.data[to + 1] = PALETTE[from + 1]; image.data[to + 2] = PALETTE[from + 2]; image.data[to + 3] = PALETTE[from + 3];
      }
    }
  }
  context.putImageData(image, 0, 0);
}

const pathOf = points => points.map(([lon, lat]) => { const { x, y } = project(lat, lon); return `${x.toFixed(6)} ${y.toFixed(6)}`; }).join("L");

/// Warnings and the route, in the units of the world: they move with the map without being built again.
function drawShapes() {
  const shapes = warningsShown().sort((a, b) => TONES[b.hazard] - TONES[a.hazard]).map(warning => svg("path", {
    class: `area ${warning.kind === "G-AIRMET" ? "gairmet" : warning.hazard}${state.picked?.warnings.includes(warning) ? " picked" : ""}`,
    d: warning.rings.map(ring => `M${pathOf(ring)}Z`).join(""),
  }));
  if (state.route) {
    const colours = [];
    const { from, to, legs, values, minutes } = state.route;
    const steps = legs.map(leg => [leg.minute, (leg.minute + leg.end) / 2, leg.end].map(minute => along(from, to, minute / minutes)));
    let last = from.lon;
    steps.forEach((points, i) => {
      const line = points.map(({ lat, lon }) => [last = lon + 360 * Math.round((last - lon) / 360), lat]);
      const step = legs[i].isCruise ? CATEGORIES[category(values[state.level][i]) ?? 0] : "none";
      shapes.push(svg("path", { class: "leg under", d: `M${pathOf(line)}` }), svg("path", { class: "leg", d: `M${pathOf(line)}` }));
      if (step !== "none") colours.push(svg("path", { class: `leg ${step}`, d: `M${pathOf(line)}` }));
    });
    // The dark edge and the white line first, or the round end of a leg would cover the colour of the one before it.
    const isUnder = shape => shape.classList.contains("under"), line = shapes.splice(-2 * legs.length, 2 * legs.length);
    shapes.push(...line.filter(isUnder), ...line.filter(shape => !isUnder(shape)), ...colours);
  }
  $("shapes").replaceChildren(...shapes);
}

function draw() {
  const { width, height, scale } = camera;
  camera.hang($("land"), $("west"), $("east"));
  camera.hang($("over"), $("over-west"), $("over-east"));
  paint();
  const isOnMap = ({ x, y }, margin) => x > -margin && y > -margin && x < width + margin && y < height + margin;
  markers = thinned(reportsShown().filter(report => isOnMap(camera.screen(report.at), 14)), ({ at }) => ({ x: at.x * scale, y: at.y * scale }), "turbulence")
    .map(marker => ({ ...marker, at: camera.screen(marker.lead.at) }));
  $("marks").replaceChildren(...markers.map(({ lead, at, reports }) => {
    const mark = glyph(lead, "turbulence");
    mark.setAttribute("transform", `translate(${at.x} ${at.y})`);
    if (state.picked?.reports.some(report => reports.includes(report))) mark.append(svg("circle", { class: "ring", r: 19 }));
    return mark;
  }));

  const named = [...state.route ? [state.route.from, state.route.to] : [], ...state.scope === DENVER ? MAJORS.filter(({ code }) => code === "DEN") : []];
  const ends = named.map(airport => ({ code: airport.code ?? shortCode(airport), ...camera.screen(project(airport.lat, airport.lon)) }));
  // An airport gives way to the ends of the route, the markers and the airports before it.
  const placed = [], isFree = ({ x, y }) => [...ends, ...placed].every(city => Math.abs(city.x - x) > 48 || Math.abs(city.y - y) > 24)
    && markers.every(({ at }) => Math.abs(at.x - x) > 26 || Math.abs(at.y - y + 5) > 20);
  for (const { code, at } of cities) {
    const point = camera.screen(at);
    if (isOnMap(point, 0) && isFree(point)) placed.push({ ...point, code });
  }
  $("cities").replaceChildren(...placed.map(({ x, y, code }) => svg("g", { transform: `translate(${x} ${y})` }, svg("circle", { r: 2 }), svg("text", { y: -6 }, code))));
  const spot = state.picked?.spot && camera.screen(project(state.picked.spot.lat, state.picked.spot.lon));
  $("home").replaceChildren(
    ...ends.flatMap(({ x, y, code }) => [svg("rect", { x: x - 5, y: y - 5, width: 10, height: 10 }), svg("text", { x, y: y - 11 }, code)]),
    ...spot ? [svg("path", { class: "spot", d: `M${spot.x - 9} ${spot.y}h18M${spot.x} ${spot.y - 9}v18` })] : [],
  );
}

/// The map follows at once, the tiles and the list when the movement stops.
function setView(next) {
  camera.moveTo(next);
  cancelAnimationFrame(setView.frame);
  setView.frame = requestAnimationFrame(draw);
  clearTimeout(setView.timer);
  setView.timer = setTimeout(() => { loadField(); if (!state.scope) renderList(); }, 150);
}

const corners = ([south, north, west, east]) => [project(south, west), project(north, east)];
const showBox = box => setView(camera.fitted(...corners(box)));
function showStart() {
  state.isFirstView = true;
  showBox(state.region ? state.region.view ?? state.region.box : WORLD);
}
function zoom(factor, point) { state.isFirstView = false; setView(camera.zoomed(factor, point)); }
function pan(x, y) { state.isFirstView = false; setView(camera.panned(x, y)); }

// MARK: Words on the page

const placeText = ({ lat, lon }) => `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? "S" : "N"} ${Math.abs(lon).toFixed(1)}° ${lon < 0 ? "W" : "E"}`;
const warningDetail = warning => [
  warning.kind, warning.area, capital(layerText(warning)),
  warning.at ? `for ${utc(warning.at)}` : `until ${utc(warning.to)}, ${local(warning.to)} your time`,
].filter(Boolean).join(" · ");
const article = (title, ...lines) => html("article", "", html("h3", "", title), ...lines.filter(Boolean));
const paragraph = (text, className = "") => text && html("p", className, text);

function reportArticle(report, now) {
  const { title, detail, facts } = sentence(report, now, "turbulence");
  return article(title, paragraph(detail), paragraph(facts.length && facts.join(". ") + "."), paragraph(report.text, "raw-report"));
}

function renderPanel() {
  const { picked } = state;
  $("panel").hidden = !picked;
  if (!picked) return;
  const now = Date.now(), parts = [];
  if (picked.spot) {
    const value = currentField()?.value(picked.spot.lat, picked.spot.lon), step = category(value ?? null);
    parts.push(article(step === null ? "No forecast here" : step ? `Clear-air turbulence potential: ${CATEGORIES[step]}` : "The model shows no clear-air turbulence here",
      paragraph([LEVELS[state.level].name, state.frames[state.hour] && both(Date.parse(state.frames[state.hour])), placeText(picked.spot)].filter(Boolean).join(" · "))));
  }
  parts.push(...picked.warnings.map(warning => article(warning.title, paragraph(warningDetail(warning)), paragraph(warning.raw, "raw-report"))), ...picked.reports.map(report => reportArticle(report, now)));
  $("panel-title").textContent = picked.spot ? "At this point" : picked.warnings.length ? "Warning" : "Pilot report";
  $("reports").replaceChildren(...parts);
}

function open(picked) {
  state.picked = picked;
  drawShapes();
  draw();
  renderPanel();
  renderList();
  if (picked) { $("reports").scrollTop = 0; $("panel").scrollIntoView({ block: "nearest" }); }
}

/// A tap reads the forecast at the place, the warnings over it and the pilot reports under the finger.
function tap(point) {
  const spot = unproject(camera.place(point)), near = markers.filter(({ at }) => Math.hypot(at.x - point.x, at.y - point.y) <= 22);
  open({ spot, warnings: warningsShown().filter(warning => contains(warning, spot.lat, spot.lon)), reports: near.flatMap(({ reports }) => reports) });
}

function isInScope(rings) {
  const points = rings.flat().map(([lon, lat]) => camera.screen(project(lat, lon)));
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  return Math.max(...xs) >= 0 && Math.min(...xs) <= camera.width && Math.max(...ys) >= 0 && Math.min(...ys) <= camera.height;
}

function renderList() {
  const now = Date.now(), { scope } = state, force = report => face(report, "turbulence").strength;
  const warnings = warningsShown().filter(warning => scope ? touches(warning, scope.box) : isInScope(warning.rings))
    .sort((a, b) => (a.kind === "G-AIRMET") - (b.kind === "G-AIRMET") || TONES[a.hazard] - TONES[b.hazard] || a.to - b.to);
  const reports = reportsShown().filter(({ lat, lon }) => scope ? inBox(scope.box, lat, lon) : isInScope([[[lon, lat]]])).sort((a, b) => force(b) - force(a) || b.time - a.time);
  const symbol = (...children) => svg("svg", { viewBox: "-15 -15 30 30", "aria-hidden": "true" }, ...children);
  const row = (id, picture, title, detail, picked, isPicked) => {
    const button = html("button", "", picture, html("span", "", html("strong", "", title), html("small", "", detail)));
    button.type = "button";
    button.dataset.id = id;
    button.setAttribute("aria-pressed", isPicked);
    button.onclick = () => open(picked);
    return html("li", "", button);
  };
  const rows = [
    ...warnings.map(warning => () => row(warning.id, symbol(svg("rect", { class: `area ${warning.kind === "G-AIRMET" ? "gairmet" : warning.hazard}`, x: -11, y: -8, width: 22, height: 16 })),
      warning.title, warningDetail(warning), { warnings: [warning], reports: [] }, state.picked?.warnings.includes(warning) ?? false)),
    ...reports.map(report => () => { const { title, detail } = sentence(report, now, "turbulence"); return row(report.id, symbol(glyph(report, "turbulence")), title, detail, { warnings: [], reports: [report] }, state.picked?.reports.includes(report) ?? false); }),
  ];
  const focused = $("list").contains(document.activeElement) ? document.activeElement.dataset.id : null;
  $("list").replaceChildren(...rows.slice(0, state.limit).map(build => build()));
  if (focused) [...$("list").querySelectorAll("button")].find(button => button.dataset.id === focused)?.focus({ preventScroll: true });
  $("more").hidden = rows.length <= state.limit;

  const where = scope ? `over ${scope.place}` : "on this part of the map", rough = warnings.filter(({ kind, hazard }) => kind === "SIGMET" && hazard !== "storm");
  const lost = ["US SIGMETs", "international SIGMETs"].some(name => state.failed.has(name));
  const notes = !state.loadedAt ? [] : [
    shown.warnings && !lost && !rough.length && `No turbulence SIGMET ${where} ${state.hour ? "reaches this hour. SIGMETs cover only the next few hours." : "now."}`,
    shown.reports && !state.hour && !state.failed.has("pilot reports") && !reports.length && `No turbulence reports from pilots ${where} in the last 3 hours. That does not mean the air is smooth.`,
    shown.reports && state.hour > 0 && "Pilot reports show only on Now.",
  ].filter(Boolean);
  $("nothing").textContent = notes.join(" ");
  $("nothing").hidden = !notes.length;
  renderLive();
}

/// The line under the heading of a region.
function renderLive() {
  const line = $("live");
  if (!line || !state.region || !state.loadedAt) return;
  const now = Date.now(), { box, name, slug } = state.region, frame = state.frames[0];
  const part = frame && share(grid(box, 1), field(state.run, frame, LEVELS[0].hPa).value);
  const over = state.warnings.filter(warning => isActive(warning, now) && warning.hazard !== "storm" && touches(warning, box));
  const sigmets = over.filter(({ kind }) => kind === "SIGMET").length, others = over.length - sigmets;
  const lost = state.failed.has("international SIGMETs") || slug === "united-states" && state.failed.has("US SIGMETs");
  const facts = [
    part === 0 ? "no medium or high potential at FL300" : part && `medium or high potential over ${percent(part)} of the area at FL300`,
    !lost && count(sigmets, "turbulence SIGMET"), others > 0 && count(others, "G-AIRMET area"),
  ].filter(Boolean);
  line.textContent = facts.length ? `Now: ${facts.join(", ")}.` : `The live state of ${name} did not load.`;
}

function renderControls() {
  const start = state.frames[0] && Date.parse(state.frames[0]);
  for (const button of $("times").children) {
    const i = Number(button.value), at = start + i * STEP * HOUR;
    button.setAttribute("aria-pressed", i === state.hour);
    button.disabled = state.frames.length > 0 && !state.frames[i];
    button.querySelector("small").textContent = start ? local(at, { weekday: "short", hour: "numeric" }).replace(/,? (\d+) ([AP]M)/, " $1$2") : "\u00a0";
    if (start) button.title = both(at);
  }
  for (const button of $("jump").children) { button.setAttribute("aria-pressed", Number(button.value) === state.hour); button.disabled = state.frames.length > 0 && !state.frames[button.value]; }
  for (const button of $("level").children) button.setAttribute("aria-pressed", Number(button.value) === state.level);
}

function renderStatus() {
  const { frames, hour, run, failed, loadedAt } = state, hasMap = frames.length > 0 && !failed.has("the forecast"), age = run && Math.round((Date.now() - Date.parse(run)) / HOUR);
  $("first").hidden = hasMap || Boolean(loadedAt) && !failed.has("the forecast");
  const others = [...failed].filter(name => name !== "the forecast");
  // The three warning feeds and the pilot reports: the text promises only what is really there.
  $("first-text").textContent = !failed.has("the forecast") || isLoading ? "Loading the forecast…"
    : !others.length ? "The forecast did not load. Warnings and pilot reports are still here."
      : others.length > SOURCES.length ? "The forecast, the warnings and the pilot reports did not load." : "The forecast did not load.";
  $("first-retry").hidden = !failed.has("the forecast") || isLoading;
  $("status").textContent = [
    hasMap && `Forecast for ${both(Date.parse(frames[hour]))}, ${LEVELS[state.level].name}`,
    run && `GFS run ${run.slice(0, 10)} ${run.slice(11, 13)}Z${age > 24 ? `, ${age} h old: use another source` : ""}`,
    loadedAt && `updated ${utc(loadedAt)}`, others.length && `did not load: ${others.join(", ")}`,
  ].filter(Boolean).join(" · ");
  $("retry").hidden = !others.length || isLoading;
}

// MARK: Loading

/// The tiles of what the map shows. The last hour asked for wins.
async function loadField() {
  const now = currentField();
  if (!now) return;
  const places = Array.from({ length: 13 * 9 }, (_, i) => unproject(camera.place({ x: camera.width * (i % 13) / 12, y: camera.height * Math.floor(i / 13) / 8 })));
  const asked = loadField.asked = {};
  $("field").classList.add("loading");
  try {
    await now.load(places);
    state.failed.delete("the forecast");
  } catch { if (asked === loadField.asked) state.failed.add("the forecast"); }
  if (asked !== loadField.asked) return;
  $("field").classList.remove("loading");
  paint();
  renderStatus();
  renderPanel();
}

/// A source that falls takes nothing else with it: its last data stay and its name goes into the status line.
async function source(name, load) {
  try { await load(); state.failed.delete(name); }
  catch { state.failed.add(name); }
  // Each one shows as soon as it is here: a slow feed does not hold the others.
  drawShapes();
  draw();
  renderList();
  if (!state.loadedAt) renderAnswer();
}

async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

async function loadFrames() {
  const { run, frames } = await manifest(), now = Date.now();
  const first = frames.reduce((best, frame) => Math.abs(Date.parse(frame) - now) < Math.abs(Date.parse(best) - now) ? frame : best);
  state.run = run;
  /// Every frame the run has, for the route; the map offers the first 48 hours.
  state.all = frames;
  state.frames = frames.slice(frames.indexOf(first)).slice(0, LABELS.length);
  state.hour = Math.min(state.hour, state.frames.length - 1);
}

async function load() {
  if (isLoading) return;
  isLoading = true;
  renderStatus();
  state.failed.delete("the forecast");
  await Promise.all([
    source("the forecast", async () => {
      await loadFrames();
      renderControls();
      await loadField();
      if (state.failed.has("the forecast")) throw new Error("no tiles");
      if (state.region) await field(state.run, state.frames[0], LEVELS[0].hPa).load(grid(state.region.box, 5));
    }),
    ...SOURCES.map(item => source(item.name, async () => {
      const found = parseWarnings(await json(queryURL(item)), item.parse).map(warning => ({ ...warning, source: item.name }));
      state.warnings = [...state.warnings.filter(warning => warning.source !== item.name), ...found];
    })),
    source("pilot reports", async () => {
      const response = await fetch(feedURL(Date.now()), { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`${response.status} pireps`);
      state.reports = parseFeed(await response.text()).map(decode).filter(report => report.turbulence).map(report => ({ ...report, at: project(report.lat, report.lon) }));
    }),
  ]);
  state.loadedAt = Date.now();
  isLoading = false;
  refresh();
  if (state.route) checkRoute();
  loadRegions();
}

function refresh() {
  renderControls();
  renderStatus();
  drawShapes();
  draw();
  renderList();
  renderPanel();
}

function choose(change) {
  Object.assign(state, change, { limit: PAGE });
  if (state.picked) state.picked = state.picked.spot ? { ...state.picked, warnings: warningsShown().filter(warning => contains(warning, state.picked.spot.lat, state.picked.spot.lon)), reports: state.hour ? [] : state.picked.reports } : null;
  refresh();
  loadField();
  if (state.route) renderAnswer();
}

/// Puts a live column at `index` of the table of regions. Without values the column goes away, so no cell is ever blank.
function setColumn(table, index, name, title, values) {
  table.querySelectorAll(`.${name}`).forEach(cell => cell.remove());
  if (!values) return;
  const head = document.createElement("th");
  head.scope = "col";
  head.className = name;
  head.textContent = title;
  const { cells } = table.tHead.rows[0];
  cells[Math.min(index, cells.length - 2)].before(head);
  REGIONS.forEach(({ slug }, i) => {
    const cell = document.createElement("td");
    cell.className = name;
    cell.textContent = values[i];
    const row = table.querySelector(`[data-region="${slug}"]`);
    row.cells[Math.min(index, row.cells.length - 2)].before(cell);
  });
}

/// The live columns of the table of regions on the world page: its tiles load when it comes near the screen.
async function loadRegions() {
  const table = $("regions");
  if (!table || !loadRegions.isNear || !state.loadedAt) return;
  const now = Date.now(), frame = state.frames[0] && field(state.run, state.frames[0], LEVELS[0].hPa);
  const lost = ["US SIGMETs", "international SIGMETs"].some(name => state.failed.has(name));
  const parts = await Promise.all(REGIONS.map(async ({ box }) => {
    try {
      const places = grid(box, 1);
      await frame.load(places);
      return percent(share(places, frame.value));
    } catch { return null; }
  }));
  setColumn(table, 1, "now", "Area with medium or high now, FL300", parts.some(Boolean) && parts.map(part => part ?? "did not load"));
  setColumn(table, 2, "sigmets", "Turbulence SIGMETs now", !lost && REGIONS.map(({ box }) => state.warnings.filter(warning => warning.kind === "SIGMET" && warning.hazard !== "storm" && isActive(warning, now) && touches(warning, box)).length));
}

// MARK: Route on the page

let airports;
const loadAirports = () => airports ??= json("/data/airports.json").then(rows => rows.map(airportOf)).catch(error => { airports = undefined; throw error; });
/// The airports picked in the two boxes: { from, to }.
const ends = {};

function wireBox(id) {
  const input = $(id), matches = input.parentElement.querySelector(".matches"), say = text => matches.replaceChildren(html("p", "", text));
  const pick = airport => { ends[id] = airport; input.value = airportLabel(airport); matches.replaceChildren(); };
  input.onfocus = () => { input.select(); loadAirports().catch(() => {}); };
  input.oninput = async () => {
    const text = input.value;
    delete ends[id];
    const list = await loadAirports().catch(() => null);
    if (text !== input.value) return;
    const found = searchAirports(list ?? [], text);
    if (text.trim() && !found.length) return say(list ? "No airport found. Try its code, name or city." : "The airport list did not load. Try again.");
    matches.replaceChildren(...found.map(airport => {
      const button = html("button", "", shortCode(airport), html("span", "", [airport.name, airport.city].filter(Boolean).join(", ")));
      button.type = "button";
      button.onclick = () => { pick(airport); (id === "from" ? $("to") : $("departure")).focus(); };
      return button;
    }));
  };
  input.parentElement.onkeydown = event => {
    const buttons = [...matches.querySelectorAll("button")], step = { ArrowDown: 1, ArrowUp: -1 }[event.key], stops = [input, ...buttons];
    if (event.key === "Escape") { matches.replaceChildren(); input.focus(); }
    if (event.key === "Enter" && event.target === input && buttons.length) { event.preventDefault(); buttons[0].click(); }
    if (!step || stops.length === 1) return;
    event.preventDefault();
    stops.at((stops.indexOf(event.target) + step) % stops.length).focus();
  };
  input.parentElement.addEventListener("focusout", event => { if (!input.parentElement.contains(event.relatedTarget)) setTimeout(() => matches.replaceChildren(), 150); });
  return pick;
}

const inputTime = at => new Date(at - new Date(at).getTimezoneOffset() * MINUTE).toISOString().slice(0, 16);

function complain(text, id) {
  $("problem").textContent = text;
  // The answer to an earlier route must not stand under a new question.
  if (text && state.route) { state.route = null; drawShapes(); draw(); }
  if (text) $("answer").hidden = true;
  for (const input of ["from", "to", "departure"]) $(input).toggleAttribute("aria-invalid", input === id);
}

/// Reads the form: the picked airports, or the first match of what is typed.
async function submit() {
  complain("");
  const list = await loadAirports().catch(() => null);
  if (!list) return complain("The airport list did not load. Check the connection and try again.");
  for (const id of ["from", "to"]) {
    const text = $(id).value, found = ends[id] ?? searchAirports(list, text)[0];
    if (!found) return complain(text.trim() ? `No airport found for “${text.trim()}”. Try a code such as JFK, or a city.` : `Type the ${id === "from" ? "departure" : "arrival"} airport.`, id);
    submit.pick[id](found);
  }
  if (distance(ends.from, ends.to) < 5) return complain("Departure and arrival are the same airport.", "to");
  const departure = new Date($("departure").value).getTime(), problem = departureProblem(departure, Date.now());
  if (problem) return complain(problem, "departure");
  state.route = { from: ends.from, to: ends.to, departure, legs: [], values: LEVELS.map(() => []), minutes: 1, isNew: true };
  history.replaceState(null, "", `?${new URLSearchParams({ from: ends.from.codes[0], to: ends.to.codes[0], dep: new Date(departure).toISOString().slice(0, 16) + "Z" })}`);
  await checkRoute();
}

/// Brings in the tiles of the route, each point at the hour the flight is there, and draws the answer.
async function checkRoute() {
  const { route } = state, { from, to, departure, isNew } = route;
  if (isNew) { $("answer").hidden = false; $("answer").replaceChildren(html("p", "", "Reading the forecast along the route…")); }
  if (!state.run) await loadFrames().catch(() => {});
  const plan = flight(from, to, departure, state.all ?? []);
  const values = await Promise.all(LEVELS.map(({ hPa }) => Promise.all(plan.legs.map(async leg => {
    if (!leg.frame) return null;
    const air = field(state.run, leg.frame, hPa);
    try { await air.load([leg]); return air.value(leg.lat, leg.lon) ?? null; } catch { return null; }
  }))));
  if (route !== state.route) return;
  Object.assign(route, plan, { values, isNew: false });
  if (isNew) {
    // The map goes to the hour of takeoff and to the whole line.
    const near = state.frames.indexOf(frameAt(state.frames, departure));
    state.hour = Math.max(0, near);
    state.picked = null;
    state.isFirstView = false;
    fitRoute(route);
    loadField();
  }
  refresh();
  renderAnswer();
  if (isNew) $("answer").scrollIntoView({ block: "nearest" });
}

function fitRoute({ from, to }) {
  let last = from.lon;
  const points = Array.from({ length: 41 }, (_, i) => along(from, to, i / 40)).map(({ lat, lon }) => project(lat, last = lon + 360 * Math.round((last - lon) / 360)));
  const xs = points.map(({ x }) => x), ys = points.map(({ y }) => y), left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const scale = Math.min(camera.width * 0.8 / Math.max(right - left, 1e-3), camera.height * 0.7 / Math.max(bottom - top, 1e-3), 12000);
  setView({ x: (left + right) / 2, y: (top + bottom) / 2, scale });
}

/// Three rows of the flight by the minute, one for each level.
function strip({ legs, values, minutes }) {
  const part = minute => `${minute / minutes * 100}%`;
  const rows = LEVELS.map(({ name }, level) => html("div", `strip-row${level === state.level ? " current" : ""}`, html("b", "", name),
    svg("svg", { viewBox: `0 0 ${minutes} 10`, preserveAspectRatio: "none", "aria-hidden": "true" }, ...legs.map((leg, i) => {
      const step = category(values[level][i]);
      return svg("rect", { class: !leg.isCruise ? "climb" : step === null ? "unknown" : CATEGORIES[step], x: leg.minute, y: 0, width: leg.end - leg.minute, height: 10 });
    }))));
  const step = [30, 60, 120, 180, 240].find(step => minutes / step <= 6) ?? 300, ticks = html("div", "ticks-row");
  for (let minute = 0; minute <= minutes - step / 6; minute += step) {
    const tick = html("span", "", minute ? duration(minute) : "Takeoff");
    tick.style.left = part(minute);
    ticks.append(tick);
  }
  const key = html("p", "key");
  for (const [name, text] of [["none", "None"], ["low", "Low"], ["medium", "Medium"], ["high", "High"], ["climb", "Climb and descent, not in the model"], ["unknown", "No data"]]) {
    if (name === "unknown" && !values.some(row => row.some((value, i) => value === null && legs[i].isCruise))) continue;
    key.append(html("span", "", html("i", name), text));
  }
  return html("div", "strip", ...rows, ticks, key);
}

function renderAnswer() {
  const { route } = state;
  if (!route?.legs.length) return;
  const { from, to, departure, legs, values, nm, minutes } = route, now = Date.now(), level = LEVELS[state.level].name;
  const all = stretches(legs, values[state.level]), rough = all.filter(({ step }) => step >= 2), parts = rough.length ? rough : all;
  const under = crossings(state.warnings.filter(({ to }) => to > now), from, to, route, departure);
  // A report counts for the part of the line flown within 3 hours of now, not for a landing 10 hours later.
  const soon = legs.filter(({ at }) => Math.abs(at - now) <= 3 * HOUR);
  const nearby = soon.length ? state.reports.map(report => ({ report, off: Math.min(...soon.map(leg => distance(leg, report))) })).filter(({ off }) => off <= NEAR_NM)
    .sort((a, b) => face(b.report, "turbulence").strength - face(a.report, "turbulence").strength || b.report.time - a.report.time) : null;
  const lost = SOURCES.some(({ name }) => state.failed.has(name));
  const heading = text => html("h3", "", text), list = items => html("ul", "", ...items.map(children => html("li", "", ...[children].flat())));

  const copy = html("button", "second", "Copy link"), link = html("input", "link");
  copy.type = "button";
  link.readOnly = true;
  link.hidden = true;
  link.setAttribute("aria-label", "Link to this route");
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); copy.textContent = "Copied"; setTimeout(() => { copy.textContent = "Copy link"; }, 2000); }
    catch { link.value = location.href; link.hidden = false; link.select(); }
  };

  $("answer").hidden = false;
  $("answer").replaceChildren(...[
    html("p", "trip", `${shortCode(from)} to ${shortCode(to)}, takeoff ${both(departure)}`),
    html("h2", "", verdict(legs, values[state.level], level)),
    ...sigmetSentences(under, departure, minutes).map(text => html("p", "sigmet", text)),
    html("p", "sum", `${Math.round(nm).toLocaleString("en-US")} nm, about ${duration(minutes)} at ${CRUISE_KT} kt without wind.`),
    strip(route),
    parts.length && heading(`Where the model shows ${rough.length ? "medium or high" : "low"} potential, ${level}`),
    parts.length && list(parts.slice(0, 8).map(({ step, start, end, legs }) => [html("b", "", capital(CATEGORIES[step])),
      ` from ${duration(start)} to ${duration(end)} after takeoff, about ${utc(departure + start * MINUTE)}, near ${placeText(legs[Math.floor(legs.length / 2)])}`])),
    heading("Warnings on the line"),
    under.length ? list(under.map(({ warning, start, end, isValid }) => [html("b", "", warning.title), ` ${warning.kind}${warning.area ? `, ${warning.area}` : ""}, ${layerText(warning)}, ${duration(start)} to ${duration(Math.max(end, start + 10))} after takeoff. `,
      isValid ? `Valid ${warning.at ? "around" : "until"} ${utc(warning.at ?? warning.to)}.` : `It ends at ${utc(warning.to)}, before you get there.`]))
      : state.loadedAt && !lost && html("p", "", "No turbulence or storm SIGMET or G-AIRMET on this line now."),
    lost && html("p", "", "Some warnings did not load, so this list may be incomplete."),
    !state.loadedAt && html("p", "", under.length ? "More warnings are still loading…" : "Loading the warnings…"),
    html("p", "", "SIGMETs cover only a few hours. Check again before you leave."),
    heading(`Pilot reports within ${NEAR_NM} nm of the line, first 3 hours`),
    !nearby ? html("p", "", "They count only close to takeoff: open this route again in the last 3 hours before departure.")
      : state.failed.has("pilot reports") ? html("p", "", "Pilot reports did not load.")
        : nearby.length ? list(nearby.slice(0, 8).map(({ report }) => { const { title, detail } = sentence(report, now, "turbulence"); return [html("b", "", title), ` ${detail}`]; }))
          : html("p", "", state.loadedAt || state.reports.length ? "None about turbulence in the last 3 hours." : "Loading the pilot reports…"),
    html("div", "send", copy, link),
  ].filter(Boolean));
}

/// ?from=KJFK&to=EGLL&dep=2026-12-26T14:00Z
async function routeOfAddress() {
  const query = new URLSearchParams(location.search), departure = Date.parse(query.get("dep"));
  if (!query.get("from") || !query.get("to")) return;
  $("from").value = query.get("from").slice(0, 40);
  $("to").value = query.get("to").slice(0, 40);
  if (Number.isFinite(departure)) $("departure").value = inputTime(departure);
  await submit();
}

// MARK: Start

async function start() {
  const map = $("map");
  state.region = REGIONS.find(({ slug }) => slug === $("forecast").dataset.region);
  state.scope = state.region ?? null;
  const box = map.getBoundingClientRect();
  camera.width = box.width;
  camera.height = box.height;
  showStart();
  new ResizeObserver(([{ contentRect: { width, height } }]) => {
    camera.width = width;
    camera.height = height;
    if (state.isFirstView) showStart(); else setView(camera);
  }).observe(map);
  wireMap(map, { pan, zoom, tap });
  $("zoom-in").onclick = () => zoom(2);
  $("zoom-out").onclick = () => zoom(0.5);
  $("times").onclick = $("jump").onclick = event => { const button = event.target.closest("button"); if (button && state.frames.length) choose({ hour: Number(button.value) }); };
  $("level").onclick = event => { if (event.target.value) choose({ level: Number(event.target.value) }); };
  $("shown").onchange = event => { shown[event.target.value] = event.target.checked; choose({}); };
  $("more").onclick = () => { state.limit += 2 * PAGE; renderList(); };
  $("close").onclick = () => open(null);
  $("retry").onclick = $("first-retry").onclick = load;
  if ($("denver")) $("denver").onclick = () => {
    const isThere = state.scope === DENVER;
    state.scope = isThere ? state.region : DENVER;
    $("denver").textContent = isThere ? DENVER.place : "Back to the whole country";
    $("list-title").textContent = `Warnings and pilot reports over ${state.scope.place}`;
    shown.warnings = true;
    $("shown").querySelector("[value=warnings]").checked = true;
    if (isThere) showStart(); else { state.isFirstView = false; showBox(DENVER.box); }
    choose({ hour: 0, picked: null });
  };

  submit.pick = { from: wireBox("from"), to: wireBox("to") };
  $("departure").value = inputTime(Math.ceil(Date.now() / HOUR) * HOUR);
  $("route").onsubmit = event => { event.preventDefault(); submit(); };
  if ($("regions")) new IntersectionObserver(([{ isIntersecting }], observer) => {
    if (!isIntersecting) return;
    observer.disconnect();
    loadRegions.isNear = true;
    loadRegions();
  }, { rootMargin: "400px" }).observe($("regions"));

  const tick = () => { if (!document.hidden && (!state.loadedAt || Date.now() - state.loadedAt >= REFRESH)) load(); };
  document.addEventListener("visibilitychange", tick);
  setInterval(tick, MINUTE);
  load();
  routeOfAddress();
  outlines().then(({ paths }) => {
    $("world").replaceChildren(...paths.map(d => svg("path", { class: "land", d })));
    cities = MAJORS.map(({ code, lat, lon }) => ({ code, at: project(lat, lon) }));
    draw();
  }).catch(() => { /* the field, the warnings and the list work without the outlines */ });
}

if (typeof document !== "undefined" && document.getElementById("forecast")) start();
