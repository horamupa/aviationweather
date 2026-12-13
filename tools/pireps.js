// Live map of pilot reports: the last 3 hours of PIREPs, each one decoded from its raw text.

import { airportBox } from "./airports.js";

// MARK: Feed

const HOUR = 3600000;

/// The CSV of the Iowa Environmental Mesonet: every report of the last 3 hours. Nothing about the visitor goes into the request.
export function feedURL(now) {
  const stamp = time => new Date(time).toISOString().slice(0, 16) + "Z";
  return `https://mesonet.agron.iastate.edu/cgi-bin/request/gis/pireps.py?fmt=csv&sts=${stamp(now - 3 * HOUR)}&ets=${stamp(now + HOUR / 6)}`;
}

/// Rows of the feed, newest first. It quotes nothing, so the last seven columns are counted from the end of the line.
/// The same report often comes twice, the second time with a "." or ";" at the end or without its last bracket.
export function parseFeed(csv) {
  const [head, ...lines] = csv.trim().split(/\r?\n/);
  if (head.startsWith("ERROR: no results")) return [];
  if (!head.startsWith("VALID,URGENT,AIRCRAFT,REPORT,")) throw new Error("not a PIREP feed");
  const rows = new Map();
  for (const line of lines) {
    const fields = line.split(","), valid = fields[0], degrees = text => text?.trim() ? Number(text) : NaN;
    const lat = degrees(fields.at(-2)), lon = degrees(fields.at(-1));
    const text = fields.slice(3, -7).join(",").trim(), time = Date.parse(valid.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/, "$1-$2-$3T$4:$5Z"));
    if (!text || Number.isNaN(time) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const id = `${valid} ${text.replace(/\s+/g, "").replace(/[^A-Z0-9]+$/, "")}`;
    if (!rows.has(id)) rows.set(id, { id, time, urgent: fields[1] === "T", text, lat, lon });
  }
  return [...rows.values()].sort((a, b) => b.time - a.time);
}

// MARK: Decoding

const TOP = 60000;
const COVER = { FEW: "few clouds", SCT: "scattered", BKN: "broken", OVC: "overcast" };
const WEATHER = {
  RA: "rain", SN: "snow", DZ: "drizzle", HZ: "haze", BR: "mist", FG: "fog", FU: "smoke", VA: "volcanic ash", TS: "thunderstorm", GR: "hail", PL: "ice pellets",
  SHRA: "rain showers", SHSN: "snow showers", TSRA: "thunderstorm with rain", FZRA: "freezing rain", FZDZ: "freezing drizzle", FZFG: "freezing fog", BLSN: "blowing snow",
};
const FREEZING = "[A-Z]*FZ(?:RA|DZ)[A-Z]*|FREEZING\\s(?:RAIN|DRIZZLE)", WAVE = "MTW|(?:(?:MTN|MOU?N?TAIN)\\s?)?WAVES?|MTN\\sWV";
const ICE = new RegExp(`RIME|\\bR[I]?ME?\\b|\\bMI?XE?D?\\b|\\bCLE?A?R\\b|\\bICE\\b|ICING|${FREEZING}`), BUMPS = /CHO?P|TURB|\bCAT\b|\bTB\b|\bMTN\b|\bMTW\b|WAVE/;

/// The groups of the raw text: { OV: "SAV", FL: "370", … }. The first one of a kind counts. "/SKC" and "/ZLC" are text, not groups.
function groups(text) {
  const marks = [...text.matchAll(/\/\s*(?:(OV|TM|TP|SK|WX|TA|WV|TB|IC|RM)(?![A-Z])|(FL))/g)], found = {};
  marks.forEach((mark, i) => {
    const key = mark[1] ?? mark[2], body = text.slice(mark.index + mark[0].length, marks[i + 1]?.index).trim();
    found[key] ||= body;
  });
  return found;
}

/// Altitudes of a layer in feet: "060-050", "BLW 170", "120 BLO", "SFC-020", "FL240". Three digits are hundreds of feet, anything else is not a level.
function layer([, below, belowAfter, above, aboveAfter, from, to, one]) {
  const feet = text => text === "SFC" ? 0 : text * 100;
  const under = below ?? belowAfter, over = above ?? aboveAfter;
  if (under) return { low: 0, high: feet(under), open: "below" };
  if (over) return { low: feet(over), high: TOP, open: "above" };
  const ends = from ? [feet(from), feet(to)] : [feet(one), feet(one)];
  return { low: Math.min(...ends), high: Math.max(...ends) };
}

const LEVEL = "(?<!\\d)(?:FL\\s?)?(\\d{3}|SFC)(?![\\d]|\\s?KT|\\s?FT)", PLAIN = LEVEL.replace("(\\d{3}|SFC)", "(\\d{3})");
const UNDER = "(?:BLO|BLW|BELOW)", OVER = "(?:ABV|ABOVE)";
const LAYER = `${UNDER}\\s*${PLAIN}|${PLAIN}\\s*(?:AND\\s)?${UNDER}(?!\\s*\\d)|${OVER}\\s*${PLAIN}|${PLAIN}\\s*(?:AND\\s)?${OVER}(?!\\s*\\d)|${LEVEL}\\s*(?:-|/|TO|THRU|AND)\\s*${LEVEL}|${PLAIN}`;
const STRENGTHS = [
  /^(?:NEG[A-Z]*|NIL|NONE|NO|SMOOTH|SMTH)$/, /^(?:TRACE|TRC|TR|T)$/, /^(?:LIGHT|LITE?|LGHT|LGT[A-Z]?|LT|-)$/, /^(?:MOD[A-Z]*|MDT|MDO)$/, /^(?:SEV[A-Z]*|SVR|HVY)$/, /^EXT[A-Z]*$/,
];
const STRENGTH = "\\b(?:NEG(?:ATIVE)?|NIL|NONE|NO|SMOOTH|SMTH|TRACE|TRC|TR|T(?=\\sRIME)|LIGHT|LITE?|LGHT|LGT[A-Z]?|LT|MOD(?:ERATE|E)?|MDT|MDO|SEV(?:ERE)?|SVR|HVY|EXTR?E?ME?)(?![A-Z])|(?<![A-Z0-9])-(?=\\s*(?:RI?ME|CHO?P|CLE?A?R|MI?X|TB|TURB|IC))";
const TOKEN = new RegExp(`(?<strength>${STRENGTH})|${LAYER}`, "g");
/// "065-055" or "DURC SFC-170": altitudes and nothing else.
const ONLY_LAYERS = new RegExp(`^(?:DUR[CD]|BTW?N|[\\s.,;])*(?:(?:${LAYER})[\\s.,;]*)+$`);

/// Turbulence or icing of a group: the strongest thing named and where it is. `strength` is 0 for "NEG" and 1 to 5 for trace to extreme,
/// `null` when the pilot named the hazard or its altitudes alone. A range counts by its strong end. `undefined` when the group says nothing.
function hazard(group, words, types) {
  const text = group.replace(/\bZ[A-Z]{2}[A-Z]*-?\d+/g, "");
  // "CONS LGT 080-220 MOD 220-260" is two phrases, each with its own layer; "LGT 300 NEG ABV 340" too.
  const phrases = [];
  for (const match of text.matchAll(TOKEN)) {
    const named = match.groups.strength, last = phrases.at(-1);
    if (!last || named && last.strengths.length && last.layers.length) phrases.push({ strengths: [], layers: [] });
    const phrase = phrases.at(-1);
    if (named) phrase.strengths.push(STRENGTHS.findIndex(pattern => pattern.test(named)));
    else phrase.layers.push(layer([0, ...match.slice(2)]));
  }
  const said = phrases.filter(({ strengths }) => strengths.length).map(({ strengths, layers }) => ({ strength: Math.max(...strengths), layers }));
  if (!said.length && !words.test(text) && !ONLY_LAYERS.test(text)) return undefined;
  const strength = said.length ? Math.max(...said.map(phrase => phrase.strength)) : null;
  return {
    strength, type: types.find(([pattern]) => pattern.test(text))?.[1],
    layers: said.length ? said.filter(phrase => phrase.strength === strength).flatMap(({ layers }) => layers) : phrases.flatMap(({ layers }) => layers),
    /// Every layer with the hazard in it, the weaker ones too: the altitude filter looks here.
    allLayers: said.length ? said.filter(phrase => phrase.strength > 0 || !strength).flatMap(({ layers }) => layers) : phrases.flatMap(({ layers }) => layers),
  };
}

/// The hazard of a report out of all the places that name it: the strongest one. `at` is the layer of the aircraft.
function strongest(hazards, at) {
  const said = hazards.filter(Boolean), present = said.filter(({ strength }) => strength !== 0), kept = present.length ? present : said;
  if (!kept.length) return undefined;
  const force = ({ strength }) => strength ?? 0.5, top = kept.reduce((best, next) => force(next) > force(best) ? next : best);
  const types = [top, ...kept].map(({ type }) => type).filter(Boolean);
  return {
    ...top, type: types.find(type => type.startsWith("freezing")) ?? types[0],
    allLayers: [...kept.flatMap(({ allLayers }) => allLayers), ...top.layers.length ? [] : [at]],
  };
}

/// "LIGHT RIME" or "MOD CHOP 120-070" out of the remarks: some pilots report the hazard only there. `isBare` finds the noun without a strength too.
const remarked = (text, noun, isBare = false) => text.match(new RegExp(`(?:(?:${STRENGTH}|\\b(?:OCNL|CONS))[\\s/-]*(?:TO\\s)?)${isBare ? "*" : "+"}\\b(?:${noun})\\b(?:\\s+(?:(?:SFC|\\d{3})\\s?-\\s?(?:SFC|\\d{3})|${UNDER}\\s+\\d{3}|${OVER}\\s+\\d{3})(?!\\d|\\s?(?:FT|KT|FPM)))?`, "g")) ?? [];

const POINTS = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");

/// "15 nm S of KSYR" for KSYR180015, "over SAV" for SAV, anything else as the pilot gave it.
function place(text, station) {
  if (!text || /^(?:UN?KN|DUR[CD]$)/.test(text)) return "";
  const [, ident = station, bearing, distance] = text.match(/^((?=\d*[A-Z])[A-Z0-9]{2,5})?\s*(\d{3})\s?(\d{3})$/) ?? [];
  if (ident && bearing <= 360) return Number(distance) ? `${Number(distance)} nm ${POINTS[Math.round(bearing / 22.5) % 16]} of ${ident}` : `over ${ident}`;
  return /^(?=.*[A-Z])[A-Z0-9]{3,5}$/.test(text) ? `over ${text}` : text;
}

/// "overcast 3,800 ft, tops 8,000 ft" for OVC038-TOP080. A sky the patterns do not cover in full stays as the pilot wrote it.
function sky(text) {
  if (!text || /^(?:UN?KN?|NA)$/.test(text)) return "";
  const part = /\s*(?:(SKC|CLR)|(?:(\d{3})\s*)?(FEW|SCT|BKN|OVC)\s*(\d{3}|UNKN)?(?:\s*-?\s*TOPS?\s*(\d{3}|UNKN)|\s*-\s*(\d{3}))?|B(?:ASES?)?\s*(\d{3})|T(?:OPS?)?\s*(\d{3}))(?![A-Z0-9])[\s,/-]*/y, parts = [];
  while (part.lastIndex < text.length) {
    const match = part.exec(text);
    if (!match) return text;
    const [, clear, before, cover, after, tops, through, base, top] = match, height = level => level && level !== "UNKN" ? feetText(level * 100) : "";
    // 085OVC120 is a base and a top around the cover.
    const bottom = before ?? after, roof = tops ?? through ?? (before ? after : undefined);
    if (clear) parts.push("clear");
    else if (cover) parts.push([COVER[cover], height(bottom)].filter(Boolean).join(" "), height(roof) && `tops ${height(roof)}`);
    else parts.push(base ? `bases ${height(base)}` : `tops ${height(top)}`);
  }
  return parts.filter(Boolean).join(", ");
}

/// "visibility 4 miles, light rain" for FV04SM -RA; what is not a known code stays as the pilot wrote it.
function weather(text) {
  if (!text || /^(?:UN?KN?|NA)$/.test(text)) return "";
  const seen = text.match(/(?<![\d/.])(?:FV\s?|VIS\s)?(\d{1,3}(?:\.\d)?)\s*SM\b/);
  const rest = text.replace(seen?.[0] ?? "", " ").trim().split(/\s+/).filter(Boolean);
  const words = rest.map(code => {
    const [, sign, known] = code.match(/^([-+]?)([A-Z]+)$/) ?? [];
    return WEATHER[known] && ({ "-": "light ", "+": "heavy " }[sign] ?? "") + WEATHER[known];
  });
  const miles = Number(seen?.[1]);
  return [
    seen && (miles === 99 ? "visibility unrestricted" : `visibility ${miles} ${miles === 1 ? "mile" : "miles"}`),
    words.every(Boolean) ? words.join(", ") : rest.join(" "),
  ].filter(Boolean).join(", ");
}

const SHEAR = /LLWS|\bWS\b|(?:WIND|WND)\s?SHE?A?R/;

/// One row of `parseFeed` in plain values. Everything comes from the raw text: the feed's own ICING and TURBULENCE columns miss what sits in the wrong group.
export function decode(row) {
  const { OV, FL = "", TP = "", SK, WX, TA = "", WV = "", TB, IC, RM = "" } = groups(row.text), station = row.text.match(/^([A-Z0-9]{3,4}) U?UA\b/)?.[1];
  // "/IC SEV CHOP" is turbulence and "/TB LGT RIME" is icing, whatever the group says.
  const isChop = text => /CHO?P|TURB/.test(text ?? "") && !/RIME|RME|ICING/.test(text), isRime = text => /RIME|\bRME\b|ICING|FZRA|FZDZ/.test(text ?? "") && !BUMPS.test(text);
  // "-FZRA 030-020 THEN -SN 020-SFC" is two reports: the snow has no part in the icing.
  const parts = texts => texts.filter(Boolean).flatMap(text => text.split(/\bTHEN\b/));
  // The remarks count when the groups say nothing: "/TB NEG/RM LGT TURB AT FL210" is about another level.
  const read = (groups, remarks, hazardOf) => { const said = parts(groups).map(hazardOf).filter(Boolean); return said.length ? said : remarks.map(hazardOf); };
  const turbulence = text => hazard(text, BUMPS, [[/CHO?P/, "chop"], [/\bCAT\b/, "clear air"], [/MTN|MTW|WAVE/, "mountain wave"]]);
  const icing = text => hazard(text, ICE, [[/FZRA|FREEZING\sRAIN/, "freezing rain"], [/FZDZ|FREEZING\sDRIZZLE/, "freezing drizzle"], [/MI?X/, "mixed"], [/RIME|\bRI?ME?\b/, "rime"], [/CLE?A?R/, "clear"]]);
  const bumps = read([!isRime(TB) && TB, isChop(IC) && IC, isChop(SK) && SK, isChop(WX) && WX, isChop(WV) && WV], remarked(RM, "CHO?P|TURB(?:ULENCE)?|TB"), turbulence);
  // "NEG MTW" says nothing about turbulence.
  const waves = remarked(RM, WAVE, true).map(turbulence).filter(({ strength }) => strength !== 0);
  const ice = read([!isChop(IC) && IC, isRime(TB) && TB], remarked(RM, "(?:MIX(?:ED)?\\s)?ICE|ICING|RI?ME"), icing);
  // In the weather and the remarks "LGT FZRA" is the strength of the rain, not of the ice.
  const freezing = [WX ?? "", RM].flatMap(text => remarked(text, FREEZING, true)).map(icing).filter(({ strength }) => strength !== 0).map(hazard => ({ ...hazard, strength: null }));
  const [, hundreds] = FL.match(/^(\d{3})(?!\d)/) ?? [], [, minus, degrees] = TA.match(/^(M|-|MINUS\s)?\+?\s*(\d{1,2})(?:\s?C)?$/) ?? [];
  const [, from, speed, gust] = WV.match(/^(\d{3})(\d{2,3})(?:G(\d{2,3}))?\s*(?:KTS?)?$/) ?? [];
  const aircraft = TP.split(/[\s/]/)[0];
  /// Feet, `null` when the pilot gave none: "FL30" could be 3,000 ft or FL300, so it is none too.
  const altitude = /^SFC/.test(FL) ? 0 : hundreds * 100 <= TOP ? hundreds * 100 : null;
  // Without any altitude a hazard is in every band: a strong one must not vanish because the pilot left the level out.
  const at = altitude === null ? { low: 0, high: Infinity } : { low: altitude, high: altitude };
  return {
    ...row,
    urgent: row.urgent || /\bUUA\b/.test(row.text),
    altitude,
    turbulence: strongest([...bumps, ...waves], at),
    icing: strongest([...ice, ...freezing], at),
    shear: SHEAR.test(row.text.replace(/\b(?:NEG[A-Z]*|NO|NIL)\s+(?:LLWS|WS|WIND\s?SHEAR)/g, "")),
    place: place(OV, station),
    aircraft: /^UN?KN?/.test(aircraft) ? "" : aircraft,
    sky: isChop(SK) ? "" : sky(SK), weather: isChop(WX) ? "" : weather(WX),
    temperature: degrees === undefined ? null : Number(degrees) * (minus ? -1 : 1),
    wind: from <= 360 ? `${from}° at ${Number(speed)} kt${gust ? `, gusts ${Number(gust)}` : ""}` : "",
    remark: RM,
  };
}

// MARK: Filters and order

export const BANDS = {
  any: { low: 0, high: Infinity }, low: { low: 0, high: 9999 }, middle: { low: 10000, high: 18000 }, high: { low: 18001, high: Infinity },
};
const own = (report, kind) => kind === "icing" ? report.icing : report.turbulence;

/// `kind` is "all", "turbulence" or "icing", `band` a key of BANDS. "No icing" is a report about icing too.
export function matches(report, { kind, band }) {
  const { low, high } = BANDS[band], aircraft = report.altitude === null ? [] : [{ low: report.altitude, high: report.altitude }];
  const isIn = levels => !levels.length || levels.some(level => level.low <= high && level.high >= low);
  const isHazardIn = ({ allLayers }) => isIn(allLayers);
  if (kind !== "all") return Boolean(own(report, kind)) && isHazardIn(own(report, kind));
  const about = [report.turbulence, report.icing].filter(Boolean), present = about.filter(({ strength }) => strength !== 0);
  return aircraft.length > 0 && isIn(aircraft) || (present.length ? present : about).some(isHazardIn) || !about.length && isIn(aircraft);
}

/// What a report is about: "shear", "turbulence", "icing", "urgent" for an urgent report of anything else or "plain", and how strong. With a filter on, only the filter's own hazard counts.
export function face(report, kind = "all") {
  const force = hazard => hazard && hazard.strength !== 0 ? hazard.strength ?? 1 : 0;
  const bumps = kind === "icing" ? 0 : force(report.turbulence), ice = kind === "turbulence" ? 0 : force(report.icing), strength = Math.max(bumps, ice);
  const about = kind === "all" && report.shear ? "shear" : !strength ? (report.urgent ? "urgent" : "plain") : ice > bumps ? "icing" : "turbulence";
  const tone = report.urgent || strength >= 4 ? "severe" : strength === 3 ? "moderate" : about === "plain" ? "plain" : "light";
  return { about, strength, tone };
}

/// The list: urgent and severe first, then the newest.
export const ranked = (reports, kind = "all") =>
  [...reports].sort((a, b) => (face(b, kind).tone === "severe") - (face(a, kind).tone === "severe") || b.time - a.time);

/// Markers: one for each cell of the screen, with all the reports in it. The order is the app's: urgent or severe, anything but a plain report,
/// one below 18,000 ft, the strongest, the newest. `project` gives pixels. The last marker is the most important one, drawn on top.
export function thinned(reports, project, kind = "all") {
  const CELL = 36, cells = new Map();
  for (const report of reports) {
    const { x, y } = project(report), { about, strength, tone } = face(report, kind);
    const low = Math.min(report.altitude ?? Infinity, ...[report.turbulence, report.icing].flatMap(hazard => hazard?.layers ?? []).map(level => level.low));
    const key = `${Math.floor(x / CELL)} ${Math.floor(y / CELL)}`, rank = [tone === "severe", about !== "plain", low === Infinity || low < 18000, strength, report.time];
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push({ report, x, y, rank });
  }
  const byRank = (a, b) => { const i = a.rank.findIndex((value, i) => value !== b.rank[i]); return i < 0 ? 0 : b.rank[i] - a.rank[i]; };
  const groups = [...cells.values()].map(cell => cell.sort(byRank)).sort((a, b) => byRank(a[0], b[0])), kept = [];
  for (const group of groups) {
    // Two markers on both sides of a cell's edge would lie on each other: the less important one joins the other.
    const under = kept.find(([{ x, y }]) => Math.hypot(x - group[0].x, y - group[0].y) < CELL * 0.6);
    if (under) under.push(...group); else kept.push(group);
  }
  return kept.reverse().map(cell => ({ lead: cell[0].report, x: cell[0].x, y: cell[0].y, reports: cell.map(({ report }) => report) }));
}

// MARK: Words

const feetText = feet => `${String(feet).replace(/\B(?=(\d{3})+$)/g, ",")} ft`;
const altitudeText = feet => feet === 0 ? "surface" : feetText(feet);

function layerText({ low, high, open }) {
  if (open) return `${open} ${feetText(open === "below" ? high : low)}`;
  if (low === high) return altitudeText(low);
  return low === 0 ? `surface to ${feetText(high)}` : `${feetText(low).slice(0, -3)}–${feetText(high)}`;
}

export function ageText(time, now) {
  const minutes = Math.max(0, Math.round((now - time) / 60000)), hours = Math.floor(minutes / 60);
  return !minutes ? "just now" : !hours ? `${minutes} min ago` : `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ""} ago`;
}

const SIZES = ["No", "Trace", "Light", "Moderate", "Severe", "Extreme"];

function hazardText(name, { strength, type }) {
  if (strength === null) return type === "mountain wave" ? "Mountain wave" : `${name[0].toUpperCase()}${name.slice(1)}${type ? `, ${type}` : ""}, strength unclear`;
  return `${SIZES[strength]} ${name}${type && strength ? `, ${type}` : ""}`;
}

const capital = text => text && text[0].toUpperCase() + text.slice(1);

/// A report in words: `title` "Moderate turbulence, chop", `detail` "37,000 ft · 12 min ago · B738 · over SAV", `facts` the rest of it.
export function sentence(report, now, kind = "all") {
  const about = [{ name: "turbulence", hazard: report.turbulence }, { name: "icing", hazard: report.icing }].filter(({ hazard }) => hazard)
    .sort((a, b) => (b.name === kind) - (a.name === kind) || (b.hazard.strength ?? 1) - (a.hazard.strength ?? 1));
  const present = about.filter(({ hazard }) => hazard.strength !== 0), absent = about.filter(({ hazard }) => hazard.strength === 0);
  const asked = about.filter(({ name }) => name === kind), named = asked[0]?.hazard.strength === 0 ? asked : present.length ? present : absent;
  const title = [
    report.shear && kind === "all" && "Wind shear",
    named === absent && absent.length > 1 ? "No turbulence, no icing" : named.map(({ name, hazard }) => hazardText(name, hazard)).join(" · "),
  ].filter(Boolean).join(" · ") || (report.sky ? "Cloud report" : report.weather ? "Weather report" : `Pilot report${report.remark ? `: ${report.remark}` : ""}`);
  const levels = ({ hazard }) => hazard.layers.map(layerText).join(", "), level = named[0] ? levels(named[0]) : "";
  return {
    title,
    detail: [
      capital(level) || (report.altitude === null ? "Altitude not given" : capital(altitudeText(report.altitude))),
      ageText(report.time, now), report.aircraft, report.place,
    ].filter(Boolean).join(" · "),
    facts: [
      level && report.altitude !== null && level !== altitudeText(report.altitude) && `Aircraft at ${altitudeText(report.altitude)}`,
      report.shear && kind !== "all" && "Wind shear",
      ...about.filter(item => item !== named[0]).map(item => {
        const isNamed = named.includes(item), where = levels(item);
        return isNamed ? where && where !== level && `${capital(item.name)}: ${where}` : hazardText(item.name, item.hazard) + (where && `: ${where}`);
      }),
      report.sky && `Clouds: ${report.sky}`, capital(report.weather),
      report.temperature !== null && `Temperature ${String(report.temperature).replace("-", "−")} °C`, report.wind && `Wind ${report.wind}`,
    ].filter(Boolean),
  };
}

// MARK: Map

/// Web Mercator in units of the world's width: x and y go from 0 to 1, north is up.
export const project = (lat, lon) => {
  const sin = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180);
  return { x: lon / 360 + 0.5, y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI) };
};

const $ = id => document.getElementById(id);
const SVG = "http://www.w3.org/2000/svg", MINUTE = 60000, REFRESH = 5 * MINUTE, PAGE = 30;
/// The 48 states: south-west and north-east corners.
const STATES = { from: project(24.4, -125), to: project(49.6, -66.7) };
/// One nautical mile at a latitude, in the units of `project`.
const mile = lat => 1 / (21600 * Math.cos(lat * Math.PI / 180));
/// Scale, in pixels for the whole world, from which the markers carry their level.
const LABELS_FROM = 14000;

/// `view` is the one state of the map: its centre in the units of `project` and its scale in pixels for the whole world.
/// `isFirstView` while nobody has moved it, so it can fit the 48 states again when the window changes. `picked` holds the ids in the open panel, the chosen one first.
let view = { x: 0.5, y: 0.5, scale: 1 }, size = { width: 0, height: 0 }, isFirstView = true;
let reports = [], loadedAt = null, isLoading = false, hasFailed = false;
let kind = "all", band = "any", field, picked = [], limit = PAGE;
let cities = [], markers = [], found = [];

function svg(tag, attributes, ...children) {
  const element = document.createElementNS(SVG, tag);
  Object.entries(attributes).forEach(attribute => element.setAttribute(...attribute));
  element.append(...children);
  return element;
}

function html(tag, className, ...children) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
}

/// Pixels on the map, on the copy of the world nearest to the centre.
function screen({ x, y }) {
  const across = ((x - view.x + 1.5) % 1 + 1) % 1 - 0.5;
  return { x: size.width / 2 + across * view.scale, y: size.height / 2 + (y - view.y) * view.scale };
}

/// Between the whole world and 50 nm across.
const inRange = scale => Math.max(size.width, size.height, Math.min(Math.min(size.width, size.height) / (50 * mile(45)), scale));

/// The map follows at once, the list when the movement stops.
function setView(next) {
  const scale = inRange(next.scale), half = size.height / 2 / scale;
  view = { x: (next.x % 1 + 1) % 1, y: Math.max(half, Math.min(1 - half, next.y)), scale };
  draw();
  clearTimeout(setView.timer);
  setView.timer = setTimeout(renderList, 120);
}

/// Zooms around a point of the map, its centre by default.
function zoom(factor, { x, y } = { x: size.width / 2, y: size.height / 2 }) {
  const scale = inRange(view.scale * factor), shift = 1 / view.scale - 1 / scale;
  isFirstView = false;
  setView({ x: view.x + (x - size.width / 2) * shift, y: view.y + (y - size.height / 2) * shift, scale });
}

function showStates() {
  const { from, to } = STATES, width = to.x - from.x, height = from.y - to.y;
  isFirstView = true;
  setView({ x: from.x + width / 2, y: to.y + height / 2, scale: 0.96 * Math.min(size.width / width, size.height / height) });
}

/// About 150 nm around an airport.
function showAirport(airport) {
  field = airport;
  isFirstView = false;
  setView({ ...project(airport.lat, airport.lon), scale: Math.min(size.width, size.height) / (300 * mile(airport.lat)) });
}

function glyph(report) {
  const { about, tone } = face(report, kind);
  return svg("g", { class: `mark ${tone}` }, svg("circle", { r: tone === "severe" ? 14 : 11 }), svg("use", { href: `#glyph-${about}`, ...tone === "severe" && { transform: "scale(1.25)" } }));
}

function draw() {
  const { width, height } = size;
  $("land").setAttribute("transform", `translate(${width / 2 - view.x * view.scale} ${height / 2 - view.y * view.scale}) scale(${view.scale})`);
  // The copies of the world beyond the 180° meridian, only when one is in view.
  $("west").style.display = view.x * view.scale < width / 2 ? "" : "none";
  $("east").style.display = (1 - view.x) * view.scale < width / 2 ? "" : "none";

  const isOnMap = ({ x, y }, margin) => x > -margin && y > -margin && x < width + margin && y < height + margin;
  // Cells are counted from the corner of the world, not of the screen: the markers stay the same while the map moves.
  const onMap = found.filter(report => isOnMap(screen(report.at), 14));
  markers = thinned(onMap, ({ at }) => ({ x: at.x * view.scale, y: at.y * view.scale }), kind).map(marker => {
    const isPicked = marker.reports.some(({ id }) => id === picked[0]), lead = isPicked ? marker.reports.find(({ id }) => id === picked[0]) : marker.lead;
    return { ...marker, lead, isPicked, at: screen(lead.at) };
  }).sort((a, b) => a.isPicked - b.isPicked);
  $("marks").replaceChildren(...markers.map(({ lead, isPicked, at }) => {
    const mark = glyph(lead);
    mark.setAttribute("transform", `translate(${at.x} ${at.y})`);
    if (isPicked) mark.append(svg("circle", { class: "ring", r: 19 }));
    if (view.scale >= LABELS_FROM && lead.altitude) mark.append(svg("text", { y: face(lead, kind).tone === "severe" ? 26 : 23 }, `FL${String(lead.altitude / 100).padStart(3, "0")}`));
    return mark;
  }));

  // An airport gives way to the markers and to the airports before it.
  const placed = [], isFree = ({ x, y }) => placed.every(city => Math.abs(city.x - x) > 56 || Math.abs(city.y - y) > 26)
    && markers.every(({ at }) => Math.abs(at.x - x) > 26 || Math.abs(at.y - y + 5) > 20);
  for (const { code, at } of cities) {
    const point = screen(at);
    if (!field?.codes.includes(code) && isOnMap(point, 0) && isFree(point)) placed.push({ ...point, code });
  }
  $("cities").replaceChildren(...placed.map(({ x, y, code }) => svg("g", { transform: `translate(${x} ${y})` }, svg("circle", { r: 2 }), svg("text", { y: -6 }, code))));

  $("home").replaceChildren();
  if (field) {
    const { x, y } = screen(project(field.lat, field.lon));
    $("home").replaceChildren(svg("rect", { x: x - 5, y: y - 5, width: 10, height: 10 }), svg("text", { x, y: y - 11 }, field.codes[0]));
  }
}

const badge = report => report.urgent ? [html("b", "urgent", "Urgent")] : [];

function renderList() {
  const now = Date.now(), onMap = ranked(found.filter(report => {
    const { x, y } = screen(report.at);
    return x >= 0 && y >= 0 && x <= size.width && y <= size.height;
  }), kind);
  const time = loadedAt && `${new Date(loadedAt).toISOString().slice(11, 16)}Z`;
  // Before the first reports the state stands on the map: an empty map alone reads as "no reports".
  $("first").hidden = Boolean(loadedAt);
  $("first-text").textContent = hasFailed && !isLoading ? "Pilot reports did not load." : "Loading pilot reports…";
  $("first-retry").hidden = !hasFailed || isLoading;
  $("status").textContent = !loadedAt ? "" : `${onMap.length} ${onMap.length === 1 ? "report" : "reports"} on the map · ${hasFailed ? `the update failed, these are from ${time}` : `updated ${time}`}`;
  $("retry").hidden = !loadedAt || !hasFailed;
  $("empty-text").textContent = `No pilot reports here in the last 3 hours${kind === "all" && band === "any" ? "" : " with these filters"}.`;
  $("empty").hidden = !loadedAt || onMap.length > 0;

  // The list is built again every minute for the ages, so the focus goes back to the row that had it.
  const focused = $("list").contains(document.activeElement) ? document.activeElement.dataset.id : null;
  $("list").replaceChildren(...onMap.slice(0, limit).map(report => {
    const { title, detail } = sentence(report, now, kind), button = html("button", "", svg("svg", { viewBox: "-15 -15 30 30", "aria-hidden": "true" }, glyph(report)),
      html("span", "", html("strong", "", ...badge(report), title), html("small", "", detail)));
    button.type = "button";
    button.dataset.id = report.id;
    button.setAttribute("aria-pressed", report.id === picked[0]);
    button.onclick = () => pick(report, markers.find(marker => marker.reports.includes(report))?.reports);
    return html("li", "", button);
  }));
  if (focused) [...$("list").querySelectorAll("button")].find(button => button.dataset.id === focused)?.focus({ preventScroll: true });
  $("more").hidden = onMap.length <= limit;
  renderPanel(now);
}

function renderPanel(now) {
  const open = picked.map(id => found.find(report => report.id === id)).filter(Boolean);
  $("panel").hidden = !open.length;
  $("panel-title").textContent = open.length === 1 ? "Pilot report" : `${open.length} pilot reports here`;
  $("reports").replaceChildren(...open.map(report => {
    const { title, detail, facts } = sentence(report, now, kind);
    return html("article", "", html("h3", "", ...badge(report), title), html("p", "", detail), ...facts.length ? [html("p", "", facts.join(". ") + ".")] : [], html("p", "raw-report", report.text));
  }));
}

/// Opens a report together with the others under its marker.
function pick(report, others = []) {
  picked = [report, ...others.filter(other => other !== report)].map(({ id }) => id);
  draw();
  renderList();
  $("reports").scrollTop = 0;
  $("panel").scrollIntoView({ block: "nearest" });
}

function closePanel() {
  picked = [];
  draw();
  renderList();
}

/// After new reports or a new filter.
function refilter() {
  found = reports.filter(report => matches(report, { kind, band }));
  for (const button of $("kind").children) button.setAttribute("aria-pressed", button.value === kind);
  $("band").value = band;
  draw();
  renderList();
}

async function load() {
  if (isLoading) return;
  isLoading = true;
  $("retry").disabled = true;
  if (!loadedAt) renderList();
  try {
    const response = await fetch(feedURL(Date.now()), { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`${response.status} pireps`);
    reports = parseFeed(await response.text()).map(row => ({ ...decode(row), at: project(row.lat, row.lon) }));
    loadedAt = Date.now();
    hasFailed = false;
  } catch { hasFailed = true; }
  isLoading = false;
  $("retry").disabled = false;
  refilter();
}

/// The outlines are in hundredths of a degree: an arc is its first point and then the steps, a shape is rings of arcs, `~i` is arc i backwards.
async function loadLand() {
  const response = await fetch("/tools/pireps-map.json");
  if (!response.ok) throw new Error(`${response.status} pireps-map.json`);
  const { arcs, shapes, airports } = await response.json();
  const lines = arcs.map(arc => {
    let x = 0, y = 0;
    return Array.from({ length: arc.length / 2 }, (_, i) => {
      const point = project((y += arc[2 * i + 1]) / 100, (x += arc[2 * i]) / 100);
      return `${point.x.toFixed(7)} ${point.y.toFixed(7)}`;
    });
  });
  const ring = indexes => `M${indexes.flatMap(i => i < 0 ? [...lines[~i]].reverse() : lines[i]).join("L")}Z`;
  $("world").replaceChildren(...shapes.map(shape => svg("path", { class: "land", d: shape.map(ring).join("") })));
  cities = airports.map(airport => ({ code: airport[0], at: project(airport[1], airport[2]) }));
  draw();
}

/// Drag, pinch, double click and Ctrl or ⌘ with the wheel. The plain wheel scrolls the page. A tap opens the marker next to it.
function wireMap(map) {
  const fingers = new Map();
  let moved = 0;
  const at = event => { const box = map.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };
  const middle = () => {
    const all = [...fingers.values()], mean = axis => all.reduce((sum, point) => sum + axis(point), 0) / all.length;
    return { x: mean(point => point.x), y: mean(point => point.y) };
  };
  const spread = () => { const all = [...fingers.values()]; return all.length > 1 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0; };
  map.onpointerdown = event => {
    if (event.button) return;
    if (!fingers.size) moved = 0;
    fingers.set(event.pointerId, at(event));
    map.setPointerCapture(event.pointerId);
  };
  map.onpointermove = event => {
    if (!fingers.has(event.pointerId)) return;
    const from = middle(), wide = spread();
    fingers.set(event.pointerId, at(event));
    const to = middle();
    moved += Math.hypot(to.x - from.x, to.y - from.y) + Math.abs(spread() - wide);
    // A finger is never quite still: the first pixels of a tap do not move the map.
    if (moved < 6) return;
    isFirstView = false;
    setView({ ...view, x: view.x - (to.x - from.x) / view.scale, y: view.y - (to.y - from.y) / view.scale });
    if (wide) zoom(spread() / wide, to);
  };
  map.onpointerup = event => {
    if (!fingers.delete(event.pointerId) || fingers.size || moved >= 6) return;
    const tap = at(event), distance = marker => Math.hypot(marker.at.x - tap.x, marker.at.y - tap.y);
    const nearest = markers.reduce((best, marker) => !best || distance(marker) <= distance(best) ? marker : best, null);
    if (nearest && distance(nearest) <= 22) pick(nearest.lead, nearest.reports);
  };
  map.onpointercancel = event => { fingers.delete(event.pointerId); moved = Infinity; };
  map.ondblclick = event => zoom(2, at(event));
  map.addEventListener("wheel", event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    // A pinch on a trackpad comes as many small steps, a notch of a mouse as one big one.
    zoom(Math.exp(-Math.max(-60, Math.min(60, event.deltaY * (event.deltaMode ? 20 : 1))) / 100), at(event));
  }, { passive: false });
}

/// Once a minute and on coming back to the tab: the ages, and new reports every 5 minutes.
function tick() {
  if (document.hidden) return;
  if (!loadedAt || Date.now() - loadedAt >= REFRESH) load();
  else renderList();
}

async function start() {
  const map = $("map");
  new ResizeObserver(([{ contentRect: { width, height } }]) => {
    size = { width, height };
    if (isFirstView) showStates(); else setView(view);
  }).observe(map);
  const box = map.getBoundingClientRect();
  size = { width: box.width, height: box.height };
  showStates();
  wireMap(map);
  $("zoom-in").onclick = () => zoom(2);
  $("zoom-out").onclick = () => zoom(0.5);
  $("kind").onclick = event => { if (event.target.value) { kind = event.target.value; limit = PAGE; refilter(); } };
  $("band").onchange = () => { band = $("band").value; limit = PAGE; refilter(); };
  $("more").onclick = () => { limit += PAGE; renderList(); };
  $("close").onclick = closePanel;
  $("retry").onclick = $("first-retry").onclick = load;
  $("all").onclick = () => {
    kind = "all";
    band = "any";
    field = undefined;
    picked = [];
    limit = PAGE;
    history.replaceState(null, "", location.pathname);
    showStates();
    refilter();
  };
  document.addEventListener("visibilitychange", tick);
  setInterval(tick, MINUTE);
  load();
  loadLand().catch(() => { /* the markers and the list work without the outlines */ });
  const airport = await airportBox(airport => {
    picked = [];
    limit = PAGE;
    showAirport(airport);
    map.scrollIntoView({ block: "nearest" });
  });
  if (airport) showAirport(airport);
}

if (typeof document !== "undefined") start();
