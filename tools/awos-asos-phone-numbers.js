// AWOS, ASOS and ATIS phone numbers and frequencies: the card, the tables and the pages of the family, and the code that runs on them.
// The hub shows any station (?station=KJFK) and any state (?state=ohio) from awos-asos-phone-numbers-data.json; only the states in PAGES have a page of their own.
// Pure functions first, so node can import them and write the static pages; the page code runs only with a document.
// The data is FAA NASR (AWOS, FRQ, ATC_ATIS, APT_BASE). Runways and names come from /data/airports.json.

import { decodeReport } from "./metar-codes.js";
import { lastMETAR, metarAltimeter } from "./metar.js";
import { components, crosswindShown, headwindShown, metarWind, ranked } from "./runway-wind.js";

export const HUB = "/tools/awos-asos-phone-numbers.html";
export const EFFECTIVE = "24 December 2026";

// MARK: States

/// `codes` are the state codes of the FAA data, `near` are the states its page links to.
export const STATES = [
  ["alabama", "Alabama", "AL", "florida georgia mississippi tennessee"],
  ["alaska", "Alaska", "AK", "washington hawaii"],
  ["arizona", "Arizona", "AZ", "california nevada new-mexico utah"],
  ["arkansas", "Arkansas", "AR", "louisiana mississippi missouri oklahoma tennessee texas"],
  ["california", "California", "CA", "arizona nevada oregon"],
  ["colorado", "Colorado", "CO", "kansas nebraska new-mexico oklahoma utah wyoming"],
  ["connecticut", "Connecticut", "CT", "massachusetts new-york rhode-island"],
  ["florida", "Florida", "FL", "alabama georgia"],
  ["georgia", "Georgia", "GA", "alabama florida north-carolina south-carolina tennessee"],
  ["hawaii", "Hawaii", "HI", "alaska california puerto-rico-virgin-islands-pacific"],
  ["idaho", "Idaho", "ID", "montana nevada oregon utah washington wyoming"],
  ["illinois", "Illinois", "IL", "indiana iowa kentucky missouri wisconsin"],
  ["indiana", "Indiana", "IN", "illinois kentucky michigan ohio"],
  ["iowa", "Iowa", "IA", "illinois minnesota missouri nebraska south-dakota wisconsin"],
  ["kansas", "Kansas", "KS", "colorado missouri nebraska oklahoma"],
  ["kentucky", "Kentucky", "KY", "illinois indiana missouri ohio tennessee virginia west-virginia"],
  ["louisiana", "Louisiana", "LA", "arkansas mississippi texas"],
  ["maine", "Maine", "ME", "new-hampshire"],
  ["maryland-delaware-dc", "Maryland, Delaware and DC", "MD DE DC", "new-jersey pennsylvania virginia west-virginia"],
  ["massachusetts", "Massachusetts", "MA", "connecticut new-hampshire new-york rhode-island vermont"],
  ["michigan", "Michigan", "MI", "indiana ohio wisconsin"],
  ["minnesota", "Minnesota", "MN", "iowa north-dakota south-dakota wisconsin"],
  ["mississippi", "Mississippi", "MS", "alabama arkansas louisiana tennessee"],
  ["missouri", "Missouri", "MO", "arkansas illinois iowa kansas kentucky nebraska oklahoma tennessee"],
  ["montana", "Montana", "MT", "idaho north-dakota south-dakota wyoming"],
  ["nebraska", "Nebraska", "NE", "colorado iowa kansas missouri south-dakota wyoming"],
  ["nevada", "Nevada", "NV", "arizona california idaho oregon utah"],
  ["new-hampshire", "New Hampshire", "NH", "maine massachusetts vermont"],
  ["new-jersey", "New Jersey", "NJ", "maryland-delaware-dc new-york pennsylvania"],
  ["new-mexico", "New Mexico", "NM", "arizona colorado oklahoma texas utah"],
  ["new-york", "New York", "NY", "connecticut massachusetts new-jersey pennsylvania vermont"],
  ["north-carolina", "North Carolina", "NC", "georgia south-carolina tennessee virginia"],
  ["north-dakota", "North Dakota", "ND", "minnesota montana south-dakota"],
  ["ohio", "Ohio", "OH", "indiana kentucky michigan pennsylvania west-virginia"],
  ["oklahoma", "Oklahoma", "OK", "arkansas colorado kansas missouri new-mexico texas"],
  ["oregon", "Oregon", "OR", "california idaho nevada washington"],
  ["pennsylvania", "Pennsylvania", "PA", "maryland-delaware-dc new-jersey new-york ohio west-virginia"],
  ["puerto-rico-virgin-islands-pacific", "Puerto Rico, Virgin Islands and Pacific", "PR VI GU MP QM QW", "florida hawaii"],
  ["rhode-island", "Rhode Island", "RI", "connecticut massachusetts"],
  ["south-carolina", "South Carolina", "SC", "georgia north-carolina"],
  ["south-dakota", "South Dakota", "SD", "iowa minnesota montana nebraska north-dakota wyoming"],
  ["tennessee", "Tennessee", "TN", "alabama arkansas georgia kentucky mississippi missouri north-carolina virginia"],
  ["texas", "Texas", "TX", "arkansas louisiana new-mexico oklahoma"],
  ["utah", "Utah", "UT", "arizona colorado idaho nevada new-mexico wyoming"],
  ["vermont", "Vermont", "VT", "massachusetts new-hampshire new-york"],
  ["virginia", "Virginia", "VA", "kentucky maryland-delaware-dc north-carolina tennessee west-virginia"],
  ["washington", "Washington", "WA", "idaho oregon"],
  ["west-virginia", "West Virginia", "WV", "kentucky maryland-delaware-dc ohio pennsylvania virginia"],
  ["wisconsin", "Wisconsin", "WI", "illinois iowa michigan minnesota"],
  ["wyoming", "Wyoming", "WY", "colorado idaho montana nebraska south-dakota utah"],
].map(([slug, name, codes, near]) => ({ slug, name, codes: codes.split(" "), near: near.split(" ") }));

export const stateOf = ({ state }) => STATES.find(({ codes }) => codes.includes(state));
/// The states with the most stations. The hub lists the rest.
export const PAGES = ["texas", "california", "alaska", "minnesota", "florida", "georgia", "kansas", "michigan", "north-carolina", "ohio", "louisiana", "wisconsin"];
const hasOwnPage = ({ slug }) => PAGES.includes(slug);
export const stateURL = state => hasOwnPage(state) ? `/tools/awos-asos-phone-numbers/${state.slug}.html` : `${HUB}?state=${state.slug}`;

// MARK: Stations

const PLACES = { QM: "Midway", QW: "Wake Island", MP: "Northern Mariana Islands" };

const parseRunways = text => text.split(" ").filter(Boolean).map(end => { const [ident, heading] = end.split(":"); return { ident, heading: Number(heading) }; });

const TYPES = ["", "ASOS", "AWOS-1", "AWOS-2", "AWOS-3", "AWOS-3P", "AWOS-3PT", "AWOS-3T", "AWOS-4", "AWOS-A", "AWOS-AV"];
const OTHER_SIDE = { L: "R", R: "L" };

/// Both ends of every runway from the short form of the data: "17L:178" stands for 35R:358 too, "36:0!" only for itself.
const runwayEnds = text => text.split(" ").filter(Boolean).flatMap(end => {
  if (end.endsWith("!")) return parseRunways(end.slice(0, -1));
  const [{ ident, heading }] = parseRunways(end), side = ident.slice(2);
  return [{ ident, heading }, { ident: String((Number(ident.slice(0, 2)) + 17) % 36 + 1).padStart(2, "0") + (OTHER_SIDE[side] ?? side), heading: (heading + 180) % 360 }];
}).sort((a, b) => a.ident < b.ident ? -1 : 1);

/// A row of awos-asos-phone-numbers-data.json, which keeps the rows by state code and stays under 300 KB. 0 stands for nothing, and empty values at the end of a row are left out.
/// `faa` is the FAA code, 1 when it is `code` without its first letter. A name ends in "~" for " Airport", a city of 0 is the name again, `type` is a place in TYPES, `atis` is [[MHz, label]] and `atisPhones` [[digits, label]].
/// `metar` is the station to ask for a report, 1 when it is `code`; it becomes "" when the Aviation Weather Center has none.
const station = ([code, faa, shortName, place, lat, lon, type, frequency = 0, phone = 0, atis = 0, atisPhones = 0, metar = 0, runways = 0, note = ""], state) => {
  const name = shortName.replace(/~$/, " Airport"), city = place || name;
  return {
    code, codes: faa ? [code, faa === 1 ? code.slice(1) : faa] : [code], name, city: city.includes(PLACES[state]) ? city : `${city}, ${PLACES[state] ?? state}`, state, lat, lon,
    type: TYPES[type], system: TYPES[type].split("-")[0], frequency, phone: phone ? String(phone) : "", atis: atis || [], note,
    atisPhones: (atisPhones || []).map(([digits, ...label]) => [String(digits), ...label]), metar: metar === 1 ? code : metar || "", runways: runwayEnds(runways || ""),
  };
};
/// Every station of the data file.
export const readStations = data => Object.entries(data).flatMap(([state, rows]) => rows.map(row => station(row, state)));

const cardURL = code => `${HUB}?station=${code}`;
/// The row on the state's page, or the card on the hub when the state has none.
export const stationURL = item => hasOwnPage(stateOf(item)) ? `${stateURL(stateOf(item))}#${item.code}` : cardURL(item.code);

const APOSTROPHES = /['’‘ʻʼ`´]/g;
/// The words of a text without accents and apostrophes: O'Hare is OHARE, and Saint is ST.
const words = text => text.replace(APOSTROPHES, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean)
  .map(word => word === "SAINT" ? "ST" : word);
/// The words a visitor typed. AWOS, ASOS and ATIS count only when there is nothing else.
const queryWords = text => {
  const all = words(text), rest = all.filter(word => !["AWOS", "ASOS", "ATIS"].includes(word));
  return rest.length ? rest : all;
};
/// The words of a station to look in: also O and HARE for "o hare", and SAINT for the first letters of it.
const indexWords = text => {
  const all = [...words(text), ...words(text.replace(APOSTROPHES, " "))];
  return all.includes("ST") ? [...all, "SAINT"] : all;
};

/// The exact code first, then the city, then the start of a code, then any words of the code, city, state and name. Airports with an ATIS lead within each.
export function searchStations(list, text) {
  const query = queryWords(text), line = query.join(" ");
  if (!line) return [];
  const rank = item => {
    if (item.codes.includes(line)) return 0;
    if (words(item.city).join(" ").startsWith(line)) return 1;
    if (item.codes.some(code => code.startsWith(line))) return 2;
    const all = indexWords([...item.codes, item.city, item.name, stateOf(item).name].join(" "));
    return query.every(word => all.some(other => other.startsWith(word))) ? 3 : 4;
  };
  return list.map(item => ({ item, rank: rank(item) })).filter(({ rank }) => rank < 4)
    .sort((a, b) => a.rank - b.rank || Boolean(b.item.atis.length) - Boolean(a.item.atis.length)).slice(0, 8).map(({ item }) => item);
}

/// The `count` closest of `list` to a place, each with its `miles`. `distance` is the one of airport-route.js.
export const nearest = (list, place, count, distance) =>
  list.map(item => ({ ...item, miles: distance(place, item) })).sort((a, b) => a.miles - b.miles).slice(0, count);

// MARK: Numbers

const escape = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const phoneText = digits => digits.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3");
const phoneLink = digits => `<a class="aw-tel" href="tel:+1${digits}">${phoneText(digits)}</a>`;
/// 120.3 as "120.3", 119 as "119.0".
export const frequencyText = value => Number.isInteger(value) ? value.toFixed(1) : String(value);
const band = value => value < 118 ? "on a NAV radio" : value > 137 ? "UHF" : "";
const small = text => text ? ` <small>${text}</small>` : "";

/// Everything to tune: [name, MHz, remark], the ATIS first.
const tuned = ({ atis, frequency, type }) => [
  ...atis.map(([value, label = ""]) => ["ATIS", value, [label, band(value)].filter(Boolean).join(", ")]),
  ...frequency ? [[type, frequency, band(frequency)]] : [],
];

/// Everything to call: [name, digits, remark]. A number the ATIS and the station share comes once, for both.
function called({ atisPhones, phone, type }) {
  const shared = atisPhones.some(([digits]) => digits === phone);
  return [
    ...atisPhones.map(([digits, label = ""]) => [digits === phone ? `ATIS and ${type}` : "ATIS", digits, label]),
    ...phone && !shared ? [[type, phone, ""]] : [],
  ];
}

const flightService = state => state === "AK" ? ["1-833-252-7433", "18332527433"] : ["1-800-992-7433", "18009927433"];

/// "KAPA Centennial Airport: ATIS 120.3, ATIS phone 303-799-6722, …" for the clipboard.
export const copyText = item => `${item.code} ${item.name}: ${[
  ...tuned(item).map(([name, value, remark]) => `${name} ${frequencyText(value)}${remark ? ` (${remark})` : ""}`),
  ...called(item).map(([name, digits, remark]) => `${name} phone ${phoneText(digits)}${remark ? ` (${remark})` : ""}`),
].join(", ")}. FAA data effective ${EFFECTIVE}.`;

// MARK: Card

/// The frequencies, the numbers and the place of the last METAR.
export function renderCard(item) {
  const phones = called(item), [text, digits] = flightService(item.state);
  const row = (name, value, remark) => `<div><dt>${name}</dt><dd>${value}${small(remark)}</dd></div>`;
  return `<article class="aw-card" data-metar="${item.metar}" data-runways="${runwaysText(item)}">
        <div class="aw-numbers">
          <h2><b>${item.code}</b> ${escape(item.name)}<span>${escape(item.city)}</span></h2>
          <dl>
            ${[
              ...tuned(item).map(([name, value, remark]) => row(name, `<b>${frequencyText(value)}</b> MHz`, remark)),
              ...phones.map(([name, digits, remark]) => row(`${name} phone`, `<a class="aw-call" href="tel:+1${digits}"><b>${phoneText(digits)}</b> <span>Call</span></a>`, remark)),
            ].join("\n            ")}
          </dl>
          ${item.note ? `<p class="aw-note">FAA note: ${escape(item.note)}.</p>
          ` : ""}${phones.length ? "" : `<p class="aw-note">No phone number published. A Flight Service briefer can read you the weather: <a href="tel:+${digits}">${text}</a>.</p>
          `}<p class="aw-actions"><button type="button" class="btn btn-ghost" data-copy="${escape(copyText(item))}">Copy all</button><a href="${stateURL(stateOf(item))}">All ${escape(stateOf(item).name)} stations</a></p>
        </div>
        <div class="aw-weather" aria-live="polite">${item.metar ? "<p>The last METAR and the wind on each runway load here.</p>" : renderOffline(item)}</div>
      </article>`;
}

const runwaysText = ({ runways }) => runways.map(({ ident, heading }) => `${ident}:${heading}`).join(" ");
const renderOffline = item => `<p class="aw-offline">No METAR online</p>
          <p>This station is not in the Aviation Weather Center's METAR feed. ${called(item).length && tuned(item).length ? "Call or tune in" : called(item).length ? "Call" : "Tune in"} to get its weather.</p>`;

// MARK: Weather

const OLD_MINUTES = 75;
const isBody = ([group, meaning]) => !/^(METAR|SPECI|AUTO|COR|\d{6}Z)$/.test(group) && !meaning.startsWith("Station:");

/// The groups of the report before its remarks. A group the decoder does not know leaves the values of the API.
function groups(report) {
  const body = report.rawOb.split(" RMK")[0];
  try {
    const { rows, category } = decodeReport(body);
    return { rows: rows.filter(isBody), category: category ?? report.fltCat };
  } catch {
    const wind = metarWind(report.rawOb), clouds = (report.clouds ?? []).map(({ cover, base }) => `${cover} ${Number(base).toLocaleString("en-US")} ft`).join(", ");
    return { category: report.fltCat, rows: [
      ["Wind", wind ? `${wind.from === null ? "Variable" : `${String(wind.from).padStart(3, "0")}° true`} at ${wind.speed} kt${wind.gust === null ? "" : `, gusting to ${wind.gust} kt`}` : ""],
      ["Visibility", report.visib === undefined || report.visib === null ? "" : `${report.visib} statute miles`],
      ["Clouds", clouds || (report.cover === "CLR" ? "Clear below 12,000 ft" : "")],
      ["Temperature", `${report.temp} °C${Number.isFinite(report.dewp) ? `, dew point ${report.dewp} °C` : ""}`],
      ["Altimeter", metarAltimeter(report.rawOb, report.altim)],
    ].filter(([, value]) => value) };
  }
}

const knots = value => value.toFixed(1).replace(/\.0$/, "");
const withGust = (steady, gust) => gust === null || gust === steady ? steady : `${steady} G ${gust}`;

function renderRunways(runways, raw) {
  const wind = metarWind(raw);
  if (!runways.length) return "";
  if (!wind) return "<p>No wind in this report.</p>";
  const pair = shown => withGust(knots(shown(wind.speed)), wind.gust === null ? null : knots(shown(wind.gust)));
  const along = ({ heading }) => {
    const isTail = headwindShown(components(heading, wind, wind.speed).head) < 0;
    return `${pair(speed => Math.abs(headwindShown(components(heading, wind, speed).head)))}${isTail ? " tail" : ""}`;
  };
  const across = ({ heading }) => pair(speed => crosswindShown(components(heading, wind, speed).cross));
  const rows = ranked(runways, wind).map(end => `<tr><th scope="row">${escape(end.ident)}</th><td>${along(end)}</td><td>${across(end)}</td></tr>`).join("");
  const worst = wind.from === null && wind.speed ? " The wind is variable, so this is the worst case." : wind.sector ? " The direction is swinging, so this is the worst of its range." : "";
  return `<table class="aw-runways"><thead><tr><th scope="col">Runway</th><th scope="col">Headwind, kt</th><th scope="col">Crosswind, kt</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="aw-small">METAR wind is true; the voice on the phone and radio gives it magnetic.${worst}</p>`;
}

/// The report, decoded, with its age and the wind on every runway end. `undefined` when the feed has nothing recent.
export function renderWeather(report, runways, now = Date.now()) {
  if (!report) return "<p>No recent METAR. Call or tune in.</p>";
  const { rows, category } = groups(report), minutes = Math.max(0, Math.round((now - report.obsTime * 1000) / 60000));
  const age = minutes < 120 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`, time = new Date(report.obsTime * 1000).toISOString().slice(11, 16).replace(":", "");
  return `<p class="aw-when">${category ? `<b class="aw-cat aw-${escape(category).toLowerCase()}">${escape(category)}</b> ` : ""}METAR ${time}Z, ${age}</p>
    ${minutes > OLD_MINUTES ? `<p class="warning">This report is old. Call or tune in for the current weather.</p>` : ""}<p class="aw-raw">${escape(report.rawOb)}</p>
    <dl class="aw-groups">${rows.map(([group, meaning]) => `<div><dt>${escape(group)}</dt><dd>${escape(meaning)}</dd></div>`).join("")}</dl>
    ${renderRunways(runways, report.rawOb)}`;
}

// MARK: Tables

const cellLines = lines => lines.map(([value, remark]) => `<span>${value}${small(remark)}</span>`).join("");
const atisCell = ({ atis }) => cellLines(atis.map(([value, label = ""]) => [frequencyText(value), [label, band(value)].filter(Boolean).join(", ")]));
const phonesCell = (item, only) => cellLines(called(item).filter(([name]) => !only || name.includes(only)).map(([name, digits, remark]) =>
  [phoneLink(digits), [only ? "" : name.includes("ATIS") ? name : "", remark].filter(Boolean).join(", ")]));
/// The filter takes the codes from the row; the FAA one is there only when it is not the ICAO code without its first letter.
const faaCode = ({ code, codes }) => codes[1] && codes[1] !== code.slice(1) ? ` data-faa="${codes[1]}"` : "";
const nameCell = item => `<b>${item.code}</b> ${escape(item.name)}`;

/// A row of the hub's table: an airport with an ATIS phone number.
export const renderRow = item => `<tr data-entry data-state="${stateOf(item).slug}"${faaCode(item)}>`
  + `<th scope="row"><a href="${stationURL(item)}">${nameCell(item)}</a></th><td class="aw-city">${escape(item.city)}</td>`
  + `<td data-label="ATIS">${atisCell(item)}</td><td data-label="ATIS phone">${phonesCell(item, "ATIS")}</td>`
  + `<td data-label="${item.system || "AWOS"} phone">${item.phone ? phoneLink(item.phone) : ""}</td></tr>`;

/// A row of a state page: any station. The button asks for its METAR.
export const renderStateRow = item => `<tr id="${item.code}"${faaCode(item)}${item.metar ? ` data-metar="${item.metar}" data-runways="${runwaysText(item)}"` : " data-offline"}>`
  + `<th scope="row">${nameCell(item)} <small>${escape(item.city)}${item.note ? `. ${escape(item.note)}` : ""}</small></th>`
  + `<td data-label="Type">${item.type}</td><td data-label="ATIS">${atisCell(item)}</td>`
  + `<td data-label="${item.system || "AWOS"}">${item.frequency ? cellLines([[frequencyText(item.frequency), band(item.frequency)]]) : ""}</td>`
  + `<td data-label="Phone">${phonesCell(item)}</td>`
  + `<td class="aw-ask">${item.metar ? `<button data-weather>Weather</button>` : "<span>No METAR online</span>"}</td></tr>`;

/// The closest stations with their numbers, under a card and for Near me.
export const renderNearest = list => `<div class="scroll"><table class="aw-table aw-nearest"><thead><tr><th scope="col">Station</th><th scope="col">Distance</th><th scope="col">Tune</th><th scope="col">Call</th></tr></thead><tbody>${list.map(item =>
  `<tr><th scope="row"><a href="${stationURL(item)}">${nameCell(item)}</a><small>${escape(item.city)}</small></th><td data-label="Distance">${item.miles < 1 ? "under 1" : Math.round(item.miles)} NM</td>`
  + `<td data-label="Tune">${cellLines(tuned(item).filter(([, value]) => value >= 118 && value <= 137).map(([name, value, remark]) => [frequencyText(value), [name, remark].filter(Boolean).join(", ")]))}</td>`
  + `<td data-label="Call">${cellLines(called(item).map(([name, digits, remark]) => [phoneLink(digits), [name, remark].filter(Boolean).join(", ")]))}</td></tr>`).join("\n          ")}</tbody></table></div>`;

const table = (heads, rows) => `<div class="scroll"><table class="aw-table aw-stations"><thead><tr>${heads.map(head => `<th scope="col">${head}</th>`).join("")}</tr></thead><tbody>
          ${rows.join("\n          ")}
        </tbody></table></div>
        <p class="aw-empty" hidden></p>`;

const filters = (label, placeholder, more, count) => `<div class="aw-filters"><input type="search" aria-label="${label}" placeholder="${placeholder}" autocomplete="off">${more}</div>
        <p class="aw-count" role="status">${count}</p>`;

// MARK: Pages

const isOffline = ({ metar }) => !metar;
const byName = (a, b) => a.code.localeCompare(b.code);
export const plural = (count, one) => `${count.toLocaleString("en-US")} ${one}${count === 1 ? "" : "s"}`;
export const inState = (list, { codes }) => list.filter(({ state }) => codes.includes(state)).sort(byName);
export const withATISPhone = list => list.filter(({ atisPhones }) => atisPhones.length).sort(byName);

export const SAFETY = "Numbers and frequencies can change between FAA cycles: check the Chart Supplement and NOTAMs before you rely on one.";

/// The tool of the hub, with `example` already in it.
export const renderHub = example => `<form class="find" id="aw-search">
          <div><label for="aw-query">Airport code, name or city</label><input id="aw-query" type="search" placeholder="APA, KFDK, San Carlos" autocomplete="off" autocapitalize="characters" spellcheck="false"><div class="matches"></div></div>
          <button type="button" class="btn btn-ghost" id="aw-near">Near me</button>
        </form>
        <p class="aw-say" id="aw-say" role="status"></p>
        <div id="aw-list"></div>
        <div id="aw-result" tabindex="-1">${renderCard(example)}</div>
        <p class="aw-safe">${SAFETY}</p>`;

export function renderHubStates(list) {
  const link = state => {
    const own = inState(list, state), offline = own.filter(isOffline).length;
    return `<li><a href="${stateURL(state)}">${state.name}</a><small>${plural(own.length, "station")}${offline ? `, ${offline} with no METAR online` : ""}</small></li>`;
  };
  return `<ul class="aw-states">
          ${STATES.map(link).join("\n          ")}
        </ul>`;
}

export function renderHubTable(list) {
  const own = withATISPhone(list), states = STATES.filter(({ slug }) => own.some(item => stateOf(item).slug === slug));
  const select = `<select aria-label="State"><option value="">All states</option>${states.map(({ slug, name }) => `<option value="${slug}">${name}</option>`).join("")}</select>`;
  return `${filters("Filter airports", "Code, airport or city", select, `${own.length} of ${plural(own.length, "airport")}`)}
        ${table(["Airport", "City", "ATIS", "ATIS phone", "AWOS or ASOS phone"], own.map(renderRow))}`;
}

/// One sentence of a state's own numbers.
export function stateFacts(list, state) {
  const own = inState(list, state), phones = own.filter(({ phone, atisPhones }) => phone || atisPhones.length).length, offline = own.filter(isOffline).length;
  return `${plural(own.length, "station")}, ${phones === own.length ? "all" : phones} with a phone number. ${offline
    ? `${offline} ${offline === 1 ? "has" : "have"} no METAR online: ${offline === 1 ? "its" : "their"} weather is only on the phone or the radio.` : "Every one also sends a METAR online."}`;
}

export function renderState(list, state) {
  const own = inState(list, state), offline = own.some(isOffline);
  const toggle = offline ? `<button type="button" aria-pressed="false">No METAR online (${own.filter(isOffline).length})</button>` : "";
  return `${filters("Filter stations", "Code, airport or city", toggle, `${own.length} of ${plural(own.length, "station")}`)}
        ${table(["Station", "Type", "ATIS", "AWOS or ASOS", "Phone", "METAR"], own.map(renderStateRow))}`;
}

/// The six closest stations a pilot can call.
const nearbyStations = (list, item, distance) =>
  nearest(list.filter(other => other.code !== item.code && (other.phone || other.atisPhones.length)), item, 6, distance);

/// What the hub shows for a station: its card and the closest numbers.
export const renderStation = (list, item, distance) => `${renderCard(item)}
        <h3 class="aw-near">Weather by phone near ${item.code}</h3>
        ${renderNearest(nearbyStations(list, item, distance))}`;

/// What the hub shows for a state without a page.
export const renderHubState = (list, state) => `<h2>${state.name} AWOS and ASOS phone numbers</h2>
        <p class="aw-facts">${stateFacts(list, state)}</p>
        ${renderState(list, state)}`;

// MARK: Page code

const $ = id => document.getElementById(id);

/// Fills the weather box of a card or of an opened row.
async function loadWeather(box, { metar, runways = "" }) {
  if (!metar) return;
  box.innerHTML = "<p>Loading the last METAR…</p>";
  try { box.innerHTML = renderWeather(await lastMETAR(metar), parseRunways(runways)); }
  catch { box.innerHTML = "<p>The METAR did not load. Try again in a minute, or call or tune in.</p>"; }
}

const loadCard = card => loadWeather(card.querySelector(".aw-weather"), card.dataset);

async function copy(button) {
  const text = button.textContent;
  try { await navigator.clipboard.writeText(button.dataset.copy); button.textContent = "Copied"; } catch { button.textContent = "The browser did not allow copying"; }
  setTimeout(() => { button.textContent = text; }, 2000);
}

let stations;
const loadStations = () => stations ??= fetch("/tools/awos-asos-phone-numbers-data.json").then(response => {
  if (!response.ok) throw new Error(`${response.status} stations`);
  return response.json();
}).then(readStations).catch(error => { stations = undefined; throw error; });

async function startHub() {
  const input = $("aw-query"), result = $("aw-result"), say = text => { $("aw-say").textContent = text; };
  const { airportField, distance } = await import("./airport-route.js");
  const failed = "The station list did not load. Try again.", example = () => loadCard(result.querySelector(".aw-card"));

  async function show(item) {
    say("");
    $("aw-list").replaceChildren();
    result.innerHTML = renderStation(await loadStations(), item, distance);
    loadCard(result.querySelector(".aw-card"));
    history.replaceState(null, "", `?station=${item.code}`);
    document.title = `${item.code} weather phone number and frequency`;
  }

  function showState(list, state) {
    result.innerHTML = renderHubState(list, state);
    startTable(result);
    document.title = `${state.name} AWOS Phone Numbers and Frequencies`;
  }

  $("aw-near").onclick = () => {
    if (!navigator.geolocation) return say("This browser does not share a location. Type an airport code or city.");
    say("Finding your location…");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        $("aw-list").innerHTML = renderNearest(nearest(await loadStations(), { lat: coords.latitude, lon: coords.longitude }, 10, distance));
        say("The ten closest stations to you.");
      } catch { say(failed); }
    }, () => say("No location from the browser. Type an airport code or city."), { timeout: 15000, maximumAge: 300000 });
  };

  const pick = airportField(input, { onPick: show, onClear: () => say(""), next: result, load: loadStations, search: searchStations });
  $("aw-search").onsubmit = async event => {
    event.preventDefault();
    const [found] = searchStations(await loadStations().catch(() => []), input.value);
    if (found) pick(found);
  };

  const query = new URLSearchParams(location.search), asked = query.get("station"), state = STATES.find(({ slug }) => slug === query.get("state"));
  if (!asked && !state) return example();
  say("Loading the stations…");
  const list = await loadStations().catch(() => null), found = asked && list && searchStations(list, asked)[0];
  say(list ? "" : failed);
  if (found) return show(found);
  if (list && state) return showState(list, state);
  if (list) say(`No station found for ${asked.slice(0, 20)}. Try the code, name or city.`);
  example();
}

/// The table of `root` with its filters: words, a state, or only the stations without a METAR.
function startTable(root) {
  const find = selector => root.querySelector(selector);
  const table = find(".aw-stations"), rows = [...table.tBodies[0].rows], input = find(".aw-filters input"), state = find(".aw-filters select"), offline = find(".aw-filters button");
  const one = state ? "airport" : "station", isPressed = () => offline?.getAttribute("aria-pressed") === "true";
  const texts = new Map(rows.map(row => {
    const code = row.querySelector("b").textContent;
    return [row, ` ${indexWords([code.length === 4 ? code.slice(1) : "", row.dataset.faa ?? "", row.cells[0].textContent, row.cells[1].textContent].join(" ")).join(" ")}`];
  }));
  function filter() {
    root.querySelectorAll(".aw-open").forEach(close);
    const query = queryWords(input.value), only = isPressed();
    rows.forEach(row => { row.hidden = !query.every(word => texts.get(row).includes(` ${word}`)) || Boolean(state?.value) && row.dataset.state !== state.value || only && !("offline" in row.dataset); });
    const count = rows.filter(row => !row.hidden).length, empty = find(".aw-empty");
    find(".aw-count").textContent = `${count} of ${plural(rows.length, one)}`;
    empty.hidden = count > 0;
    empty.textContent = `No ${one} matches. ${only ? "Switch off “No METAR online”" : state?.value && query.length ? "Choose all states" : "Clear the text"} to see more.`;
  }
  function close(open) {
    open.previousElementSibling.querySelector("[data-weather]").setAttribute("aria-expanded", "false");
    open.remove();
  }
  function toggle(button) {
    const row = button.closest("tr"), next = row.nextElementSibling;
    if (next?.classList.contains("aw-open")) return close(next);
    const open = document.createElement("tr"), cell = open.insertCell(), weather = document.createElement("div");
    open.className = "aw-open";
    cell.colSpan = row.cells.length;
    weather.className = "aw-weather";
    cell.append(weather);
    cell.insertAdjacentHTML("beforeend", `<p><a href="${cardURL(row.id)}">${row.id} and the closest stations</a></p>`);
    row.after(open);
    button.setAttribute("aria-expanded", "true");
    loadWeather(weather, row.dataset);
  }
  input.oninput = filter;
  if (state) state.onchange = filter;
  if (offline) offline.onclick = () => { offline.setAttribute("aria-pressed", !isPressed()); filter(); };
  table.querySelectorAll("[data-weather]").forEach(button => { button.setAttribute("aria-expanded", "false"); button.onclick = () => toggle(button); });
  // The browser can bring back old choices after a reload.
  input.value = "";
  if (state) state.value = "";
  // A link to a station opens its weather.
  rows.find(row => row.id && `#${row.id}` === location.hash)?.querySelector("[data-weather]")?.click();
}

if (typeof document !== "undefined") {
  document.addEventListener("click", event => { const button = event.target.closest("[data-copy]"); if (button) copy(button); });
  if ($("aw-search")) startHub();
  document.querySelectorAll(".aw-wide:has(.aw-stations)").forEach(startTable);
}
