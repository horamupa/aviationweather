// TAF reader: a raw forecast split into its periods, each in plain words with its own flight category, and the newest TAF of an airport.
// No page code here. Groups shared with METAR are read by metar-codes.js; FM, TEMPO, PROB and BECMG follow /blog/tafs.html.

import { bodyGroup, flightCategory } from "./metar-codes.js";

const two = (n) => String(n).padStart(2, "0");
const ordinal = (n) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
const moment = (day, hour, minute = 0) => ({ day: Number(day), hour: Number(hour), minute: Number(minute) });
/** "the 2nd at 17:00". */
const said = ({ day, hour, minute }) => `the ${ordinal(day)} at ${two(hour)}:${two(minute)}`;
/** "on the 2nd between 12:00 and 14:00", "between the 2nd at 18:00 and the 3rd at 02:00". */
const between = (from, to) => from.day === to.day ? `on the ${ordinal(from.day)} between ${two(from.hour)}:00 and ${two(to.hour)}:00` : `between ${said(from)} and ${said(to)}`;
const WINDOW = /^(\d{2})(\d{2})\/(\d{2})(\d{2})$/;
const SEVERITY = ["LIFR", "IFR", "MVFR", "VFR"];
const NOT_READ = "Not read";

// MARK: Groups

/** A group only a TAF has; null for the others. */
function forecastGroup(token) {
  let m;
  if (token === "SKC") return "Sky clear";
  if ((m = token.match(/^WS(\d{3})\/(\d{3}|VRB)(\d{2,3})(KT|MPS)$/))) {
    return `Wind shear up to ${(Number(m[1]) * 100).toLocaleString("en-US")} ft: wind there ${m[2] === "VRB" ? "variable" : `from ${m[2]}° true`} at ${Number(m[3])} ${m[4] === "KT" ? "kt" : "m/s"}`;
  }
  if ((m = token.match(/^QNH(\d{2})(\d{2})INS$/))) return `Altimeter ${m[1]}.${m[2]} inHg`;
  return null;
}

/** Forecast extremes of temperature, which belong to the whole TAF: "TXM05/0213Z". */
function extreme(token) {
  const m = token.match(/^T([XN])(M)?(\d{2})\/(\d{2})(\d{2})Z?$/);
  return m && `${m[1] === "X" ? "Highest" : "Lowest"} temperature ${m[2] ? "−" : ""}${Number(m[3])} °C on ${said(moment(m[4], m[5]))} UTC`;
}

/** What a change group leaves standing and what it replaces: the values behind the flight category. */
function overlay(base, change) {
  const next = { ...base };
  if (change.vis !== undefined) Object.assign(next, { vis: change.vis, visText: change.visText, cavok: change.cavok });
  if (change.clouds) Object.assign(next, { ceiling: change.ceiling, cloudUnknown: change.cloudUnknown, clouds: true });
  return next;
}

// MARK: Forecast

/**
 * Reads a raw TAF group by group and never throws; a group it does not know is the row [group, "Not read", true].
 * Returns { station, issued, valid: { from, to }, rows, periods, groups }. `rows` belong to the whole forecast, `groups` are all rows
 * in the order of the text. A period is { code, label, when, from, to, rows, category, ceiling, vis, visText, cavok, clouds, cloudUnknown }, where the category
 * of a TEMPO or PROB counts what it changes over the worst conditions in force during it, and that of a BECMG what holds after it.
 */
export function readTaf(raw) {
  const tokens = raw.trim().replace(/\b(TEMPO|BECMG|PROB\d{2})(?=\d{4}\/\d{4})/g, "$1 ").split(/\s+/).filter(Boolean);
  const taf = { station: null, issued: null, valid: null, rows: [], periods: [], groups: [] };
  const put = (rows, row) => { rows.push(row); taf.groups.push(row); };
  let i = 0;
  for (; i < tokens.length; i++) {
    const t = tokens[i];
    let m;
    if (t === "TAF") put(taf.rows, [t, "Terminal aerodrome forecast"]);
    else if (t === "AMD") put(taf.rows, [t, "Amended forecast, replacing the one before it"]);
    else if (t === "COR") put(taf.rows, [t, "Corrected forecast"]);
    else if (!taf.station && /^[A-Z][A-Z0-9]{3}$/.test(t)) put(taf.rows, [taf.station = t, "Station: ICAO airport identifier"]);
    else if (!taf.issued && (m = t.match(/^(\d{2})(\d{2})(\d{2})Z$/))) {
      taf.issued = moment(m[1], m[2], m[3]);
      put(taf.rows, [t, `Issued on ${said(taf.issued)} UTC`]);
    } else if (!taf.valid && (m = t.match(WINDOW))) {
      taf.valid = { from: moment(m[1], m[2]), to: moment(m[3], m[4]) };
      put(taf.rows, [t, `Valid from ${said(taf.valid.from)} to ${said(taf.valid.to)} UTC`]);
    } else if (t === "NIL") put(taf.rows, [t, "No forecast was issued"]);
    else if (t === "CNL") put(taf.rows, [t, "The forecast is cancelled"]);
    else break;
  }

  const station = taf.station ?? true;
  let period = null, state = null;
  const open = (code, label, kind, from, to) => {
    state = { station, time: true };
    taf.periods.push(period = { code, label, kind, from, to, rows: [], state });
  };
  const begin = taf.valid?.from ?? taf.issued;
  while (i < tokens.length) {
    const t = tokens[i];
    let m;
    if (t === "RMK") {
      put(taf.rows, [t, "Remarks follow"]);
      for (i++; i < tokens.length;) {
        const rest = tokens.slice(i).join(" ");
        const known = rest.match(/^FCST BASED ON AUTO OBS\.?(?= |$)/) ?? rest.match(/^NXT FCST BY (\d{2})(\d{2})(\d{2})Z(?= |$)/);
        put(taf.rows, !known ? [tokens[i], NOT_READ, true]
          : [known[0], known[1] ? `Next forecast by ${said(moment(known[1], known[2], known[3]))} UTC` : "Forecast based on automatic observations"]);
        i += known ? known[0].split(" ").length : 1;
      }
      break;
    }
    if ((m = t.match(/^FM(\d{2})(\d{2})(\d{2})$/))) {
      open(t, "Then", "FM", moment(m[1], m[2], m[3]), null);
      put(period.rows, [t, `From ${said(period.from)} UTC a new set of conditions applies`]);
      i++;
      continue;
    }
    if ((m = t.match(/^(TEMPO|BECMG|PROB(\d{2}))$/))) {
      const temporary = m[2] && tokens[i + 1] === "TEMPO";
      const used = temporary ? 2 : 1;
      const window = tokens[i + used]?.match(WINDOW);
      const code = tokens.slice(i, i + used + (window ? 1 : 0)).join(" ");
      const label = m[2] ? `${m[2]}% chance${temporary ? ", at times" : ""}` : t === "TEMPO" ? "At times" : "Becoming";
      open(code, label, t === "BECMG" ? "BECMG" : "OVER", window ? moment(window[1], window[2]) : null, window ? moment(window[3], window[4]) : null);
      const span = window ? `${between(period.from, period.to)} UTC` : "during the forecast";
      put(period.rows, [code, t === "BECMG" ? `A lasting change ${span}, to:` : `${m[2] ? `${m[2]}% chance${temporary ? " of temporary conditions" : ""}` : "Temporary conditions"} ${span}:`]);
      i += used + (window ? 1 : 0);
      continue;
    }
    if (!period) open("", "Initial conditions", "FM", begin, null);
    // "1 1/2SM": a whole number and a fraction in two tokens.
    const split = /^\d{1,2}$/.test(t) && /^\d\/\d{1,2}SM$/.test(tokens[i + 1] ?? "");
    const group = split ? `${t} ${tokens[i + 1]}` : t;
    i += split ? 2 : 1;
    const whole = extreme(group);
    if (whole) { put(taf.rows, [group, whole]); continue; }
    if (/^6\d{5}$/.test(group) || /^5\d{5}$/.test(group)) {
      put(period.rows, [group, `${group[0] === "6" ? "Icing" : "Turbulence"} group: type and height not read`, true]);
      continue;
    }
    const meaning = forecastGroup(group) ?? bodyGroup(group, state);
    // bodyGroup marks clouds only for groups it reads; SKC is answered above it.
    if (group === "SKC") state.clouds = true;
    put(period.rows, meaning ? [group, meaning] : [group, NOT_READ, true]);
  }
  judge(taf);
  return taf;
}

/** Ends of the FM periods and the flight category of every period. */
function judge(taf) {
  if (!taf.periods.length) return;
  const start = taf.valid?.from.day ?? taf.periods[0].from?.day ?? 1;
  // Minutes since the first day of the forecast; 31 days keep the order across the end of any month.
  const at = (time) => ((time.day - start + 31) % 31 * 24 + time.hour) * 60 + time.minute;
  const mains = taf.periods.filter(({ kind }) => kind === "FM");
  mains.forEach((period, n) => { period.to = mains[n + 1]?.from ?? taf.valid?.to ?? null; });

  // Lasting conditions: each holds from `from` until the next FM begins or the next BECMG is over.
  const lasting = [];
  for (const period of taf.periods) {
    if (period.kind === "OVER") continue;
    const last = lasting.at(-1);
    const values = period.kind === "FM" ? period.state : overlay(last?.values ?? {}, period.state);
    if (last) last.until = period.kind === "FM" ? (period.from ? at(period.from) : 0) : period.to ? at(period.to) : Infinity;
    lasting.push({ from: period.from ? at(period.from) : 0, until: Infinity, values, period });
  }
  const worst = (list) => list.reduce((a, b) => SEVERITY.indexOf(flightCategory(b)) < SEVERITY.indexOf(flightCategory(a)) ? b : a);
  for (const period of taf.periods) {
    let values = lasting.find((item) => item.period === period)?.values;
    if (!values) {
      const from = period.from ? at(period.from) : 0, to = period.to ? at(period.to) : Infinity;
      const bases = lasting.filter((item) => item.from < to && item.until > from);
      values = worst((bases.length ? bases : lasting.slice(-1)).map((item) => overlay(item.values, period.state)).concat(lasting.length ? [] : [period.state]));
    }
    const { ceiling, vis, visText, cavok, clouds, cloudUnknown } = values;
    Object.assign(period, { ceiling, vis, visText, cavok, clouds, cloudUnknown, category: flightCategory(values) });
    period.when = period.from ? `${said(period.from).slice(4)}${period.to ? ` to ${period.to.day === period.from.day ? "" : `${ordinal(period.to.day)} at `}${two(period.to.hour)}:${two(period.to.minute)}` : ""} UTC` : "";
    delete period.state;
  }
}

// MARK: Latest TAF

const DAY = 86400000;

/** The end of the forecast in ms: the issue time is the last such day and hour before `now`, the end is the first after it. */
function endOf({ issued, valid }, now) {
  if (!issued || !valid) return null;
  const today = new Date(now);
  const on = (month, { day, hour, minute }) => {
    const time = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + month, day, hour, minute));
    // The 31st of a 30-day month does not exist.
    return time.getUTCDate() === (hour === 24 ? new Date(time - DAY).getUTCDate() : day) || hour === 24 ? time.getTime() : NaN;
  };
  const sent = [1, 0, -1, -2].map((month) => on(month, issued)).find((time) => time <= now + DAY / 24);
  return [-2, -1, 0, 1, 2].map((month) => on(month, valid.to)).find((time) => time > sent) ?? null;
}

/** One line of text with the forecast of `station`, without the bulletin header and "="; null when it is for another station or over. */
export function currentTaf(text, station, now) {
  const body = String(text).toUpperCase().replace(/\s+/g, " ").match(/\bTAF (?:(?:TAF|AMD|COR) )*[A-Z][A-Z0-9]{3} \d{6}Z [^=]*/)?.[0].trim();
  if (!body) return null;
  const taf = readTaf(body);
  const end = endOf(taf, now);
  return taf.station === station && end && end > now ? body : null;
}

async function ask(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

/** The newest TAF in force for a station as one line, null when neither source has one. Throws when no source answers. */
export async function latestTaf(station, now = Date.now()) {
  let failure = null;
  if (/^(K|PA|PH|TJ)/.test(station)) {
    try {
      const text = await (await ask(`https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py?pil=TAF${station.slice(1)}&fmt=text&limit=1`)).text();
      const body = currentTaf(text, station, now);
      if (body) return body;
    } catch (error) { failure = error; }
  }
  const query = new URLSearchParams({ f: "json", returnGeometry: "false", where: `station_id='${station.replace(/[^A-Z0-9]/g, "")}'`, outFields: "raw_text" });
  const answer = await (await ask(`https://mapservices.weather.noaa.gov/vector/rest/services/aviation/awc_aviation_weather/MapServer/51/query?${query}`)).json();
  if (!answer.features) throw new Error("no TAF layer");
  for (const { attributes } of answer.features) {
    const raw = attributes.raw_text ?? "";
    const body = currentTaf(/^TAF\b/.test(raw) ? raw : `TAF ${raw}`, station, now);
    if (body) return body;
  }
  if (failure) throw failure;
  return null;
}
