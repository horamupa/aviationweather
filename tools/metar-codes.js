// METAR codes: a group-by-group decoder for real reports, the HTML of the hub and child pages, and the hub's search.
// Pure functions first, so node can import them and write the static pages; the page code runs only with a document.
// Meanings follow AIM 7-1-28/29, FAA-H-8083-28B chapter 24 and the Met Office METAR decode guide. US remarks follow
// aviationweather.gov/help/data and FAA-H-8083-28B, runway state the app's RunwayState.swift.

const PHENOMENA = {
  DZ: "drizzle", RA: "rain", SN: "snow", SG: "snow grains", IC: "ice crystals", PL: "ice pellets", GR: "hail",
  GS: "small hail or snow pellets", UP: "unknown precipitation", BR: "mist", FG: "fog", FU: "smoke", VA: "volcanic ash",
  DU: "widespread dust", SA: "sand", HZ: "haze", PY: "spray", PO: "dust or sand whirls", SQ: "squalls",
  FC: "funnel cloud", SS: "sandstorm", DS: "duststorm",
};
const PRECIPITATION = new Set(["DZ", "RA", "SN", "SG", "IC", "PL", "GR", "GS", "UP"]);
const DESCRIPTORS = { MI: "shallow", PR: "partial", BC: "patches of", DR: "low drifting", BL: "blowing", SH: "showers", TS: "thunderstorm", FZ: "freezing" };
const COVER = { FEW: "Few clouds (1 to 2 eighths of the sky)", SCT: "Scattered clouds (3 to 4 eighths)", BKN: "Broken clouds (5 to 7 eighths)", OVC: "Overcast (8 eighths)" };
const CLOUD_TYPE = { CB: "cumulonimbus", TCU: "towering cumulus" };
const COMPASS = { N: "north", NE: "north-east", E: "east", SE: "south-east", S: "south", SW: "south-west", W: "west", NW: "north-west" };
const TENDENCY = { U: "increasing", D: "decreasing", N: "no change" };
const SENSORS = {
  RVRNO: "RVR missing: it would normally be reported", PWINO: "Present weather sensor not operating", PNO: "Rain gauge not operating",
  FZRANO: "Freezing rain sensor not operating", TSNO: "Lightning detection not operating", PRESFR: "Pressure falling rapidly",
  PRESRR: "Pressure rising rapidly", NOSPECI: "No SPECI reports are taken at this station",
};
const REMARK_CLOUD = {
  CB: "Cumulonimbus", TCU: "Towering cumulus", CBMAM: "Cumulonimbus mammatus", ACC: "Altocumulus castellanus", ACSL: "Standing lenticular altocumulus",
  SCSL: "Standing lenticular stratocumulus", CCSL: "Standing lenticular cirrocumulus", TS: "Thunderstorm", VIRGA: "Virga, precipitation that does not reach the ground,",
};
/** Cloud types of Canadian remarks. */
const CANADA_CLOUD = {
  CB: "cumulonimbus", TCU: "towering cumulus", CU: "cumulus", CF: "cumulus fractus", SC: "stratocumulus", NS: "nimbostratus", ST: "stratus",
  SF: "stratus fractus", AS: "altostratus", AC: "altocumulus", ACC: "altocumulus castellanus", CI: "cirrus", CS: "cirrostratus", CC: "cirrocumulus",
};
/** How the pressure moved over the past 3 hours, by code figure. */
const PRESSURE_CHANGE = [
  "increasing, then decreasing", "increasing, then steady, or increasing then increasing more slowly", "increasing steadily or unsteadily",
  "decreasing or steady, then increasing, or increasing then increasing more rapidly", "steady", "decreasing, then increasing",
  "decreasing, then steady, or decreasing then decreasing more slowly", "decreasing steadily or unsteadily",
  "steady or increasing, then decreasing, or decreasing then decreasing more rapidly",
];
const AMOUNT = { FEW: "few", SCT: "scattered", BKN: "broken", OVC: "overcast" };
const LIGHTNING = { IC: "in cloud", CC: "cloud to cloud", CG: "cloud to ground", CA: "cloud to air" };
const FREQUENCY = { OCNL: "Occasional", FRQ: "Frequent", CONS: "Continuous" };
const DEPOSIT = ["clear and dry", "damp", "wet or water patches", "rime or frost", "dry snow", "wet snow", "slush", "ice", "compacted or rolled snow", "frozen ruts or ridges"];
const EXTENT = { 1: "on 10% or less of the runway", 2: "on 11 to 25% of the runway", 5: "on 26 to 50% of the runway", 9: "on 51 to 100% of the runway" };
const BRAKING = ["poor", "medium to poor", "medium", "medium to good", "good"];
const SM_IN_M = 1609.344;

const thousands = (n) => n.toLocaleString("en-US");
const feet = (hundreds) => `${thousands(Number(hundreds) * 100)} ft`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ordinal = (n) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
const direction = (d) => COMPASS[d] ?? null;

/** "-SHRA" → "Light rain showers"; null when the group is not present weather. */
export function weatherText(code) {
  const m = code.match(/^([+-]|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)*)$/);
  if (!m || (!m[2] && !m[3])) return null;
  const [, sign, descriptor, rest] = m;
  const kinds = rest.match(/../g) ?? [];
  if (sign === "+" && descriptor === undefined && kinds.join("") === "FC") return "Tornado or waterspout";
  const precip = kinds.some((k) => PRECIPITATION.has(k));
  const intensity = sign === "-" ? "light " : sign === "+" ? "heavy " : precip && sign !== "VC" ? "moderate " : "";
  const names = kinds.map((k) => PHENOMENA[k]).join(" and ");
  const vicinity = sign === "VC" ? " in the vicinity, 5 to 10 miles from the station" : "";
  let text;
  if (descriptor === "TS") text = names ? `thunderstorm with ${intensity}${names}` : "thunderstorm, no precipitation at the station";
  else if (descriptor === "SH") text = names ? `${intensity}${names} showers` : "showers";
  else if (descriptor) text = `${intensity}${DESCRIPTORS[descriptor]} ${names}`;
  else text = `${intensity}${names}`;
  if (sign === "VC" && descriptor === "TS" && !names) text = "thunderstorm";
  return capital(text + vicinity);
}

function visibilityMiles(text) {
  const m = text.match(/^([PM])?(?:(\d{1,2}) )?(\d{1,3})(?:\/(\d{1,2}))?SM$/);
  if (!m) return null;
  const value = (m[2] ? Number(m[2]) : 0) + (m[4] ? Number(m[3]) / Number(m[4]) : Number(m[3]));
  return { value, qualifier: m[1] ?? "" };
}

function miles(text) {
  return text.replace(/SM$/, "").replace(/^[PM]/, "");
}

const inNorthAmerica = (station) => /^[KCPT]/.test(station ?? "K");

/** Runway state "R24L/290145", "R26/CLRD70", "R88/190065"; null when the group is not one. */
function runwayState(token) {
  const m = token.match(/^R(\d{2}[LCR]?)\/(?:CLRD|([\d/])([1259/])(\d\d|\/\/))(\d\d|\/\/)$/);
  if (!m || m[4] === "91" || ["96", "97", "98"].includes(m[5])) return null;
  const [, code, deposit, extent, depth, friction] = m;
  const number = Number(code);
  // The old two-digit form adds 50 for the right runway: "74" is 24R.
  const runway = code === "88" ? "All runways" : code === "99" ? "Runway state repeated from the last report" : `Runway ${number > 50 && number < 87 ? `${String(number - 50).padStart(2, "0")}R` : code}`;
  const parts = [];
  if (deposit === undefined) parts.push("cleared");
  else if (deposit === "0") parts.push(DEPOSIT[0]);
  else {
    if (`${deposit}${extent}${depth}${friction}` === "//////") return `${runway}: state not reported`;
    const mm = Number(depth);
    parts.push(`${deposit === "/" ? "deposit not reported" : DEPOSIT[deposit]}${EXTENT[extent] ? ` ${EXTENT[extent]}` : ""}`);
    parts.push(depth === "//" ? "depth not reported" : depth === "99" ? "runway not in use" : depth === "98" ? "40 cm or more deep"
      : mm === 0 ? "less than 1 mm deep" : mm <= 90 ? `${mm} mm deep` : `${10 + (mm - 92) * 5} cm deep`);
  }
  if (friction === "//") parts.push("braking not reported");
  else if (friction === "99") parts.push("braking reading unreliable");
  else parts.push(Number(friction) > 90 ? `braking action ${BRAKING[Number(friction) - 91]}` : `friction coefficient ${(Number(friction) / 100).toFixed(2)}`);
  return `${runway}: ${parts.join(", ")}`;
}

/** What an automatic station writes when a sensor gave nothing; null for anything else. */
function notMeasured(token, state) {
  if (/^\/+(KT|MPS)$/.test(token)) return "Wind not measured";
  if (token === "//") return "Present weather not measured";
  if (token === "RE//") return "Recent weather not measured";
  if (token === "////" || token === "////SM") { state.visUnknown = true; return "Visibility not measured"; }
  if (/^[AQ]\/{4}$/.test(token)) return "Pressure not measured";
  if (token === "/////" || token === "///") return "Temperature and dew point not measured";
  const cloud = token.match(/^(?:\/{6}|\/{9}|\/{3,6}(CB|TCU))$/);
  if (!cloud) return null;
  state.cloudUnknown = true;
  return cloud[1] ? `${capital(CLOUD_TYPE[cloud[1]])} detected, amount and height not measured` : "Cloud not measured";
}

/** One body or trend group of a METAR, or one group of a TAF; null when it is not one. `state` tracks what the report has said so far. */
export function bodyGroup(token, state) {
  let m;
  if (!state.station && !state.time && /^[A-Z][A-Z0-9]{3}$/.test(token)) {
    state.station = token;
    return "Station: ICAO airport identifier";
  }
  if (!state.time && (m = token.match(/^(\d{2})(\d{2})(\d{2})Z$/))) {
    state.time = true;
    state.hour = (Number(m[2]) + (Number(m[3]) >= 45 ? 1 : 0)) % 24;
    return `Observed on the ${ordinal(Number(m[1]))} at ${m[2]}:${m[3]} UTC`;
  }
  if (token === "AUTO") return "Fully automated report, no human observer";
  if (token === "COR") return "Corrected report, replacing one sent with an error";
  if (/^CC[A-Z]$/.test(token)) return "Corrected report";
  if (token === "NIL") return "No report was made";
  if ((m = token.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) {
    const unit = m[4] === "KT" ? "kt" : "m/s";
    state.wind = true;
    if (m[1] === "000" && Number(m[2]) === 0) return "Wind calm";
    const from = m[1] === "VRB" ? "Wind variable in direction" : `Wind from ${m[1]}° true`;
    return `${from} at ${Number(m[2])} ${unit}${m[3] ? `, gusting to ${Number(m[3])} ${unit}` : ""}`;
  }
  if (state.wind && (m = token.match(/^(\d{3})V(\d{3})$/))) return `Wind direction varying between ${m[1]}° and ${m[2]}°`;
  if (token === "CAVOK") {
    state.vis = 10; state.visText = "10 km or more"; state.cavok = true; state.ceiling = undefined; state.clouds = true;
    return "Ceiling and visibility OK: visibility 10 km or more, no cloud below 5,000 ft or the highest minimum sector altitude, no weather significant to aviation";
  }
  if ((m = visibilityMiles(token))) {
    state.vis = m.value;
    const said = m.qualifier === "P" ? "more than " : m.qualifier === "M" ? "less than " : "";
    // US stations stop at 10 miles, Canadian ones report any value.
    state.visText = `${said}${miles(token)} mile${m.value > 1 ? "s" : ""}${token === "10SM" && !/^C/.test(state.station) ? " or more" : ""}`;
    return `Visibility ${state.visText.replace("mile", "statute mile")}`;
  }
  if ((m = token.match(/^(\d{1,2})KM$/))) {
    state.vis = Number(m[1]) * 1000 / SM_IN_M;
    state.visText = `${Number(m[1])} km`;
    return `Visibility ${state.visText}`;
  }
  if ((m = token.match(/^(\d{4})(NDV)?$/)) && state.vis === undefined) {
    const metres = Number(m[1]);
    state.vis = metres === 9999 ? 10 : metres / SM_IN_M;
    const text = metres === 9999 ? "10 km or more" : metres === 0 ? "less than 50 m" : `${thousands(metres)} m`;
    state.visText = text;
    return `Visibility ${text}${m[2] ? ", no directional variation (automated report)" : ""}`;
  }
  if ((m = token.match(/^(\d{4})(N|NE|E|SE|S|SW|W|NW)$/))) return `Minimum visibility ${thousands(Number(m[1]))} m to the ${direction(m[2])}`;
  if ((m = token.match(/^R(\d{2}[LCR]?)\/([PM])?(\d{4})(?:V([PM])?(\d{4}))?(FT)?\/?([UDN])?$/))) {
    const unit = m[6] ? "ft" : "m";
    const value = (q, v) => `${q === "P" ? "more than " : q === "M" ? "less than " : ""}${thousands(Number(v))} ${unit}`;
    const range = m[5] ? `varying from ${value(m[2], m[3])} to ${value(m[4], m[5])}` : value(m[2], m[3]);
    return `Runway visual range on runway ${m[1]}: ${range}${m[7] ? `, ${TENDENCY[m[7]]}` : ""}`;
  }
  if (token === "NSW") return "No significant weather";
  if (token.startsWith("RE") && weatherText(token.slice(2))) return `Recent weather: ${weatherText(token.slice(2)).toLowerCase()}, in the recent past`;
  const weather = weatherText(token);
  // "Vicinity" is 5 to 10 miles in North America only.
  if (weather) return inNorthAmerica(state.station) ? weather : weather.replace(/, 5 to 10 miles from the station$/, " of the airport");
  const runway = runwayState(token);
  if (runway) return runway;
  if ((m = token.match(/^(FEW|SCT|BKN|OVC)(\d{3}|\/\/\/)(CB|TCU|\/\/\/)?$/))) state.clouds = true;
  if (m && m[2] === "///") {
    if (m[1] === "BKN" || m[1] === "OVC") state.cloudUnknown = true;
    return `${COVER[m[1]]}${CLOUD_TYPE[m[3]] ? ` of ${CLOUD_TYPE[m[3]]}` : ""}, height not reported`;
  }
  if (m) {
    const base = Number(m[2]) * 100;
    const isCeiling = (m[1] === "BKN" || m[1] === "OVC") && state.ceiling === undefined;
    if (isCeiling) state.ceiling = base;
    return `${COVER[m[1]]}${CLOUD_TYPE[m[3]] ? ` of ${CLOUD_TYPE[m[3]]}` : ""} at ${feet(m[2])}${isCeiling ? ": the ceiling" : ""}${m[3] === "///" ? ", cloud type not measured" : ""}`;
  }
  if ((m = token.match(/^VV(\d{3}|\/\/\/)$/))) {
    state.clouds = true;
    if (m[1] === "///") { state.cloudUnknown = true; return "Sky obscured, vertical visibility not given"; }
    if (state.ceiling === undefined) state.ceiling = Number(m[1]) * 100;
    return `Sky obscured, vertical visibility ${feet(m[1])}: an indefinite ceiling`;
  }
  if (/^(SKC|CLR|NSC|NCD)$/.test(token)) state.clouds = true;
  if (token === "SKC") return "Sky clear (observer)";
  if (token === "CLR" && /^C/.test(state.station)) return "No clouds detected (automated station)";
  if (token === "CLR") return "No clouds detected at or below 12,000 ft (automated station)";
  if (token === "NSC") return "No significant cloud: none below 5,000 ft";
  if (token === "NCD") return "No cloud detected (automated report)";
  if ((m = token.match(/^(M?\d{2})\/(M?\d{2}|\/\/)?$/)) && !state.temp) {
    state.temp = true;
    const c = (t) => t === "M00" ? "just below 0 °C" : `${t.startsWith("M") ? "−" : ""}${Number(t.replace("M", ""))} °C`;
    return `Temperature ${c(m[1])}, dew point ${m[2] && m[2] !== "//" ? c(m[2]) : "missing"}`;
  }
  if ((m = token.match(/^A(\d{2})\.?(\d{2})$/))) return `Altimeter ${m[1]}.${m[2]} inHg`;
  if ((m = token.match(/^Q(\d{4})$/))) return `QNH ${Number(m[1])} hPa`;
  if ((m = token.match(/^(FM|TL|AT)(\d{2})(\d{2})$/))) return `${{ FM: "From", TL: "Until", AT: "At" }[m[1]]} ${m[2]}:${m[3]} UTC`;
  return notMeasured(token, state);
}

/** Wind shear on a runway takes two or three words: "WS R18L", "WS RWY33", "WS ALL RWY". Returns [group, meaning, tokens used] or null. */
function windShear(tokens, i) {
  const [t, next, after] = tokens.slice(i, i + 3);
  const one = `${t} ${next ?? ""}`.match(/^WS(?:\/| )R(?:WY)?(\d{2}[LCR]?)\b/);
  const where = one ? `runway ${one[1]}` : t === "WS" && next === "ALL" && after === "RWY" ? "all runways" : null;
  if (!where) return null;
  const used = !one ? 3 : t === "WS" ? 2 : 1;
  return [tokens.slice(i, i + used).join(" "), `Wind shear reported on the takeoff or landing path of ${where}`, used];
}

// MARK: Remarks

const inches = (digits) => `${(Number(digits) / 100).toFixed(2)} inch`;
const tenths = (sign, digits) => `${sign === "1" ? "−" : ""}${(Number(digits) / 10).toFixed(1)} °C`;
const sector = (word) => word && word.replace(/,$/, "").split(/[-/]/).map(direction);

/** Where a cloud, storm or lightning is, from token `i`: "DSNT NE-S", "TO W", "ALQDS", "W AND NW", "VC". Returns { text, used } or null. */
function place(tokens, i) {
  const at = i;
  const far = tokens[i] === "DSNT";
  if (far || tokens[i] === "TO") i++;
  let where = null;
  if (tokens[i] === "OHD") { where = "overhead"; i++; }
  else if (/^ALL?QDS$/.test(tokens[i])) { where = "in all quadrants"; i++; }
  else if (tokens[i] === "ALL" && tokens[i + 1] === "QUADS") { where = "in all quadrants"; i += 2; }
  else if (tokens[i] === "VC") { where = "in the vicinity"; i++; }
  else {
    const said = [];
    while (sector(tokens[i])?.every(Boolean)) {
      said.push(sector(tokens[i]).join(" through "));
      i += tokens[i + 1] === "AND" && sector(tokens[i + 2])?.every(Boolean) ? 2 : 1;
    }
    if (said.length) where = `to the ${said.join(" and ")}`;
  }
  if (!where) return null;
  let text = `${far ? "more than 10 miles away, " : ""}${where}`;
  if (tokens[i] === "MOV" && direction(tokens[i + 1])) { text += `, moving ${direction(tokens[i + 1])}`; i += 2; }
  return { text, used: i - at };
}

/** A distance in miles that can take two tokens, "1 1/2", or a range, "5/8V1 1/8". Returns { low, high, used } or null. */
function remarkMiles(tokens, i) {
  const number = String.raw`(?:\d{1,2} \d\/\d{1,2}|M?\d\/\d{1,2}|\d{1,2})`;
  for (const used of [3, 2, 1]) {
    if (i + used > tokens.length) continue;
    const m = tokens.slice(i, i + used).join(" ").match(new RegExp(`^(${number})(?:V(${number}))?(?:SM)?$`));
    if (m) return { low: m[1].replace("M", "less than "), high: m[2], used };
  }
  return null;
}
const mileWord = (text) => /^(less than )?(1|\d\/\d{1,2})$/.test(text) ? "mile" : "miles";

/** VIS, TWR VIS, SFC VIS and CIG with a range, a direction or a runway. */
function visibilityOrCeiling(tokens, i) {
  const done = (used, text) => [tokens.slice(i, i + used).join(" "), text, used];
  const runway = (word) => word?.match(/^R(?:WY|NW)?(\d{2}[LCR]?)$/)?.[1];
  const t = tokens[i];
  if (t === "CIG") {
    const range = tokens[i + 1]?.match(/^(\d{3})V(\d{3})$/), one = tokens[i + 1]?.match(/^\d{3}$/);
    if (range) return done(2, `Ceiling varying between ${feet(range[1])} and ${feet(range[2])}`);
    const at = runway(tokens[i + 2]) ? `runway ${runway(tokens[i + 2])}` : direction(tokens[i + 2]) ? `the ${direction(tokens[i + 2])}` : null;
    return one && at ? done(3, `Ceiling ${feet(one[0])} at ${at}`) : null;
  }
  const from = { TWR: "from the control tower", SFC: "at the surface" }[t];
  const start = from && tokens[i + 1] === "VIS" ? i + 2 : t === "VIS" ? i + 1 : 0;
  if (!start) return null;
  const toward = sector(tokens[start])?.every(Boolean) ? sector(tokens[start]).join(" through ") : null;
  const value = remarkMiles(tokens, start + (toward ? 1 : 0));
  if (!value) return null;
  let used = start - i + (toward ? 1 : 0) + value.used;
  const said = value.high ? `varying between ${value.low} and ${value.high} statute miles` : `${value.low} statute ${mileWord(value.low)}`;
  const strip = runway(tokens[i + used]);
  if (strip) used++;
  // Without a direction, a runway, a tower or a range the number has no stated meaning.
  if (!from && !toward && !strip && !value.high) return null;
  return done(used, `Visibility ${said}${from ? ` ${from}` : ""}${toward ? ` to the ${toward}` : ""}${strip ? ` at runway ${strip}` : ""}`);
}

/** The additive groups of US reports: precipitation, snow, ice, temperature extremes and pressure tendency. Cloud types and sunshine are only named. */
function usAdditive(t, hour) {
  let m;
  const span = hour === undefined || hour % 3 ? "3 or 6 hours" : hour % 6 ? "3 hours" : "6 hours";
  if ((m = t.match(/^P(\d{4})$/))) return m[1] === "0000" ? "Less than 0.01 inch of precipitation since the last hourly report" : `${inches(m[1])} of precipitation since the last hourly report`;
  if (t === "6////") return `Precipitation in the past ${span}, amount not measured`;
  if ((m = t.match(/^6(\d{4})$/))) return m[1] === "0000" ? `Less than 0.01 inch of precipitation in the past ${span}` : `${inches(m[1])} of precipitation in the past ${span}`;
  if (t === "7////") return "Precipitation in the past 24 hours, amount not measured";
  if ((m = t.match(/^7(\d{4})$/))) return m[1] === "0000" ? "Less than 0.01 inch of precipitation in the past 24 hours" : `${inches(m[1])} of precipitation in the past 24 hours`;
  if ((m = t.match(/^([12])([01])(\d{3})$/))) return `${m[1] === "1" ? "Highest" : "Lowest"} temperature in the past 6 hours ${tenths(m[2], m[3])}`;
  if ((m = t.match(/^4([01])(\d{3})([01])(\d{3})$/))) return `Highest temperature in the past 24 hours ${tenths(m[1], m[2])}, lowest ${tenths(m[3], m[4])}`;
  if ((m = t.match(/^5([0-8])(\d{3})$/))) {
    const code = Number(m[1]), change = (Number(m[2]) / 10).toFixed(1);
    const now = m[2] === "000" ? "Pressure the same as 3 hours ago" : code === 4 ? `Pressure within ${change} hPa of 3 hours ago` : `Pressure ${change} hPa ${code < 4 ? "higher" : "lower"} than 3 hours ago`;
    return `${now}: ${PRESSURE_CHANGE[code]}`;
  }
  if ((m = t.match(/^4\/(\d{3})$/))) return `Snow depth on the ground ${Number(m[1])} ${Number(m[1]) === 1 ? "inch" : "inches"}`;
  if ((m = t.match(/^933(\d{3})$/))) return `Snow on the ground holds ${(Number(m[1]) / 10).toFixed(1)} inches of water`;
  if (/^98\d{3}$/.test(t)) return "Duration of sunshine, in code";
  if (/^8\/[\d/]{3}$/.test(t)) return "Cloud types, in code";
  if ((m = t.match(/^I([136])(\d{3})$/))) return `${m[2] === "000" ? "Less than 0.01 inch" : inches(m[2])} of ice built up in the past ${m[1] === "1" ? "hour" : `${m[1]} hours`}`;
  return null;
}

/** Remark phrases, longest first; each returns [group, meaning, tokens used] or null. */
function remark(tokens, i, { station, hour }) {
  const t = tokens[i], next = tokens[i + 1], after = tokens[i + 2];
  let m;
  // US bases abroad write the US remarks too; their reports carry AO1 or AO2.
  const american = /^(K|P|TJ|TI)/.test(station ?? "K") || !/^C/.test(station) && tokens.some((word) => /^A[O0][12]A?$/.test(word));
  if (/^A[O0]2A?$/.test(t)) return [t, "Automated station with a precipitation discriminator: it tells liquid from frozen or freezing precipitation", 1];
  if (/^A[O0]1A?$/.test(t)) return [t, "Automated station without a precipitation discriminator", 1];
  if ((m = t.match(/^SLP(\d{3})$/))) {
    const tenths = Number(m[1]);
    const hPa = (tenths >= 500 ? 9000 + tenths : 10000 + tenths) / 10;
    return [t, `Sea level pressure ${hPa.toFixed(1)} hPa`, 1];
  }
  if (t === "SLPNO") return [t, "Sea level pressure not available", 1];
  if ((m = t.match(/^T([01])(\d{3})(?:([01])(\d{3}))?$/))) {
    const c = (sign, v) => `${sign === "1" ? "−" : ""}${(Number(v) / 10).toFixed(1)} °C`;
    return [t, `Temperature ${c(m[1], m[2])}${m[3] ? `, dew point ${c(m[3], m[4])}` : ""}, to the tenth`, 1];
  }
  if (t === "PK" && next === "WND" && (m = after?.match(/^(\d{3})(\d{2,3})\/(\d{2})?(\d{2})$/))) {
    const at = m[3] ? `${m[3]}:${m[4]} UTC` : `${Number(m[4])} minutes past the hour`;
    return [`PK WND ${after}`, `Peak wind ${Number(m[2])} kt from ${m[1]}° at ${at}`, 3];
  }
  if (t === "WSHFT" && (m = next?.match(/^(\d{2})?(\d{2})$/))) {
    const fropa = after === "FROPA";
    return [`WSHFT ${next}${fropa ? " FROPA" : ""}`, `Wind shift at ${m[1] ? `${m[1]}:${m[2]} UTC` : `${Number(m[2])} minutes past the hour`}${fropa ? ", from a frontal passage" : ""}`, fropa ? 3 : 2];
  }
  if (SENSORS[t]) return [t, SENSORS[t], 1];
  if (t === "$") return [t, "The automated station has detected that it needs maintenance", 1];
  if (t === "VISNO" || t === "CHINO") {
    const spot = next?.match(/^(?:RWY|RNW)(\d{2}[LCR]?)?$/) ? (/\d/.test(next) ? 2 : /^\d{2}[LCR]?$/.test(after) ? 3 : 1) : 1;
    return [tokens.slice(i, i + spot).join(" "), `Second ${t === "VISNO" ? "visibility" : "ceiling"} sensor not operating${spot > 1 ? ` at runway ${tokens[i + spot - 1].replace(/^R\D+/, "")}` : ""}`, spot];
  }
  // "SF5SC1AC1": type and eighths of each layer, the lowest first. Together they can exceed 8.
  if (/^C/.test(station) && /^(?:(?:ACC|TCU|CB|CU|CF|SC|NS|ST|SF|AS|AC|CI|CS|CC)[1-8])+$/.test(t)) {
    const layers = [...t.matchAll(/([A-Z]+)(\d)/g)].map(([, type, eighths]) => `${CANADA_CLOUD[type]} ${eighths}/8`);
    return [t, `Cloud ${layers.length > 1 ? "layers from the lowest up" : "layer"}: ${layers.join(", ")}`, 1];
  }
  const additive = american && usAdditive(t, hour);
  if (additive) return [t, additive, 1];
  if (american && (m = t.match(/^T([01])(\d{3})\/{4}$/))) return [t, `Temperature ${tenths(m[1], m[2])}, to the tenth, dew point missing`, 1];
  if (t === "SNINCR" && (m = next?.match(/^(\d+)\/(\d+)$/))) return [`${t} ${next}`, `Snow increasing rapidly: ${m[1]} in. in the past hour, ${m[2]} in. on the ground`, 2];
  if (american && t === "FIRST") return [t, "First report from the station", 1];
  if (american && t === "LAST") return [t, "Last report from the station", 1];
  // Lightning: "LTG DSNT W", "OCNL LTGICCG OHD".
  const often = FREQUENCY[t] ? 1 : 0;
  if ((m = tokens[i + often]?.match(/^LTG((?:IC|CC|CG|CA)*)$/))) {
    const spot = place(tokens, i + often + 1);
    const kinds = m[1].match(/../g)?.map((k) => LIGHTNING[k]).join(", ");
    const said = `${often ? `${FREQUENCY[t]} lightning` : "Lightning"}${kinds ? ` (${kinds})` : ""}`;
    if (spot || often || kinds) {
      const used = often + 1 + (spot?.used ?? 0);
      return [tokens.slice(i, i + used).join(" "), `${said}${spot ? ` ${spot.text}` : ""}`, used];
    }
  }
  if (REMARK_CLOUD[t]) {
    const spot = place(tokens, i + 1);
    if (spot) return [tokens.slice(i, i + 1 + spot.used).join(" "), `${REMARK_CLOUD[t]} ${spot.text}`, 1 + spot.used];
    if (t === "VIRGA" || t === "ACSL") return [t, REMARK_CLOUD[t].replace(/,$/, ""), 1];
  }
  // Weather away from the station: "SHRA DSNT N".
  const away = weatherText(t) && place(tokens, i + 1);
  if (away) return [tokens.slice(i, i + 1 + away.used).join(" "), `${capital(weatherText(t).replace(/^Moderate /, ""))} ${away.text}`, 1 + away.used];
  const seen = visibilityOrCeiling(tokens, i);
  if (seen) return seen;
  if ((m = t.match(/^(FEW|SCT|BKN|OVC)(\d{3})?$/)) && next === "V" && AMOUNT[after]) {
    return [`${t} V ${after}`, `Cloud cover${m[2] ? ` at ${feet(m[2])}` : ""} varying between ${AMOUNT[m[1]]} and ${AMOUNT[after]}`, 3];
  }
  if (american && /^[A-Z]{2,4}$/.test(t) && weatherText(t) && (m = next?.match(/^(FEW|SCT|BKN|OVC)(\d{3})$/))) {
    return [`${t} ${next}`, `${weatherText(t)} hiding part of the sky: ${AMOUNT[m[1]]}, ${m[2] === "000" ? "from the surface" : `at ${feet(m[2])}`}`, 2];
  }
  if (t === "DENSITY" && /^ALT(ITUDE)?$/.test(next) && (m = after?.match(/^(-?)(\d+)FT$/))) {
    return [`${t} ${next} ${after}`, `Density altitude ${m[1] ? "−" : ""}${thousands(Number(m[2]))} ft`, 3];
  }
  if ((m = t.match(/^QFE(\d{3})(?:\/(\d{3,4}))?$/))) {
    const first = `${m[1]} ${Number(m[1]) < 800 ? "mmHg" : "hPa"}`;
    return [t, `QFE, the pressure at airport level: ${first}${m[2] ? ` or ${Number(m[2])} hPa` : ""}`, 1];
  }
  if (/^(A\d{4}|Q\d{4})$/.test(t)) return [t, bodyGroup(t, {}), 1];
  // Beginning and ending of precipitation or thunderstorms: "RAB05E30", "TSB25", "SNE12".
  if (/^(?:(?:[+-]|VC)?(?:SH|FZ|TS)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP)*[BE]\d{2,4})+$/.test(t) && /[BE]\d/.test(t)) {
    const parts = [...t.matchAll(/((?:[+-])?(?:SH|FZ|TS)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP)*)?([BE])(\d{2,4})/g)];
    let kind = "";
    const said = parts.map(([, k, be, time]) => {
      if (k) kind = k;
      const when = time.length === 4 ? `${time.slice(0, 2)}:${time.slice(2)} UTC` : `${Number(time)} minutes past the hour`;
      const name = kind === "TS" ? "thunderstorm" : (weatherText(kind) ?? kind).toLowerCase().replace(/^moderate /, "");
      return `${name} ${be === "B" ? "began" : "ended"} at ${when}`;
    });
    if (parts.length && parts.map((p) => p[0]).join("") === t) return [t, capital(said.join("; ")), 1];
  }
  return null;
}

// MARK: Report

const NOT_READ = "Not read";

/**
 * Reads a raw METAR or SPECI group by group and never throws: a group it does not know is the row [group, "Not read", true].
 * Returns { rows: [[group, meaning]], category, ceiling (ft), vis (SM), visText, clouds, cavok, ... }; the category is the one of AIM 7-1-7,
 * null when the visibility or the clouds are missing or not measured, unless the other one alone makes it LIFR.
 */
export function readReport(raw) {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  const rows = [];
  const body = {};
  let state = body;
  let i = 0;
  const take = (read) => { rows.push([read[0], read[1]]); i += read[2]; };
  if (tokens[0] === "METAR") take(["METAR", "Routine report", 1]);
  else if (tokens[0] === "SPECI") take(["SPECI", "Special report, issued between routine reports when the weather changes", 1]);
  while (i < tokens.length) {
    const t = tokens[i];
    if (t === "RMK") {
      take([t, "Remarks follow", 1]);
      while (i < tokens.length) {
        const read = remark(tokens, i, body);
        if (read) take(read);
        else rows.push([tokens[i++], NOT_READ, true]);
      }
      break;
    }
    if (t === "NOSIG") { take([t, "Trend: no significant change expected in the next 2 hours", 1]); continue; }
    if (t === "TEMPO" || t === "BECMG") {
      take([t, t === "TEMPO" ? "Trend: temporary change expected within the next 2 hours, to:" : "Trend: gradual change (becoming) expected within the next 2 hours, to:", 1]);
      state = { station: body.station ?? true, time: true };
      continue;
    }
    // "1 1/2SM": a whole number and a fraction in two tokens.
    const split = /^\d{1,2}$/.test(t) && /^\d\/\d{1,2}SM$/.test(tokens[i + 1] ?? "") && state.time;
    const group = split ? `${t} ${tokens[i + 1]}` : t;
    const shear = windShear(tokens, i);
    const meaning = shear ? null : bodyGroup(group, state);
    if (shear) take(shear);
    else if (meaning) take([group, meaning, split ? 2 : 1]);
    else rows.push([tokens[i++], NOT_READ, true]);
  }
  // A group the report leaves out is as unknown as one written with slashes.
  if (body.vis === undefined) body.visUnknown = true;
  if (!body.clouds) body.cloudUnknown = true;
  return { ...body, rows, category: flightCategory(body) };
}

/** The same rows and category as readReport, for pages that need every group decoded: throws on a group it does not know. */
export function decodeReport(raw) {
  const { rows, category } = readReport(raw);
  const unread = rows.find((row) => row[2]);
  if (unread) throw new Error(`Unknown group "${unread[0]}" in: ${raw}`);
  return { rows, category };
}

/** AIM 7-1-7: LIFR, IFR, MVFR or VFR from the lowest ceiling (ft) and visibility (SM); null when neither is known. */
export function flightCategory({ ceiling, vis, visUnknown, cloudUnknown }) {
  if (ceiling === undefined && vis === undefined) return null;
  const c = ceiling ?? Infinity, v = vis ?? Infinity;
  if (c < 500 || v < 1) return "LIFR";
  // What was not measured can only make it worse, so nothing better than LIFR is certain.
  if (visUnknown && vis === undefined || cloudUnknown && ceiling === undefined) return null;
  if (c < 1000 || v < 3) return "IFR";
  if (c <= 3000 || v <= 5) return "MVFR";
  return "VFR";
}

export const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const childUrl = (slug) => `/tools/metar-codes/${slug}.html`;

/** The decoded report: the raw text, then one row per group, with the AIM 7-1-7 flight category. */
export function renderReport({ station, name, date, raw }) {
  const { rows, category } = decodeReport(raw);
  const pill = category ? `<span class="cat cat-${category.toLowerCase()}" title="Flight category by AIM 7-1-7">${category}</span>` : "";
  return `<figure class="mc-report">
            <figcaption><span><b>${escape(station)}</b>${name ? ` ${escape(name)}` : ""} · ${escape(date)}</span>${pill}</figcaption>
            <p class="mc-raw">${escape(raw)}</p>
            <table class="mc-rows"><tbody>
              ${rows.map(([g, m]) => `<tr><th scope="row">${escape(g)}</th><td>${escape(m)}</td></tr>`).join("\n              ")}
            </tbody></table>
          </figure>`;
}

/** The hub key: one table per group of codes; a code links only when its page exists. */
export function renderKey(codes, groups, children) {
  const pages = new Set(children.map((c) => c.slug));
  return groups.map((group) => `<section class="mc-group" aria-labelledby="g-${group.id}">
          <h2 id="g-${group.id}">${escape(group.title)}</h2>
          <div class="scroll"><table class="codes mc-key"><thead><tr><th scope="col">Code</th><th scope="col">Meaning</th></tr></thead><tbody>
            ${codes.filter((c) => c.group === group.id).map((c) => {
              const code = c.slug && pages.has(c.slug) ? `<a href="${childUrl(c.slug)}"><code>${escape(c.code)}</code></a>` : `<code>${escape(c.code)}</code>`;
              return `<tr><th scope="row">${code}</th><td>${escape(c.meaning)}</td></tr>`;
            }).join("\n            ")}
          </tbody></table></div>
        </section>`).join("\n        ");
}

/** Links to the hub and to the related child pages of `record`, then any related guides. */
export function renderSiblings(record, children) {
  const bySlug = new Map(children.map((c) => [c.slug, c]));
  const links = [`<a href="/tools/metar-codes.html">All METAR codes</a>`]
    .concat(record.related.filter((s) => bySlug.has(s)).map((s) => `<a href="${childUrl(s)}">${escape(bySlug.get(s).h1)}</a>`))
    .concat((record.guides ?? []).map(([href, text]) => `<a href="${href}">${escape(text)}</a>`));
  return `<p class="mc-links">${links.join("")}</p>`;
}

/** The body of a child page below its header, in the order of the plan; `product` is the shared product block. */
export function renderChild(record, children, product) {
  const code = escape(record.code);
  const section = (title, html) => `<section>
          <h2>${title}</h2>
          ${html}
        </section>`;
  const list = (items) => `<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  const looks = record.lookAlikes.map(([other, text]) => {
    const page = children.find((c) => c.code === other);
    const name = page ? `<a href="${childUrl(page.slug)}"><code>${escape(other)}</code></a>` : `<code>${escape(other)}</code>`;
    return `<li>${name}: ${text}</li>`;
  });
  const faq = record.faq.map(({ q, a }) => `<details>
            <summary>${escape(q)}</summary>
            <p>${a}</p>
          </details>`).join("\n          ");
  return [
    section(`What ${code} means`, `${record.meaning}
          <p class="mc-format"><span>Format</span> ${record.format}</p>`),
    section(`${code} in a real METAR`, `${record.examples.map(renderReport).join("\n          ")}${record.exampleNote ? `
          <p>${record.exampleNote}</p>` : ""}`),
    product,
    section(record.criteriaTitle ?? `When ${code} is reported`, list(record.criteria)),
    record.usIcao ? section("US and ICAO differences", list(record.usIcao)) : "",
    section(`Codes that look like ${code}`, `<ul>${looks.join("")}</ul>`),
    section("What it means for your flight", record.flight),
    `<section class="faq" aria-labelledby="faq-title">
          <h2 id="faq-title">FAQ</h2>
          ${faq}
        </section>`,
    section("More METAR codes", renderSiblings(record, children)),
  ].filter(Boolean).join("\n        ");
}

function start() {
  const search = document.getElementById("mc-search");
  if (!search) return;
  const rows = [...document.querySelectorAll(".mc-key tbody tr")].map((tr) => ({ tr, text: tr.textContent.toLowerCase() }));
  const groups = [...document.querySelectorAll(".mc-group")];
  const empty = document.getElementById("mc-empty");
  search.addEventListener("input", () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const { tr, text } of rows) tr.hidden = !words.every((w) => text.includes(w));
    for (const g of groups) g.hidden = !g.querySelector("tbody tr:not([hidden])");
    empty.hidden = groups.some((g) => !g.hidden);
  });
}

if (typeof document !== "undefined") start();
