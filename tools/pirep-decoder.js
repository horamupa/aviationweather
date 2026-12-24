// PIREP decoder: a raw pilot report (UA or UUA) read group by group in plain words.
// Pure functions first, so node can import them; the page code runs only where the #pd-input box exists.
// Meanings follow the AWC PIREP help page (aviationweather.gov/help/pirep/) and AIM 7-1-18 to 7-1-21.

import { weatherText } from "./metar-codes.js";

// MARK: Words

const COVER = { FEW: "few clouds", SCT: "scattered", BKN: "broken", OVC: "overcast" };
const POINTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const DIRECTIONS = {
  N: "north", NNE: "north-northeast", NE: "northeast", ENE: "east-northeast", E: "east", ESE: "east-southeast", SE: "southeast", SSE: "south-southeast",
  S: "south", SSW: "south-southwest", SW: "southwest", WSW: "west-southwest", W: "west", WNW: "west-northwest", NW: "northwest", NNW: "north-northwest",
  NORTH: "north", SOUTH: "south", EAST: "east", WEST: "west", NORTHEAST: "northeast", NORTHWEST: "northwest", SOUTHEAST: "southeast", SOUTHWEST: "southwest",
};
/** The air route traffic control centers the Iowa Environmental Mesonet lists; a report often ends with one, as in "/ZLC". */
const CENTERS = {
  ZAB: "Albuquerque", ZAN: "Anchorage", ZAU: "Chicago", ZBW: "Boston", ZDC: "Washington", ZDV: "Denver", ZFW: "Fort Worth", ZHU: "Houston",
  ZID: "Indianapolis", ZJX: "Jacksonville", ZKC: "Kansas City", ZLA: "Los Angeles", ZLC: "Salt Lake City", ZMA: "Miami", ZME: "Memphis",
  ZMP: "Minneapolis", ZNY: "New York", ZOA: "Oakland", ZOB: "Cleveland", ZSE: "Seattle", ZTL: "Atlanta",
};
const GROUPS = { OV: "Location", TM: "Time", FL: "Altitude", TP: "Aircraft", SK: "Sky", WX: "Weather", TA: "Temperature", WV: "Wind", TB: "Turbulence", IC: "Icing", RM: "Remarks" };
const UNKNOWN = /^(?:UNKN?|UNKWN|UNKNOWN|N\/?A)$/;
const NOT_READ = "Not read: check this group in the raw report";

const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/** Three digits in hundreds of feet, as the AWC help page gives them: 095 → "9,500 ft", 210 → "FL210", SFC → "the surface". */
export function altitude(digits) {
  if (digits === "SFC" || Number(digits) === 0) return "the surface";
  const n = Number(digits);
  return n >= 180 ? `FL${digits}` : `${thousands(n * 100)} ft`;
}

// MARK: Groups

const IDENT = "(?=[A-Z0-9]*[A-Z])[A-Z0-9]{2,5}";
const DIRECTION = Object.keys(DIRECTIONS).sort((a, b) => b.length - a.length).join("|");
const RADIAL = new RegExp(`^(${IDENT})?\\s?(\\d{3})(?:\\s?\\/\\s?(\\d{1,3})|(\\d{3}))$`);
const OFFSET = new RegExp(`^(?:(\\d{1,3})\\s?(NM|MI|MILES?)?\\s?)?(${DIRECTION})(?:\\s?OF)?(?:\\s(${IDENT}))?$`);
const OFFSET_AFTER = new RegExp(`^(${IDENT})\\s?(\\d{1,3})\\s?(NM|MI|MILES?)?\\s?(${DIRECTION})$`);

/** One point of /OV: "15 nm south of KSYR", "MPV", "38°44′N 72°56′W". null when it is none of the forms. */
function point(text, station) {
  const radial = text.match(RADIAL);
  if (radial) {
    const [, ident = station, bearing, slashed, distance = slashed] = radial;
    if (!ident || Number(bearing) > 360) return null;
    const miles = Number(distance);
    return miles ? `${miles} nm ${POINTS[Math.round(bearing / 45) % 8]} of ${ident} (${bearing}° bearing)` : ident;
  }
  const before = text.match(OFFSET), after = text.match(OFFSET_AFTER);
  if (before || after) {
    const [distance, unit, direction, ident = station] = before ? before.slice(1) : [after[2], after[3], after[4], after[1]];
    if (!ident) return null;
    const miles = distance ? `${Number(distance)} ${unit === "NM" ? "nm" : Number(distance) === 1 ? "mile" : "miles"} ` : "";
    return `${miles}${DIRECTIONS[direction]} of ${ident}`;
  }
  const spot = text.match(/^(\d{2})(\d{2})?([NS])\s?\/?\s?(\d{2,3})(\d{2})?([EW])$/);
  if (spot) {
    const [, lat, latMin, ns, lon, lonMin, ew] = spot;
    return `${Number(lat)}°${latMin ? `${latMin}′` : ""}${ns} ${Number(lon)}°${lonMin ? `${lonMin}′` : ""}${ew}`;
  }
  return new RegExp(`^${IDENT}$`).test(text) ? text : null;
}

const APPROACH = /^(?:ILS|RNAV|GPS|LOC|VOR|VISUAL|VIS)$/;

/** "ILS RWY 22R", "RWY 18R FINAL", "8L FINAL", "DURD ILS 3": a place on an approach or departure. */
function runwayPlace(text) {
  const words = text.replace(/\b(RWY|RW|RY)(\d)/g, "$1 $2").split(/\s+/);
  const found = {};
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (/^(?:RWY|RW|RY|RUNWAY)$/.test(word) && /^\d{1,2}[LCR]?$/.test(words[i + 1] ?? "")) found.runway = words[++i];
    else if (APPROACH.test(word)) found.approach = word === "VIS" ? "VISUAL" : word;
    else if (word === "FINAL") found.final = true;
    else if (/^\d{1,2}$/.test(word) && /^(?:MILES?|MI|NM)$/.test(words[i + 1] ?? "") && words[i + 2] === "FINAL") found.miles = Number(words[++i - 1]);
    else if (word === "SHORT") found.short = true;
    else if (word === "ARR") found.arrival = "arrival";
    else if (word === "DEP") found.arrival = "departure";
    else if (word === "DURC" || word === "DURD") found.during = word === "DURC" ? "during climb" : "during descent";
    else if (/^\d{1,2}[LCR]?$/.test(word) && !found.runway && (found.approach || words[i + 1] === "FINAL")) found.runway = word;
    else return null;
  }
  if (!found.runway && !found.final) return null;
  const parts = [];
  if (found.approach) parts.push(`${found.approach === "VISUAL" ? "visual" : found.approach} approach`);
  if (found.arrival) parts.push(found.arrival);
  if (found.final) parts.push(`${found.miles ? `${found.miles}-mile ` : ""}${found.short ? "short final" : "final"}${found.runway ? ` for runway ${found.runway}` : ""}`);
  else parts.push(`runway ${found.runway}`);
  if (found.during) parts.push(found.during);
  return parts.join(", ");
}

function location(raw, station) {
  const body = raw.replace(/^(?:OV|OVR|OVER)\s/, "");
  const parts = body.split(/\s*-\s*/);
  if (parts.length === 2) {
    const [from, to] = parts.map((part) => point(part, station));
    if (from && to) return `from ${from} to ${to}`;
  }
  const one = point(body, station);
  if (one) return /^[A-Z0-9]{2,5}$/.test(one) ? `over ${one}` : one;
  return runwayPlace(body);
}

function time(body) {
  const [, h, m] = body.match(/^(\d{2})(\d{2})Z?$/) ?? [];
  return h && h < 24 && m < 60 ? `${h}:${m} UTC` : null;
}

function flightLevel(body) {
  if (UNKNOWN.test(body)) return "not given";
  if (body === "SFC") return "the surface";
  const m = body.match(/^(?:(\d{3})\s*(DUR[CD])?|(DUR[CD])\s*(\d{3})?)$/);
  if (!m) return null;
  const level = m[1] ?? m[4], during = m[2] ?? m[3];
  return [level && altitude(level), during && (during === "DURC" ? "during climb" : "during descent")].filter(Boolean).join(", ");
}

function aircraft(body) {
  if (UNKNOWN.test(body)) return "type unknown";
  return /^[A-Z0-9][A-Z0-9-]{1,9}$/.test(body) ? `type code ${body}` : null;
}

/** One layer list of /SK: "OVC038-TOP080", "BKN050 TOPS070", "035OVC042", "B030 OVC T065", "SKC TOP 090". */
function sky(segment) {
  if (UNKNOWN.test(segment)) return "not given";
  const token = /[\s,-]*(?:(\d{3})?(FEW|SCT|BKN|OVC|UNKN)(\d{3}|UNKN?|UKN)?|(SKC|CLR|CLEAR)|(IMC|VMC)|VV(\d{3})|(?:BASES?|BS|B)\s?-?\s?(\d{3}|UNKN?|UKN)|(?:TOPS?|TP|T)\s?-?\s?(\d{3}|UNKN?|UKN)(?:\s?-\s?(\d{3}))?|(ABV|ABOVE)|(DUR[CD])|(\d{3}))(?=$|[\s,-]|TOPS?\b|TOPS?\d|T\d)[\s,-]*/y;
  const layers = [], notes = [];
  let layer = {}, pending;
  const next = () => { if (Object.keys(layer).length) layers.push(layer); layer = {}; };
  while (token.lastIndex < segment.length) {
    const m = token.exec(segment);
    if (!m) return null;
    const [, before, cover, after, clear, conditions, vertical, base, top, topTo, above, during, bare] = m;
    if (cover) {
      if (layer.cover || layer.clear) next();
      layer.cover = cover;
      const lead = before ?? pending ?? layer.base;
      if (lead !== undefined) { layer.base = lead; if (after) layer.top = after; } else if (after) layer.base = after;
      pending = undefined;
    } else if (clear) { next(); layer.clear = true; }
    else if (vertical) notes.push(`obscured, vertical visibility ${thousands(Number(vertical) * 100)} ft`);
    else if (conditions) notes.push(conditions === "IMC" ? "in cloud (IMC)" : "clear of cloud (VMC)");
    else if (base) { if (layer.base !== undefined) next(); layer.base = base; }
    else if (top) { if (layer.top !== undefined) next(); layer.top = top; layer.topTo = topTo; }
    else if (above) { if (!layer.clear) return null; layer.above = true; }
    else if (during) notes.push(during === "DURC" ? "during climb" : "during descent");
    else if (bare) {
      if (layer.cover && layer.base === undefined) layer.base = bare;
      else if (layer.cover && layer.top === undefined) layer.top = bare;
      else if (!layer.cover && pending === undefined) pending = bare;
      else return null;
    }
  }
  if (pending !== undefined) { if (layer.base !== undefined) return null; layer.base = pending; }
  next();
  if (!layers.length && !notes.length) return null;
  const height = (v) => (/^(?:UNKN?|UKN)$/.test(v) ? "unknown" : altitude(v));
  const words = layers.map(({ cover, clear, above, base, top, topTo }) => [
    clear ? (above ? "clear above" : "clear") : cover ? COVER[cover] ?? "cover unknown" : "",
    base !== undefined && `base ${height(base)}`,
    top !== undefined && `tops ${height(top)}${topTo ? ` to ${height(topTo)}` : ""}`,
  ].filter(Boolean).join(", "));
  return [...words, ...notes].join("; ");
}

/** One part of /WX: flight visibility in statute miles (99 is unrestricted) and weather codes. */
function weather(segment) {
  if (UNKNOWN.test(segment)) return "not given";
  const parts = [];
  let rest = segment.replace(/(?:^|\s)(?:FV|VIS)?\s?(?:(\d{1,2})\s)?(\d{1,3}(?:\/\d{1,2})?)\s?SM(?=\s|$)|(?:^|\s)FV\s?(\d{2})(?=\s|$)/, (match, whole, miles, fv) => {
    const value = fv ?? miles;
    parts.push(Number(value) === 99 ? "flight visibility unrestricted" : `flight visibility ${whole ? `${Number(whole)} ` : ""}${value.includes("/") ? value : Number(value)} statute ${Number(value) === 1 && !whole ? "mile" : "miles"}`);
    return " ";
  }).trim();
  for (const word of rest ? rest.split(/\s+/) : []) {
    const phenomenon = weatherText(word);
    if (phenomenon) parts.push(lower(phenomenon));
    else if (word === "IMC") parts.push("in cloud (IMC)");
    else if (word === "VMC") parts.push("clear of cloud (VMC)");
    else return null;
  }
  return parts.length ? parts.join(", ") : null;
}

function temperature(body) {
  if (UNKNOWN.test(body)) return "not given";
  const [, sign, degrees] = body.match(/^(M|-|\+|PS)?\s?(\d{1,2})\s?C?$/) ?? [];
  if (!degrees) return null;
  const value = Number(degrees);
  return `${(sign === "M" || sign === "-") && value ? "−" : ""}${value} °C`;
}

function wind(body) {
  if (UNKNOWN.test(body)) return "not given";
  if (body === "CALM") return "calm";
  const m = body.match(/^(\d{3})\s?\/?\s?(\d{2,3})(?:G(\d{2,3}))?\s?(?:KTS?)?(?:\s?(?:@|AT)\s?(\d{3}))?$/);
  if (m && Number(m[1]) <= 360) {
    const [, from, speed, gust, level] = m;
    return `from ${from}° magnetic at ${Number(speed)} kt${gust ? `, gusts ${Number(gust)} kt` : ""}${level ? ` at ${altitude(level)}` : ""}`;
  }
  return airspeedChange(body);
}

/** "+/- 15 KTS", "LLWS -15KT": a wind shear reported as the change of airspeed. */
function airspeedChange(text) {
  const m = text.match(/^(LLWS\s?)?(\+\/-|\+-|±|\+|-)\s?(\d{1,2})\s?(?:KTS?|KNOTS|KNTS)(?:\s(.*))?$/);
  if (!m) return null;
  const [, shear, sign, knots, after] = m;
  const tail = after ? remarks(after) : "";
  return `${shear ? "low-level wind shear, " : ""}airspeed change ${{ "+/-": "±", "+-": "±" }[sign] ?? sign}${Number(knots)} kt${tail ? `, ${tail}` : ""}`;
}

// MARK: Turbulence and icing

const INTENSITY = [
  [/^(?:NEG|NEGATIVE|NIL|NONE|NO)$/, "none"],
  [/^(?:SMOOTH|SMTH)$/, "smooth"],
  [/^(?:TRACE|TRC|TR)$/, "trace"],
  [/^(?:LGT|LT|LIGHT|LITE|LGHT)$/, "light"],
  [/^(?:MOD|MODERATE|MDT)$/, "moderate"],
  [/^(?:SEV|SEVERE|SVR)$/, "severe"],
  [/^(?:EXTRM|EXTREME|XTRM)$/, "extreme"],
];
const FREQUENCY = [
  [/^(?:OCNL|OCCASIONAL|OCN|OCC)$/, "occasional"],
  [/^(?:INTMT|INTERMITTENT|INTMNT|INTM)$/, "intermittent"],
  [/^(?:CONS|CONTINUOUS|CONT|CONST)$/, "continuous"],
];
const KINDS = {
  TB: [
    [/^(?:CHOP|CHOPPY)$/, "chop"], [/^CAT$/, "clear air turbulence (CAT)"], [/^(?:TURB|TURBC|TURBULENCE|TB)$/, "turbulence"],
    [/^LLWS$/, "low-level wind shear"], [/^(?:MTN\s?WAVE|MTN\s?WV|MTW|MWAVE)$/, "mountain wave"],
  ],
  IC: [
    [/^(?:RIME|RME|RIM)$/, "rime"], [/^(?:CLR|CLEAR)$/, "clear"], [/^(?:MX|MXD|MIXED|MIX)$/, "mixed"], [/^(?:ICE|ICG|ICING)$/, "icing"],
  ],
};
const find = (list, word) => list.find(([pattern]) => pattern.test(word))?.[1];

/** One phrase of /TB or /IC: frequency, intensity or a range of it, type and the altitude layer. */
function hazard(segment, group) {
  if (UNKNOWN.test(segment)) return "not given";
  const words = segment
    .replace(/\bMTN\s(WAVE|WV)\b/g, "MTN$1")
    .replace(/\b(?!FL)([A-Z]{2,})(\d{3})\b/g, "$1 $2")
    .replace(/(?:FL)?(\d{3}|SFC)\s?-\s?(?:FL)?(\d{3}|SFC)/g, "$1-$2")
    .replace(/\b([A-Z]+)\s?-\s?(?=[A-Z])/g, "$1 ~ ")
    .replace(/(^|\s)-(?=\s|$)/g, " ")
    .trim().split(/\s+/);
  const out = [];
  let prev = null, dash = false;
  const strength = (word) => find(INTENSITY, word);
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const layer = word.match(/^(\d{3}|SFC)-(\d{3}|SFC)$/);
    const joined = dash;
    dash = word === "~";
    if (dash) continue;
    if (strength(word)) {
      out.push(`${joined && prev === "int" ? " to " : prev === "freq" ? " " : prev ? ", " : ""}${strength(word)}`);
      prev = "int";
    } else if (find(FREQUENCY, word)) {
      out.push(`${joined && prev === "freq" ? " to " : prev && prev !== "freq" ? ", " : prev ? " " : ""}${find(FREQUENCY, word)}`);
      prev = "freq";
    } else {
      let part;
      if (find(KINDS[group], word)) part = find(KINDS[group], word);
      else if (layer) part = `from ${altitude(layer[1])} to ${altitude(layer[2])}`;
      else if (/^(?:FL)?\d{3}$/.test(word)) part = `at ${altitude(word.replace("FL", ""))}`;
      else if (/^(?:BLO|BLW|BELOW|ABV|ABOVE)$/.test(word) && /^\d{3}$/.test(words[i + 1] ?? "")) part = `${/^A/.test(word) ? "above" : "below"} ${altitude(words[++i])}`;
      else if (word === "DURC" || word === "DURD") part = word === "DURC" ? "during climb" : "during descent";
      else if (word === "IMC" || word === "INC") part = "in cloud";
      else if (word === "AND" || word === "TO") part = word.toLowerCase();
      else if (CENTERS[word]) part = `(${CENTERS[word]} Center)`;
      else return null;
      out.push(`${prev ? " " : ""}${part}`);
      prev = "other";
    }
  }
  const text = out.join("").replace(/\bnone (?=[a-z(])(?!at |from |below |above |during |in |and |to )/g, "no ");
  return /[a-z]/.test(text) ? text : null;
}

// MARK: Remarks

const REMARK_WORDS = {
  DURC: "during climb", DURD: "during descent", LLWS: "low-level wind shear", MTNWAVE: "mountain wave", MTNWV: "mountain wave",
  OCNL: "occasional", INTMT: "intermittent", CONS: "continuous", LGT: "light", MOD: "moderate", MDT: "moderate", SEV: "severe", NEG: "negative",
  ICG: "icing", MXD: "mixed", CHOP: "chop", TURB: "turbulence", RWY: "runway", RY: "runway", BLO: "below", ABV: "above",
};

/** The remark as written, with the contractions of AIM 7-1-18 to 7-1-21 spelled out. Unknown words stay as they are. */
function remarks(text) {
  return text
    .replace(/\bMTN\s(WAVE|WV)\b/g, "MTN$1")
    .replace(/(?:^|\s)(\+\/-|\+-|±)\s?(\d{1,2})\s?(?:KTS?|KNOTS|KNTS)\b/g, (m, sign, knots) => ` airspeed change ±${Number(knots)} kt`)
    .replace(/\b(RWY|RY)(\d{1,2}[LCR]?)\b/g, "$1 $2")
    .replace(/\b[A-Z]+\b/g, (word) => REMARK_WORDS[word] ?? (CENTERS[word] ? `${CENTERS[word]} Center (${word})` : word))
    .trim();
}

// MARK: Report

const READERS = { OV: location, TM: time, FL: flightLevel, TP: aircraft, SK: sky, WX: weather, TA: temperature, WV: wind, TB: (s) => hazard(s, "TB"), IC: (s) => hazard(s, "IC") };
/** Groups whose text can hold several "/"-separated parts of the same kind: "/SK OVC052-TOP064/BKN072-TOP075". */
const LISTS = new Set(["SK", "WX", "TB", "IC"]);
const MARK = /\/\s*(?:(OV|TM|TP|SK|WX|TA|WV|TB|IC|RM)(?![A-Z])|(FL))/g;

/**
 * Every group of a raw PIREP as a row: { code, meaning, unread }. A group or part the decoder cannot read is a row with
 * `unread: true` and its raw text, so nothing of the input is dropped. `rows` is empty when the text has no PIREP group.
 */
export function decodePirep(raw) {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim().toUpperCase();
  const marks = [...text.matchAll(MARK)];
  if (!marks.length) return { urgent: false, time: null, rows: [] };
  const rows = [];
  const head = text.slice(0, marks[0].index).trim();
  const header = head.match(/^(?:([A-Z0-9]{3,4})\s+)?(UUA|UA)$/);
  const station = header?.[1];
  if (header) rows.push({ code: head, meaning: `${header[2] === "UUA" ? "Urgent" : "Routine"} pilot report${station ? `. ${station} is the nearest weather reporting location` : ""}` });
  else if (head) rows.push({ code: head, meaning: NOT_READ, unread: true });

  let when = null;
  marks.forEach((mark, i) => {
    const key = mark[1] ?? mark[2];
    const label = GROUPS[key];
    const end = marks[i + 1]?.index ?? text.length;
    const code = text.slice(mark.index, end).trim();
    const body = text.slice(mark.index + mark[0].length, end).trim();
    if (key === "RM") {
      rows.push({ code, meaning: body ? `${label}: ${remarks(body)}` : `${label}: none` });
      return;
    }
    if (!body) { rows.push({ code, meaning: `${label}: not given` }); return; }
    const read = READERS[key];
    const whole = read(body, station);
    if (whole !== null) {
      rows.push({ code, meaning: `${label}: ${whole}` });
      if (key === "TM") when = whole;
      return;
    }
    // Split at "/": the first part is the group, the rest are more parts of a list group, an ARTCC tag or text to flag.
    const parts = body.split("/");
    let at = mark.index + mark[0].length, current = null;
    parts.forEach((part, n) => {
      const start = n ? text.indexOf("/", at) : mark.index;
      const stop = n < parts.length - 1 ? text.indexOf("/", start + 1) : end;
      at = stop;
      const piece = text.slice(start, stop).trim();
      const value = part.trim();
      if (!value) { if (current) current.code += piece; else rows.push(current = { code: piece, meaning: `${label}: not given` }); return; }
      const meaning = n && CENTERS[value] ? null : n === 0 || LISTS.has(key) ? read(value, station) : null;
      if (n && CENTERS[value]) {
        rows.push(current = { code: piece, meaning: `${CENTERS[value]} Center (ARTCC)`, center: true });
      } else if (meaning !== null) {
        if (current && !current.unread && !current.center) { current.code += piece; current.meaning += `; ${meaning}`; }
        else rows.push(current = { code: piece, meaning: `${label}: ${meaning}` });
        if (key === "TM" && n === 0) when = meaning;
      } else {
        rows.push(current = { code: piece, meaning: NOT_READ, unread: true });
      }
    });
  });
  return { urgent: header?.[2] === "UUA", time: when, rows: rows.map(({ center, ...row }) => row) };
}

// MARK: Live feed

const HOUR = 3600000;

/** The CSV of the Iowa Environmental Mesonet with every report of the last 3 hours, the same feed as the PIREP map. */
export function feedURL(now) {
  const stamp = (t) => new Date(t).toISOString().slice(0, 16) + "Z";
  return `https://mesonet.agron.iastate.edu/cgi-bin/request/gis/pireps.py?fmt=csv&sts=${stamp(now - 3 * HOUR)}&ets=${stamp(now + HOUR / 6)}`;
}

/** Raw reports of the feed, newest first, each once. REPORT is the fourth column; the last seven are counted from the end. */
export function recentReports(csv) {
  const [head, ...lines] = String(csv).trim().split(/\r?\n/);
  if (head.startsWith("ERROR: no results")) return [];
  if (!head.startsWith("VALID,URGENT,AIRCRAFT,REPORT,")) throw new Error("not a PIREP feed");
  const seen = new Map();
  for (const line of lines) {
    const fields = line.split(",");
    const text = fields.slice(3, -7).join(",").replace(/\s+/g, " ").trim().replace(/[.;]+$/, "");
    if (!text || !/\/\s*OV/.test(text)) continue;
    const valid = fields[0];
    const key = text.replace(/\s+/g, "");
    if (!seen.has(key)) seen.set(key, { valid, text });
  }
  return [...seen.values()].sort((a, b) => b.valid.localeCompare(a.valid));
}

// MARK: Page

const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const REUSE = 5 * 60000;

function start() {
  const input = document.getElementById("pd-input");
  if (!input) return;
  const $ = (id) => document.getElementById(id);
  const problem = $("pd-problem"), result = $("pd-result"), source = $("pd-source"), load = $("pd-load");
  let feed = null, index = 0, loaded = "";

  function show(raw) {
    problem.textContent = "";
    if (!raw.trim()) { result.hidden = true; problem.textContent = "Paste a PIREP that starts with UA or UUA."; return; }
    const { urgent, time, rows } = decodePirep(raw);
    if (!rows.length) {
      result.hidden = true;
      problem.textContent = "No PIREP groups found. Paste a report such as UA /OV KSYR180015/TM 1505/FL080/TP E75S/TB NEG.";
      return;
    }
    $("pd-caption").innerHTML = `<span><b>${urgent ? "Urgent" : "Routine"} PIREP</b>${time ? ` · ${escape(time)}` : ""}</span>${rows.some((r) => r.unread) ? `<span class="pd-flag">${rows.filter((r) => r.unread).length} not read</span>` : ""}`;
    $("pd-raw").textContent = raw.replace(/\s+/g, " ").trim();
    $("pd-rows").innerHTML = rows.map(({ code, meaning, unread }) => `<tr${unread ? ' class="unread"' : ""}><th scope="row">${escape(code)}</th><td>${escape(meaning)}</td></tr>`).join("");
    source.hidden = raw !== loaded;
    result.hidden = false;
  }

  $("pd-decode").addEventListener("click", () => show(input.value));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); show(input.value); }
  });
  load.addEventListener("click", async () => {
    load.disabled = true;
    problem.textContent = "";
    try {
      if (!feed || Date.now() - feed.at > REUSE) {
        const response = await fetch(feedURL(Date.now()), { signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error(response.status);
        feed = { at: Date.now(), reports: recentReports(await response.text()) };
        index = 0;
      }
      if (!feed.reports.length) throw new Error("empty");
      const report = feed.reports[index++ % feed.reports.length];
      input.value = loaded = report.text;
      $("pd-source-time").textContent = `${report.valid.slice(8, 10)}:${report.valid.slice(10, 12)} UTC`;
      show(report.text);
    } catch {
      feed = null;
      problem.textContent = "Could not load a report, try again.";
    } finally {
      load.disabled = false;
    }
  });
}

if (typeof document !== "undefined") start();
