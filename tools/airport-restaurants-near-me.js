// Airport restaurants, the $100 hamburger map: the rows, the airport diagram, the KML and GPX files, and the code of the hub and of the state pages.
// Pure functions first, so node can import them and write the static pages; the page code runs only with a document.
// airport-restaurants-near-me-data.json is a derived database under the ODbL: restaurants, ramps and airport boundaries from OpenStreetMap; runways, CTAF and fuel from FAA NASR.
// The state list, the tables and their styles are shared with the AWOS and ASOS phone numbers.

import { plural, STATES, stateOf } from "./awos-asos-phone-numbers.js";
import { components, crosswindShown, fromEitherSide, headwindShown, metarWind, ranked } from "./runway-wind.js";

export const HUB = "/tools/airport-restaurants-near-me.html";
export const DATA = "/tools/airport-restaurants-near-me-data.json";
export const EFFECTIVE = "24 December 2026";
const LICENSE = "https://opendatacommons.org/licenses/odbl/1-0/", COPYRIGHT = "https://www.openstreetmap.org/copyright";
const CREDIT = `Restaurants © OpenStreetMap contributors, available under the Open Database License (${LICENSE}). Runways, CTAF and fuel: FAA NASR, ${EFFECTIVE}.`;
/// A state with fewer airports has no page of its own and opens on the hub.
const MIN_PAGE = 12;
/// Rows the table shows before "Show all"; .fr-late in the styles hides the rest until the page code runs.
export const FIRST = 25;

// MARK: Data

const FEET = 3.28084, METERS = 111195, RAD = Math.PI / 180;
const SURFACES = { A: "asphalt", C: "concrete", T: "turf", G: "gravel", D: "dirt", W: "water", O: "other" };

/// The outline of the ramp: the first corner, then the steps to the next ones.
const outline = steps => steps.reduce((points, step, i) => [...points, step + (points[i - 2] ?? 0)], []);
/// A row of the data file. Places on the airport are metres east and north of its reference point; 0 stands for nothing.
/// `faa` is 1 when the code is K and the FAA one. A venue ends at its last value, and only the first one has `from`, its closest point of the ramp. `feet` is a straight line from the closest ramp, or from the airport boundary when OpenStreetMap has no ramp (`hasRamp` false).
const read = ([code, faa, name, city, lat, lon, elevation, ctaf, fuel, fee, runways, metar, venues, ramp, hasRamp, also], state) => ({
  code, codes: faa ? [code, faa === 1 ? code.slice(1) : faa] : [code], name, city: `${city}, ${state}`, state, lat, lon, elevation, ctaf: ctaf || "", fuel: fuel || "", hasFee: Boolean(fee), ramp: outline(ramp || []), hasRamp: Boolean(hasRamp), also: also || "",
  runways: runways.map(([ident, length, width, surface, ...ends]) => ({ ident, length, width, surface: SURFACES[surface], isHard: "AC".includes(surface), ends })),
  metar: metar ? { station: metar[0], miles: metar[1] } : null,
  venues: venues.map(([name, x, y, feet, isOnField, cuisine, hours, site, phone, breakfast, from]) => ({
    name, x, y, feet, isOnField: Boolean(isOnField), cuisine: cuisine || "", hours: hours ? hours.replaceAll("-", "–") : "", site: site ? site.replace(/^(?!http:)/, "https://") : "", phone: phone ? String(phone).replace(/^(...)(...)/, "$1-$2-") : "", breakfast: Boolean(breakfast), from: from || null,
    lat: lat + y / METERS, lon: lon + x / METERS / Math.cos(lat * RAD),
  })),
});
/// Every airport, the shortest way from the ramp first.
export const readAirports = ({ airports }) => Object.entries(airports).flatMap(([state, rows]) => rows.map(row => read(row, state))).sort(byRamp);

export const isOnField = ({ venues }) => venues.some(({ isOnField }) => isOnField);
const servesBreakfast = ({ venues }) => venues.some(({ breakfast }) => breakfast);
/// A water runway counts only where there is no other.
const longest = runways => runways.reduce((best, runway) => (best.surface === "water") - (runway.surface === "water") > 0 || runway.length > best.length && (runway.surface !== "water" || best.surface === "water") ? runway : best);
const longestHard = ({ runways }) => Math.max(0, ...runways.filter(({ isHard }) => isHard).map(({ length }) => length));
/// The airports with a known ramp lead: a line from the boundary is not a walk from the airplane.
const byRamp = (a, b) => b.hasRamp - a.hasRamp || a.venues[0].feet - b.venues[0].feet || a.code.localeCompare(b.code);

export const inState = (list, { codes }) => list.filter(({ state }) => codes.includes(state));
export const hasOwnPage = (list, state) => inState(list, state).length >= MIN_PAGE;
export const stateURL = (list, state) => hasOwnPage(list, state) ? `/tools/airport-restaurants-near-me/${state.slug}.html` : `${HUB}?state=${state.slug}`;

// MARK: Text

const escape = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const number = value => value.toLocaleString("en-US");
const wayText = (item, { feet, isOnField }) => {
  if (!item.hasRamp) return isOnField ? "" : `${number(feet)} ft from the airport boundary`;
  return feet ? `${number(feet)} ft from the ramp` : "At the ramp";
};
const placeText = (item, venue) => [venue.isOnField ? "On the field" : "", wayText(item, venue)].filter(Boolean).join(", ").replace(", At", ", at");
const runwayText = ({ length, surface }) => `${number(length)} ft ${surface}`;
const facts = item => [item.ctaf && `CTAF ${item.ctaf}`, item.fuel].filter(Boolean).join(" · ");

const plain = text => text.normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").toUpperCase();
const words = text => plain(text).split(/[^A-Z0-9]+/).filter(Boolean);
const searchText = item => ` ${words([...item.codes, item.name, item.city, stateOf(item).name, item.also, ...item.venues.flatMap(({ name, cuisine }) => [name, cuisine])].join(" ")).join(" ")}`;

/// Does the airport pass the filters? `text` is what searchText gave, `category` its weather now.
export function passes(item, text, category, { query = "", field, breakfast, length = 0, hard, vfr, state, miles, max }) {
  return words(query).every(word => text.includes(` ${word}`))
    && (!field || isOnField(item)) && (!breakfast || servesBreakfast(item))
    && (hard ? longestHard(item) : longest(item.runways).length) >= Math.max(length, 1)
    && (!vfr || category === "VFR") && (!state || state.codes.includes(item.state)) && (!max || miles === undefined || miles <= max);
}

// MARK: Diagram

/// The runways drawn from the FAA coordinates of their ends, north up, with the closest ramp, the restaurants and the straight line to the first one.
/// `isSmall` is the drawing of a table row, without numbers; the row says the same in words, so a screen reader skips it.
export function diagram(item, isSmall = false) {
  const width = isSmall ? 168 : 460, height = isSmall ? 112 : 340, edge = isSmall ? 12 : 34;
  const strips = item.runways.filter(({ ends }) => ends.length === 4), shown = isSmall ? item.venues.slice(0, 1) : item.venues, [first] = item.venues;
  const points = [...strips.flatMap(({ ends: [a, b, c, d] }) => [[a, b], [c, d]]), ...shown.map(({ x, y }) => [x, y]), ...first.from ? [first.from] : []];
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y), west = Math.min(...xs), east = Math.max(...xs), south = Math.min(...ys), north = Math.max(...ys);
  const scale = Math.min((width - 2 * edge) / Math.max(east - west, 200), (height - 2 * edge) / Math.max(north - south, 200));
  const at = (x, y) => [width / 2 + (x - (west + east) / 2) * scale, height / 2 - (y - (south + north) / 2) * scale], text = value => value.toFixed(1);
  const pair = (x, y) => at(x, y).map(text).join(" ");
  const corners = Array.from({ length: item.ramp.length / 2 }, (_, i) => isSmall ? at(item.ramp[2 * i], item.ramp[2 * i + 1]).map(Math.round).join(" ") : pair(item.ramp[2 * i], item.ramp[2 * i + 1]));
  const ramp = corners.length ? `<path class="fr-ramp" d="M${corners.filter((corner, i) => corner !== corners[i - 1]).join("L")}Z"/>` : "";
  const lines = strips.map(({ ends: [a, b, c, d], isHard }) => `<path class="fr-strip${isHard ? "" : " is-soft"}" d="M${pair(a, b)}L${pair(c, d)}"/>`).join("");
  const label = (ident, x, y, fromX, fromY) => {
    const long = Math.hypot(x - fromX, y - fromY) || 1, [px, py] = at(x, y);
    return `<text x="${text(px + (x - fromX) / long * 17)}" y="${text(py - (y - fromY) / long * 17 + 4)}">${escape(ident)}</text>`;
  };
  const idents = isSmall ? "" : strips.map(({ ident, ends: [a, b, c, d] }) => { const [one, two = ""] = ident.split("/"); return label(one, a, b, c, d) + label(two, c, d, a, b); }).join("");
  const walk = first.from && first.feet ? `<path class="fr-walk" d="M${pair(...first.from)}L${pair(first.x, first.y)}"/>` : "";
  const dots = shown.map(({ x, y }, i) => { const [px, py] = at(x, y); return `<circle class="fr-dot" cx="${text(px)}" cy="${text(py)}" r="${isSmall ? 5 : 9}"/>${isSmall ? "" : `<text class="fr-number" x="${text(px)}" y="${text(py + 4)}">${i + 1}</text>`}`; }).reverse().join("");
  // A round number of feet, about a fifth of the drawing.
  const bar = [500, 1000, 2000, 5000].findLast(feet => feet / FEET * scale < width / 3) ?? 500, barWidth = bar / FEET * scale;
  const frame = isSmall ? "" : `<path class="fr-bar" d="M14 ${height - 14}h${text(barWidth)}"/><text class="fr-scale" x="14" y="${height - 21}">${number(bar)} ft</text><path class="fr-north" d="M${width - 18} 34V14m-5 7 5-7 5 7"/><text x="${width - 18}" y="48">N</text>`;
  const name = `${item.code}: runway ${strips.map(({ ident }) => ident).join(", ")} and ${first.name}, ${placeText(item, first).toLowerCase()}`;
  return `<svg class="fr-diagram" viewBox="0 0 ${width} ${height}" ${isSmall ? `aria-hidden="true"` : `role="img" aria-label="${escape(name)}"`}>${ramp}${lines}${walk}${idents}${dots}${frame}</svg>`;
}

// MARK: Table

const MORE = 3;
const venueLine = (item, venue, i) => `<span>${escape(venue.name)}${i ? ` <small>${venue.isOnField ? "on the field" : `${number(venue.feet)} ft`}</small>` : ""}</span>`;

/// `withDiagram` on the state pages, where the table has a drawing for every airport. The page code adds the cells for the distance and the weather; the labels on a phone are in the styles.
export function renderRow(item, withDiagram) {
  const [first] = item.venues, runway = longest(item.runways), rest = item.venues.length - MORE;
  return `<tr data-entry id="${item.code}"><th scope="row"><button><b>${item.code}</b> ${escape(item.name)}</button><small>${escape(item.city)}</small></th>`
    + (withDiagram ? `<td class="fr-drawing">${diagram(item, true)}</td>` : "")
    + `<td>${first.isOnField ? `<b class="fr-field">On the field</b>` : ""}<span>${wayText(item, first)}</span></td>`
    + `<td>${item.venues.slice(0, MORE).map((venue, i) => venueLine(item, venue, i)).join("")}${rest > 0 ? `<small>and ${rest} more</small>` : ""}</td>`
    + `<td><span>${runwayText(runway)}</span>${facts(item) ? `<small>${facts(item)}</small>` : ""}</td></tr>`;
}

const toggle = (key, text) => `<button type="button" data-filter="${key}" aria-pressed="false">${text}</button>`;
const option = ([value, text]) => `<option value="${value}">${text}</option>`;

/// The tool with its table: every airport on the hub, one state on a state page.
export function renderTool(list, state) {
  const own = state ? inState(list, state) : list;
  const states = STATES.filter(state => inState(list, state).length);
  return `<section class="tool fr-tool" aria-label="Find a fly-in restaurant"${state ? ` data-state="${state.slug}"` : ""}>
        <form class="fr-from" id="fr-form">
          <div class="fr-search"><label for="fr-from">From</label><input id="fr-from" type="search" placeholder="KAPA, PDK, San Carlos" autocomplete="off" autocapitalize="characters" spellcheck="false"><div class="matches"></div></div>
          <button type="button" class="btn btn-ghost" id="fr-near">Near me</button>
          <div><label for="fr-max">Within</label><select id="fr-max">${[["", "Any distance"], [50, "50 NM"], [100, "100 NM"], [200, "200 NM"], [300, "300 NM"]].map(option).join("")}</select></div>
          <div><label for="fr-length">Runway at least</label><select id="fr-length">${[["", "Any"], [2000, "2,000 ft"], [3000, "3,000 ft"], [4000, "4,000 ft"]].map(option).join("")}</select></div>
        </form>
        <div class="fr-toggles">${toggle("field", "On the field")}${toggle("breakfast", "Breakfast")}${toggle("hard", "Hard surface")}${toggle("vfr", "VFR now")}</div>
        <p class="fr-say" id="fr-say" role="status"></p>
        <div class="fr-map-box">
          <svg id="fr-map" class="fr-map" role="group" aria-label="Map of the airports with a restaurant. The table below lists the same airports."><g id="fr-land"></g><g id="fr-west"></g><g id="fr-east"></g><g id="fr-marks"></g></svg>
          <div class="fr-zoom"><button type="button" id="fr-in" aria-label="Zoom in">+</button><button type="button" id="fr-out" aria-label="Zoom out">−</button></div>
          <a class="fr-credit" href="${COPYRIGHT}">© OpenStreetMap contributors</a>
        </div>
        <p class="fr-legend"><span><i class="fr-key fr-round"></i>On the field</span><span><i class="fr-key fr-square"></i>Walk</span><span class="fr-vfr"><i class="fr-key fr-round"></i>VFR</span><span class="fr-mvfr"><i class="fr-key fr-round"></i>MVFR</span><span class="fr-ifr"><i class="fr-key fr-round"></i>IFR</span><span class="fr-lifr"><i class="fr-key fr-round"></i>LIFR</span><span class="fr-none"><i class="fr-key fr-round"></i>No report</span></p>
        <div id="fr-card" tabindex="-1"></div>
        <div class="aw-filters fr-filters"><input type="search" id="fr-query" aria-label="Search airports and restaurants" placeholder="Code, city, restaurant or cuisine" autocomplete="off">${state ? "" : `<select id="fr-state" aria-label="State">${option(["", "All states"])}${states.map(({ slug, name }) => option([slug, name])).join("")}</select>`}<select id="fr-sort" aria-label="Order">${[["ramp", "Closest to the ramp"], ["miles", "Closest to From"], ["runway", "Longest runway"]].map(option).join("")}</select></div>
        <div class="fr-bar-row"><p class="aw-count" id="fr-count" role="status">${plural(own.length, "airport")}</p><p class="fr-files"><button type="button" class="btn btn-ghost btn-small" id="fr-kml">Download KML</button><button type="button" class="btn btn-ghost btn-small" id="fr-gpx">Download GPX</button><button type="button" class="btn btn-ghost btn-small" id="fr-link">Copy link</button></p></div>
        <p class="fr-hint">ForeFlight imports the <a href="https://foreflight.com/support/content-packs/">KML as a map layer or as waypoints</a>.</p>
        <p class="fr-safe"><b>Never cross a runway or taxiway on foot: ask the FBO for the gate.</b> Call the restaurant before you go.</p>
        <div class="scroll"><table class="aw-table fr-table"><thead><tr><th scope="col">Airport</th>${state ? `<th scope="col">Runways and restaurant</th>` : ""}<th scope="col">From the ramp</th><th scope="col">Restaurants</th><th scope="col">Longest runway</th><th scope="col" class="fr-miles" hidden>Distance</th><th scope="col" class="fr-now" hidden>Weather</th></tr></thead><tbody class="fr-late">
${own.map(item => renderRow(item, state)).join("\n")}
        </tbody></table></div>
        <p class="aw-empty" id="fr-empty" hidden></p>
        <p class="fr-all"><button type="button" class="btn btn-ghost" id="fr-all"${own.length > FIRST ? "" : " hidden"}>Show all ${plural(own.length, "airport")}</button></p>
        <p class="fr-source">Distances are straight lines. Restaurants <a href="${COPYRIGHT}">© OpenStreetMap contributors</a>, <a href="${LICENSE}">ODbL</a>: <a href="${DATA}">data file</a>. Runways, CTAF and fuel: FAA, effective ${EFFECTIVE}.</p>
      </section>`;
}

// MARK: States

/// What is true only of this state.
export function stateFacts(list, state) {
  const own = inState(list, state), onField = own.filter(isOnField), ramps = own.filter(({ hasRamp }) => hasRamp), [close] = ramps, far = own.reduce((best, item) => longest(item.runways).length > longest(best.runways).length ? item : best);
  const cuisines = new Map();
  own.forEach(({ venues }) => new Set(venues.flatMap(({ cuisine }) => cuisine ? cuisine.split(", ") : [])).forEach(name => cuisines.set(name, (cuisines.get(name) ?? 0) + 1)));
  return { count: own.length, onField: onField.length, breakfast: own.filter(servesBreakfast).length, close, far, farRunway: longest(far.runways), top: [...cuisines].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3) };
}

export function stateSentence(list, state) {
  const { count, onField, breakfast, close, far, farRunway } = stateFacts(list, state);
  return `${plural(count, "airport")} with a restaurant on the field or within half a mile of it: ${onField || "none"} on the field${breakfast ? `, ${breakfast} with a place open for breakfast` : ""}.`
    + `${close ? ` The shortest walk is ${escape(close.venues[0].name)} at ${close.code}, ${placeText(close, close.venues[0]).toLowerCase()}.` : ""} The longest runway is ${runwayText(farRunway)} at ${far.code}.`;
}

export function renderStates(list) {
  const line = state => {
    const own = inState(list, state);
    if (!own.length) return "";
    const onField = own.filter(isOnField).length, [close] = own;
    return `<li><a href="${stateURL(list, state)}">${state.name}</a><small>${plural(own.length, "airport")}, ${onField || "none"} on the field. Closest: ${escape(close.venues[0].name)}, ${close.code}</small></li>`;
  };
  return `<ul class="aw-states">
          ${STATES.map(line).filter(Boolean).join("\n          ")}
        </ul>`;
}

export const renderNear = (list, state) => state.near.map(slug => STATES.find(state => state.slug === slug)).filter(state => inState(list, state).length)
  .map(state => `<a href="${stateURL(list, state)}">${state.name}</a>`).join("");

// MARK: Files

const describe = item => [...item.venues.map(venue => `${venue.name}: ${placeText(item, venue).toLowerCase()}`), ...item.runways.map(runway => `Runway ${runway.ident} ${runwayText(runway)}`), facts(item)].filter(Boolean).join("\n");

/// The airports as placemarks: the code, then the restaurants, the runways and the CTAF.
export const kml = (list, name) => `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
<name>${escape(name)}</name>
<description>${escape(CREDIT)}</description>
${list.map(item => `<Placemark><name>${item.code}</name><description>${escape(`${item.name}, ${item.city}\n${describe(item)}`)}</description><Point><coordinates>${item.lon},${item.lat},0</coordinates></Point></Placemark>`).join("\n")}
</Document></kml>
`;

export const gpx = (list, name) => `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="aviationweather.pro" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${escape(name)}</name><desc>${escape(CREDIT)}</desc><copyright author="OpenStreetMap contributors"><license>${LICENSE}</license></copyright></metadata>
${list.map(item => `<wpt lat="${item.lat}" lon="${item.lon}"><name>${item.code}</name><desc>${escape(`${item.name}, ${item.city}\n${describe(item)}`)}</desc></wpt>`).join("\n")}
</gpx>
`;

// MARK: Weather

const OLD_MINUTES = 75, LAYER = "https://mapservices.weather.noaa.gov/vector/rest/services/aviation/awc_aviation_weather/MapServer/42/query";
const CATEGORIES = ["VFR", "MVFR", "IFR", "LIFR"];

/// The last METAR of every station from the NOAA map service, by station. The layer gives at most 2,000 rows and the address has a limit, so the stations go in parts.
export async function loadReports(stations) {
  const PART = 150, parts = Array.from({ length: Math.ceil(stations.length / PART) }, (_, i) => stations.slice(i * PART, (i + 1) * PART));
  const found = await Promise.all(parts.map(async part => {
    const query = new URLSearchParams({ where: `station_id IN (${part.map(code => `'${code}'`).join(",")})`, outFields: "station_id,observation_time,flight_category,raw_text", returnGeometry: "false", f: "json" });
    const response = await fetch(`${LAYER}?${query}`, { signal: AbortSignal.timeout(20000) }), body = await response.json();
    if (!response.ok || !body.features) throw new Error(`${response.status} METAR layer`);
    return body.features.map(({ attributes }) => attributes);
  }));
  const reports = new Map();
  for (const { station_id, observation_time, flight_category, raw_text } of found.flat()) {
    if (observation_time > (reports.get(station_id)?.time ?? 0)) reports.set(station_id, { time: observation_time, category: CATEGORIES.includes(flight_category) ? flight_category : "", raw: raw_text ?? "" });
  }
  return reports;
}

const minutesOld = ({ time }, now) => Math.max(0, Math.round((now - time) / 60000));
/// The flight category to colour and filter by: "" without a report or with an old one.
export const categoryNow = (report, now = Date.now()) => report && minutesOld(report, now) <= OLD_MINUTES ? report.category : "";
const stationText = ({ code, metar: { station, miles } }) => station.endsWith(code) ? "" : `${station}, ${miles} NM away`;
const ageText = minutes => minutes < 120 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`;

/// The weather cell of a row.
export function renderNow(item, report, now = Date.now()) {
  const category = categoryNow(report, now), isOld = report && minutesOld(report, now) > OLD_MINUTES;
  if (!item.metar || !report) return "<small>No report</small>";
  return `${category ? `<b class="aw-cat aw-${category.toLowerCase()}">${category}</b>` : ""}<small>${[category || isOld ? "" : "No category", ageText(minutesOld(report, now)), stationText(item)].filter(Boolean).join(", ")}</small>`;
}

const turned = degrees => (degrees % 360 + 360) % 360;
/// Both ends of every runway with the true heading between their coordinates.
const runwayEnds = ({ runways }) => runways.filter(({ ends }) => ends.length === 4).flatMap(({ ident, length, surface, ends: [a, b, c, d] }) => {
  const heading = turned(Math.atan2(c - a, d - b) / RAD), [one, two] = ident.split("/");
  return [{ ident: one, heading, length, surface }, { ident: two, heading: turned(heading + 180), length, surface }].filter(({ ident }) => ident);
});

const knots = value => value.toFixed(1).replace(/\.0$/, "");

function renderWind(item, report) {
  const wind = metarWind(report.raw), [end] = wind ? ranked(runwayEnds(item), wind) : [];
  if (!end) return "";
  if (!wind.speed) return "<p>Calm wind.</p>";
  const speed = wind.gust ?? wind.speed, { cross } = components(end.heading, wind, speed), head = headwindShown(components(end.heading, wind, wind.speed).head);
  const side = fromEitherSide(end.heading, wind) ? "from either side" : cross < 0 ? "from the left" : "from the right", across = crosswindShown(cross);
  return `<p><b>Runway ${end.ident}</b> has the most headwind: ${head < 0 ? `${knots(-head)} kt tailwind` : `${knots(head)} kt`}, crosswind ${knots(across)} kt${across ? ` ${side}` : ""}${wind.gust ? " in the gusts" : ""}.</p>`;
}

/// The weather of the card: the category, the report, its age and station, the wind on the best runway.
export function renderWeather(item, reports, now = Date.now()) {
  if (!reports) return "<p>The weather did not load. Reload the page to try again.</p>";
  const report = item.metar && reports.get(item.metar.station);
  if (!report) return `<p>${item.metar ? `No report from ${item.metar.station} now.` : "No METAR station within 25 NM."}</p>`;
  const minutes = minutesOld(report, now), category = categoryNow(report, now);
  return `<p class="aw-when">${category ? `<b class="aw-cat aw-${category.toLowerCase()}">${category}</b> ` : ""}METAR ${item.metar.station}${item.metar.station.endsWith(item.code) ? "" : `, ${item.metar.miles} NM away`}, ${ageText(minutes)}</p>
          ${minutes > OLD_MINUTES ? `<p class="warning">This report is old.</p>` : ""}<p class="aw-raw">${escape(report.raw)}</p>${renderWind(item, report)}`;
}

// MARK: Card

const venueCard = (item, venue) => {
  const site = venue.site && `<a href="${escape(venue.site)}" rel="nofollow">Website</a>`, phone = venue.phone && `<a href="tel:${escape(venue.phone.replace(/[^+\d]/g, ""))}">${escape(venue.phone)}</a>`;
  return `<li><b>${escape(venue.name)}</b><span>${placeText(item, venue)}</span>${venue.cuisine || venue.hours ? `<small>${[venue.cuisine, venue.hours].filter(Boolean).map(escape).join(" · ")}</small>` : ""}${site || phone ? `<span class="fr-contact">${[phone, site].filter(Boolean).join("")}</span>` : ""}</li>`;
};

export const renderCard = item => `<article class="fr-airport">
        <h2><b>${item.code}</b> ${escape(item.name)}<span>${escape(item.city)}</span></h2>
        <button type="button" class="fr-close" aria-label="Close">×</button>
        <div class="fr-sheet">
          ${diagram(item)}
          <div class="fr-weather" aria-live="polite"></div>
          <dl>${[...item.runways.map(({ ident, length, width, surface }) => [`Runway ${ident}`, `${number(length)}${width ? ` × ${width}` : ""} ft ${surface}`]), ["CTAF", item.ctaf], ["Fuel", item.fuel], ["Elevation", `${number(item.elevation)} ft`], ["Landing fee", item.hasFee ? "Yes, ask the FBO" : ""]].filter(([, value]) => value).map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("")}</dl>
        </div>
        <div class="fr-about">
          <ol class="fr-venues">${item.venues.map(venue => venueCard(item, venue)).join("")}</ol>
          ${item.also ? `<p>Also: ${escape(item.also)}</p>` : ""}
        </div>
      </article>`;

// MARK: Page code

const $ = id => document.getElementById(id);

const NO_WEATHER = "The weather did not load";

async function start() {
  const [{ airportField, distance, loadAirports, searchAirports, shortCode }, { Camera, project, svg, wireMap }] = await Promise.all([import("./airport-route.js"), import("./map-view.js")]);
  const tool = document.querySelector(".fr-tool"), page = STATES.find(({ slug }) => slug === tool.dataset.state), body = tool.querySelector(".fr-table tbody");
  /// `null` until the first answer, then the reports, or `false` when they did not load.
  let reports = null;
  /// One line under the filters. Without its own text it says that the weather is missing, as long as it is.
  const say = text => { $("fr-say").textContent = text || (reports === false ? `${NO_WEATHER}. The restaurants and filters still work.` : ""); };
  const buttons = Object.fromEntries([...tool.querySelectorAll("[data-filter]")].map(button => [button.dataset.filter, button])), isOn = key => buttons[key].getAttribute("aria-pressed") === "true";
  const press = (key, value) => buttons[key].setAttribute("aria-pressed", value);

  let all;
  try {
    const response = await fetch(DATA, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`${response.status} restaurants`);
    all = readAirports(await response.json());
  } catch { body.classList.remove("fr-late"); $("fr-all").hidden = true; return say("The map and the filters did not load. The table still lists every airport. Reload the page to try again."); }

  const own = page ? inState(all, page) : all, rows = new Map([...body.rows].map(row => [row.id, row]));
  const items = own.filter(({ code }) => rows.has(code)).map(item => ({ ...item, row: rows.get(item.code), text: searchText(item), at: project(item.lat, item.lon) }));
  items.forEach(({ row }) => ["Distance", "Weather"].forEach(name => {
    const cell = row.insertCell(), isNow = name === "Weather";
    cell.className = isNow ? "fr-now" : "fr-miles";
    cell.dataset.label = name;
    cell.hidden = !isNow;
  }));
  tool.querySelector("th.fr-now").hidden = false;
  let from = null, found = items, isAll = false, picked = null;
  const report = item => reports && item.metar ? reports.get(item.metar.station) : undefined;
  const state = () => page ?? STATES.find(({ slug }) => slug === $("fr-state").value);

  // Filters

  const chosen = () => ({ query: $("fr-query").value, field: isOn("field"), breakfast: isOn("breakfast"), hard: isOn("hard"), vfr: isOn("vfr"), length: Number($("fr-length").value), state: state(), max: from ? Number($("fr-max").value) : 0 });
  const matching = filters => items.filter(item => passes(item, item.text, categoryNow(report(item)), { ...filters, miles: item.miles }));

  /// The filter whose removal brings the most airports back.
  function blocker(filters) {
    const names = { query: "the search text", field: "“On the field”", breakfast: "“Breakfast”", hard: "“Hard surface”", vfr: "“VFR now”", length: "the runway length", max: "the distance", ...page ? {} : { state: "the state" } };
    const [best] = Object.keys(names).filter(key => filters[key]).map(key => ({ key, count: matching({ ...filters, [key]: undefined }).length })).sort((a, b) => b.count - a.count);
    return best && { ...best, name: names[best.key] };
  }
  function drop(key) {
    if (buttons[key]) press(key, false);
    else $({ query: "fr-query", length: "fr-length", max: "fr-max", state: "fr-state" }[key]).value = "";
    update(true);
  }

  function update(isMoving) {
    const filters = chosen(), sort = $("fr-sort").value;
    found = matching(filters);
    if (sort === "miles" && from) found.sort((a, b) => a.miles - b.miles);
    if (sort === "runway") found.sort((a, b) => longest(b.runways).length - longest(a.runways).length);
    items.forEach(({ row }) => { row.hidden = true; });
    found.forEach(({ row }, i) => { row.hidden = !isAll && i >= FIRST; });
    body.classList.remove("fr-late");
    body.append(...found.map(({ row }) => row));
    $("fr-count").textContent = found.length === items.length ? plural(items.length, "airport") : `${found.length} of ${plural(items.length, "airport")}`;
    $("fr-all").hidden = isAll || found.length <= FIRST;
    $("fr-all").textContent = `Show all ${plural(found.length, "airport")}`;
    ["fr-kml", "fr-gpx"].forEach(id => { $(id).disabled = !found.length; });
    const empty = $("fr-empty"), block = found.length ? null : blocker(filters);
    empty.hidden = found.length > 0;
    empty.replaceChildren("No airport matches. ");
    if (block) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `Drop ${block.name}`;
      button.onclick = () => drop(block.key);
      empty.append(button);
    }
    remember();
    if (isMoving) fit();
    draw();
  }

  /// The filters in the address, so the list can be sent to somebody. A position from the browser stays out of it.
  function remember() {
    const query = new URLSearchParams(), set = (key, value) => { if (value) query.set(key, value); };
    set("from", from?.code);
    set("max", from && $("fr-max").value);
    set("q", $("fr-query").value.trim());
    if (!page) set("state", $("fr-state").value);
    set("rwy", $("fr-length").value);
    Object.keys(buttons).forEach(key => set(key, isOn(key) ? "1" : ""));
    if ($("fr-sort").value !== (from ? "miles" : "ramp")) set("sort", $("fr-sort").value);
    set("airport", picked?.code);
    history.replaceState(null, "", `${location.pathname}${query.size ? `?${query}` : ""}`);
  }

  function setFrom(place) {
    from = place;
    items.forEach(item => {
      item.miles = place ? distance(place, item) : undefined;
      item.row.querySelector(".fr-miles").textContent = place ? item.miles < 0.5 ? "Here" : `${number(Math.round(item.miles))} NM` : "";
    });
    tool.querySelectorAll(".fr-miles").forEach(cell => { cell.hidden = !place; });
    $("fr-sort").value = place ? "miles" : "ramp";
    $("fr-sort").querySelector("[value=miles]").disabled = !place;
  }

  // Map

  const camera = new Camera(), map = $("fr-map");
  let marks = [], isDrawing = false;
  function fit() {
    if (!camera.width) return;
    // With a From and no limit the closest ones matter, without one the 48 states do.
    const near = from && !$("fr-max").value ? [...found].sort((a, b) => a.miles - b.miles).slice(0, 12) : from || state() ? found : found.filter(({ state }) => !["AK", "HI", "PR", "VI"].includes(state));
    const points = [...(near.length ? near : found).map(({ at }) => at), ...from ? [project(from.lat, from.lon)] : []];
    if (!points.length) return;
    const xs = points.map(({ x }) => x), ys = points.map(({ y }) => y), pad = 0.0015;
    const view = camera.fitted({ x: Math.min(...xs) - pad, y: Math.max(...ys) + pad }, { x: Math.max(...xs) + pad, y: Math.min(...ys) - pad });
    camera.moveTo({ ...view, scale: view.scale * 0.94 });
  }
  const shape = item => isOnField(item) ? svg("circle", { r: 6 }) : svg("rect", { x: -5, y: -5, width: 10, height: 10 });
  function draw() {
    if (isDrawing) return;
    isDrawing = true;
    requestAnimationFrame(() => {
      isDrawing = false;
      if (!camera.width) return;
      camera.hang($("fr-land"), $("fr-west"), $("fr-east"));
      const isIn = ({ x, y }) => x > -10 && y > -10 && x < camera.width + 10 && y < camera.height + 10;
      marks = found.map(item => ({ item, ...camera.screen(item.at) })).filter(isIn);
      // The chosen airport is drawn last, on top.
      const order = [...marks].reverse().sort((a, b) => (a.item === picked) - (b.item === picked));
      const drawn = order.map(({ item, x, y }) => svg("g", { class: `fr-mark fr-${categoryNow(report(item)).toLowerCase() || "none"}${item === picked ? " is-picked" : ""}`, transform: `translate(${x} ${y})` }, shape(item), ...item === picked || marks.length <= 14 ? [svg("text", { y: -11 }, item.code)] : []));
      const start = from && camera.screen(project(from.lat, from.lon));
      $("fr-marks").replaceChildren(...start && isIn(start) ? [svg("path", { class: "fr-start", d: `M${start.x - 12} ${start.y}h24M${start.x} ${start.y - 12}v24` })] : [], ...drawn);
    });
  }
  const move = view => { camera.moveTo(view); draw(); };
  const tap = point => {
    const [near] = marks.map(mark => ({ mark, away: Math.hypot(mark.x - point.x, mark.y - point.y) })).sort((a, b) => a.away - b.away);
    if (near?.away < 22) open(near.mark.item);
  };
  wireMap(map, { pan: (x, y) => move(camera.panned(x, y)), zoom: (factor, point) => move(camera.zoomed(factor, point)), tap });
  $("fr-in").onclick = () => move(camera.zoomed(2));
  $("fr-out").onclick = () => move(camera.zoomed(0.5));
  new ResizeObserver(() => {
    const isFirst = !camera.width, box = map.getBoundingClientRect();
    camera.width = box.width;
    camera.height = box.height;
    if (isFirst) fit(); else camera.moveTo(camera);
    draw();
  }).observe(map);
  fetch("/tools/airport-restaurants-near-me-map.json").then(response => response.json()).then(({ states }) => {
    const ring = steps => {
      let x = 0, y = 0;
      return `M${Array.from({ length: steps.length / 2 }, (_, i) => { const point = project((y += steps[2 * i + 1]) / 100, (x += steps[2 * i]) / 100); return `${point.x.toFixed(6)} ${point.y.toFixed(6)}`; }).join("L")}Z`;
    };
    $("fr-land").replaceChildren(...Object.entries(states).map(([code, rings]) => svg("path", { d: rings.map(ring).join(""), class: page?.codes.includes(code) ? "is-own" : "" })));
  }).catch(() => { /* the airports stand without the state lines */ });

  // Card

  const showWeather = () => { const box = $("fr-card").querySelector(".fr-weather"); if (box) box.innerHTML = reports === null ? "<p>Loading the last METAR…</p>" : renderWeather(picked, reports); };
  function open(item, isQuiet) {
    picked = item;
    $("fr-card").innerHTML = item ? renderCard(item) : "";
    items.forEach(({ code, row }) => row.classList.toggle("is-open", code === item?.code));
    if (item) {
      showWeather();
      $("fr-card").querySelector(".fr-close").onclick = () => { open(null); map.scrollIntoView({ block: "nearest" }); };
      if (!isQuiet) { $("fr-card").focus({ preventScroll: true }); $("fr-card").scrollIntoView({ block: "nearest" }); }
    }
    remember();
    draw();
  }
  body.addEventListener("click", event => {
    const code = event.target.closest("tr")?.id;
    if (!code || event.target.closest("a")) return;
    open(items.find(item => item.code === code));
  });

  // Controls

  const pick = airportField($("fr-from"), {
    onPick: airport => { say(""); setFrom({ code: airport.codes[0], label: shortCode(airport), lat: airport.lat, lon: airport.lon }); update(true); },
    onClear: () => { say(""); if (!$("fr-from").value.trim() && from) { setFrom(null); update(true); } },
    next: $("fr-max"),
  });
  async function choose(text) {
    const list = await loadAirports().catch(() => null), [airport] = searchAirports(list ?? [], text);
    if (airport) pick(airport);
    else say(list ? `No airport found for “${text.trim().slice(0, 20)}”. Try its code, name or city.` : "The airport list did not load. Try again.");
  }
  $("fr-form").onsubmit = event => { event.preventDefault(); if ($("fr-from").value.trim()) choose($("fr-from").value); };
  $("fr-near").onclick = () => {
    if (!navigator.geolocation) return say("This browser does not share a location. Type an airport.");
    say("Finding your location…");
    navigator.geolocation.getCurrentPosition(({ coords }) => { say(""); $("fr-from").value = "Your location"; setFrom({ lat: coords.latitude, lon: coords.longitude }); update(true); },
      () => say("No location from the browser. Type an airport."), { timeout: 15000, maximumAge: 300000 });
  };
  Object.entries(buttons).forEach(([key, button]) => {
    button.onclick = () => {
      if (key === "vfr" && !isOn("vfr") && !reports) return say(reports === null ? "The weather is still loading. Try again in a moment." : `${NO_WEATHER}, so “VFR now” cannot filter. The other filters work.`);
      say("");
      press(key, !isOn(key));
      update();
    };
  });
  $("fr-query").oninput = () => update();
  $("fr-sort").onchange = () => update();
  $("fr-length").onchange = () => update();
  $("fr-max").onchange = () => { if (!from && $("fr-max").value) say("Choose where you fly from first."); update(true); };
  if (!page) $("fr-state").onchange = () => update(true);
  $("fr-all").onclick = () => { isAll = true; update(); };
  const save = (extension, type, content) => {
    const link = document.createElement("a"), url = URL.createObjectURL(new Blob([content], { type }));
    link.href = url;
    link.download = `airport-restaurants${state() ? `-${state().slug}` : ""}.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const title = () => `Airport restaurants${state() ? `, ${state().name}` : ""}`;
  $("fr-kml").onclick = () => save("kml", "application/vnd.google-earth.kml+xml", kml(found, title()));
  $("fr-gpx").onclick = () => save("gpx", "application/gpx+xml", gpx(found, title()));
  $("fr-link").onclick = async () => {
    const button = $("fr-link");
    try { await navigator.clipboard.writeText(location.href); button.textContent = "Copied"; } catch { button.textContent = "Copy it from the address bar"; }
    setTimeout(() => { button.textContent = "Copy link"; }, 2000);
  };

  // The address, then the weather

  const query = new URLSearchParams(location.search), choice = (id, value) => { const select = $(id); select.value = value ?? ""; if (select.selectedIndex < 0) select.value = ""; };
  $("fr-query").value = query.get("q") ?? "";
  choice("fr-length", query.get("rwy"));
  choice("fr-max", query.get("max"));
  if (!page) choice("fr-state", query.get("state"));
  Object.keys(buttons).forEach(key => press(key, key !== "vfr" && query.get(key) === "1"));
  $("fr-from").value = "";
  setFrom(null);
  const wantsVFR = query.get("vfr") === "1", asked = query.get("airport"), sort = query.get("sort"), origin = query.get("from");
  // Set before the first update, which writes the address again.
  const first = asked && items.find(({ codes }) => codes.includes(asked.toUpperCase()));
  if (first) open(first, true);
  if (origin) await choose(origin);
  if (["ramp", "runway"].includes(sort)) $("fr-sort").value = sort;
  update(true);

  async function refresh() {
    try { reports = await loadReports([...new Set(items.flatMap(({ metar }) => metar ? [metar.station] : []))]); }
    catch { reports ||= false; }
    items.forEach(item => { item.row.querySelector(".fr-now").innerHTML = reports ? renderNow(item, report(item)) : ""; });
    tool.querySelectorAll(".fr-now").forEach(cell => { cell.hidden = !reports; });
    const line = $("fr-say").textContent;
    if (!line || line.startsWith(NO_WEATHER)) say("");
    showWeather();
  }
  await refresh();
  if (wantsVFR) { if (reports) press("vfr", true); else say(`${NO_WEATHER}, so “VFR now” cannot filter. The other filters work.`); }
  update(wantsVFR);
  setInterval(async () => { if (!document.hidden) { await refresh(); update(); } }, 5 * 60000);
}

if (typeof document !== "undefined" && document.querySelector(".fr-tool")) start();
