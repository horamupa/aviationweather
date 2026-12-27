// Flight risk assessment tool: the FAA Safety Team's points added up, what brings the score down, the weather rows answered from the last METARs, and the sheet to print.

import { airportField, loadAirports, searchAirports } from "./airport-route.js";
import { APPROACHES, APPROACH_FIX, BANDS, EDGE_ADVICE, GROUPS, HAZARDS, RANGES } from "./flight-risk-assessment-tool-data.js";

// MARK: Score

/// Answers: { plan: "vfr" | "ifr", hours: "under50" | "to100" | "over100", approach: id or "", yes: [ids of the ticked rows and hazards] }.
export const EXAMPLE = { plan: "vfr", hours: "to100", approach: "", yes: ["work", "night", "untowered", "vceiling"] };
export const HOURS = { under50: "Under 50", to100: "50 to 100", over100: "Over 100" };

const fits = ({ plan }, answers) => !plan || plan === answers.plan;
export const isOn = (id, { hours, yes }) => id === "type50" && hours === "under50" || yes.includes(id);
export const rangeOf = ({ plan, hours }) => RANGES[plan][hours === "over100" ? "over" : "under"];
const rowsOf = answers => GROUPS.filter(group => fits(group, answers)).flatMap(({ rows }) => rows);
const hazardsOf = answers => HAZARDS.filter(hazard => fits(hazard, answers) && isOn(hazard.id, answers));
const approachOf = ({ plan, approach }) => plan === "ifr" ? APPROACHES.find(({ id }) => id === approach) : undefined;

/// The total, its band, and the counted rows that raise and lower it.
export function score(answers) {
  const approach = approachOf(answers);
  const counted = [...rowsOf(answers).filter(({ id }) => isOn(id, answers)), ...approach ? [approach] : []];
  const total = counted.reduce((sum, { points }) => sum + points, 0), [from, to] = rangeOf(answers).moderate;
  return {
    total, band: total < from ? "low" : total > to ? "high" : "moderate",
    raised: counted.filter(({ points }) => points > 0), credits: counted.filter(({ points }) => points < 0),
  };
}

/// The flight without one of the rows that raise its score. Another approach takes the place of the one picked.
function without(id, answers) {
  if (APPROACHES.some(approach => approach.id === id)) return { ...answers, approach: "precision" };
  return { ...answers, hours: id === "type50" && answers.hours === "under50" ? "to100" : answers.hours, yes: answers.yes.filter(yes => yes !== id) };
}

/// What to change, the biggest drop first: { id, label, points, fix, total, band } with the score and the band after it.
export function fixes(answers) {
  return score(answers).raised.map(({ id, label, points, fix = APPROACH_FIX }) => {
    const { total, band } = score(without(id, answers));
    return { id, label, points, fix, total, band };
  }).sort((a, b) => a.total - b.total);
}

/// Rows that take points off and that a pilot can still do today.
export function credits(answers) {
  return rowsOf(answers).filter(({ id, credit }) => credit && !isOn(id, answers)).map(({ id, credit }) => {
    const { total, band } = score({ ...answers, yes: [...answers.yes, id] });
    return { id, fix: credit, total, band };
  });
}

// MARK: Weather

const RAD = Math.PI / 180;
/// An hourly report is late by then.
const OLD_MINUTES = 75;

/// Statute miles of the feed: "10+", "6+", "1 1/2", "M1/4" or a number. `null` without one.
export function miles(visibility) {
  const text = String(visibility ?? "").trim().replace(/^[<MP]/, "").replace(/\+$/, "");
  if (!/^(\d+(\.\d+)?|\d+\/[1-9]\d*|\d+ \d+\/[1-9]\d*)$/.test(text)) return null;
  return text.split(" ").reduce((sum, part) => { const [top, bottom = 1] = part.split("/"); return sum + top / bottom; }, 0);
}

/// Mean wind and its peak in knots; `from` is `null` for VRB, `sector` is [250, 310] for 250V310.
function windOf(body) {
  const [group, from, speed, gust, unit, start, end] = body.match(/(?<=Z (?:[A-Z]{3,4} )*)(VRB|\d{3})P?(\d{2,3})(?:GP?(\d{2,3}))?(KT|MPS)(?: (\d{3})V(\d{3}))?(?= |$)/) ?? [];
  if (!group) return null;
  const knots = text => Math.round(text * (unit === "MPS" ? 1.943844 : 1));
  return { group, from: from === "VRB" ? null : Number(from), speed: knots(speed), peak: Math.max(knots(speed), gust ? knots(gust) : 0), sector: start && from !== "VRB" ? [Number(start), Number(end)] : null };
}

/// Peak crosswind on the runway with the most headwind, rounded up to a tenth like the crosswind calculator: { ident, cross }. `null` without runways.
function runwayWind({ from, speed, peak, sector }, runways) {
  if (from === null) return runways.length ? { ident: runways[0].ident, cross: peak } : null;
  const turned = angle => (angle % 360 + 360) % 360, up = value => Math.ceil(value * 10 - 1e-9) / 10;
  return runways.map(({ ident, heading }) => {
    const isAcross = sector && [90, 270].some(turn => turned(heading + turn - sector[0]) <= turned(sector[1] - sector[0]));
    const cross = isAcross ? 1 : Math.max(...[from, ...sector ?? []].map(direction => Math.abs(Math.sin((direction - heading) * RAD))));
    return { ident, head: Math.round(speed * Math.cos((from - heading) * RAD)), cross: up(peak * cross) };
  }).sort((a, b) => b.head - a.head || a.cross - b.cross)[0] ?? null;
}

const NOT_GIVEN = { yes: null, seen: "" };

/// What one METAR answers, by row: { yes: true, false, or null when the report does not say, seen: the group behind it }.
export function weatherAnswers(report, airport) {
  const body = (report?.rawOb ?? "").split(/ (?:RMK|TEMPO|BECMG|NOSIG|INTER|PROB\d\d)\b/)[0], answers = {};
  const isClearAndGood = / CAVOK(?= |$)/.test(body);

  const wind = windOf(body);
  answers.wind = wind ? { yes: wind.peak > 15, seen: wind.group } : NOT_GIVEN;
  const side = wind && runwayWind(wind, airport.runways);
  answers.crosswind = side ? { yes: side.cross > 7, seen: `${wind.group}, ${side.cross} kt across runway ${side.ident}` }
    : wind && wind.peak <= 7 ? { yes: false, seen: wind.group } : NOT_GIVEN;

  const visibility = miles(report?.visib) ?? (isClearAndGood ? 10 : null);
  const visibilitySeen = body.match(/ ([MP]?(?:\d+ )?\d+(?:\/\d+)?SM|\d{4}(?:NDV)?|CAVOK)(?= |$)/)?.[1] ?? `${report?.visib} SM`;
  const lessThan = limit => visibility === null ? NOT_GIVEN : { yes: visibility < limit, seen: visibilitySeen };

  const clouds = [...body.matchAll(/ ((?:FEW|SCT|BKN|OVC|VV|\/\/\/)(\d{3}|\/\/\/)|CLR|SKC|NSC|NCD|CAVOK)(?=\D|$)/g)];
  const ceilings = clouds.filter(([, group]) => /^(BKN|OVC|VV)\d/.test(group)).map(([, group, height]) => ({ group, feet: height * 100 })).sort((a, b) => a.feet - b.feet);
  const isPartial = clouds.some(([, group]) => /^(BKN|OVC|VV|\/\/\/)\/|^\/\/\//.test(group));
  const cloudSeen = ceilings[0]?.group ?? clouds.map(([, group]) => group).join(" ");
  const lower = feet => ceilings[0]?.feet < feet ? { yes: true, seen: cloudSeen } : isPartial || !clouds.length ? NOT_GIVEN : { yes: false, seen: cloudSeen };

  answers.vceiling = lower(3000);
  answers.iceiling = lower(1000);
  answers.vvisibility = lessThan(5);
  answers.ivisibility = lessThan(3);
  const both = [answers.iceiling, answers.ivisibility], low = both.filter(({ yes }) => yes);
  answers.imc = low.length ? { yes: true, seen: low.map(({ seen }) => seen).join(" ") } : both.some(({ yes }) => yes === null) ? NOT_GIVEN : { yes: false, seen: "" };
  // No storm over the field says nothing about the route, so a METAR only ever ticks this one.
  const storm = body.match(/ ((?:[+-]|VC)?TS[A-Z]*)(?= |$)/);
  answers.storms = storm ? { yes: true, seen: storm[1] } : NOT_GIVEN;
  return answers;
}

export const zulu = report => /\d{2}(\d{4}Z)/.exec(report.rawOb)?.[1] ?? "";

/// One answer from both ends of the flight. `ends` are { code, report, airport }, the destination last; `report` is `null` without a METAR and `undefined` when it did not load.
/// Returns { id: { yes, note } }: any end can tick a row, both must clear it, otherwise `yes` is `null` and the row stays as the pilot left it.
export function weatherRows(ends) {
  const read = ends.map(end => ({ ...end, answers: weatherAnswers(end.report, end.airport) })), rows = {};
  for (const id of Object.keys(read[0].answers)) {
    const given = read.filter(({ answers }) => answers[id].yes !== null), missing = read.filter(({ answers }) => answers[id].yes === null);
    const yes = given.some(({ answers }) => answers[id].yes) || (missing.length ? null : false);
    const seen = given.filter(({ answers }) => answers[id].seen).map(({ code, report, answers }) => `${code} ${zulu(report)}: ${answers[id].seen}`);
    const isHazard = HAZARDS.some(hazard => hazard.id === id);
    if (yes === null && !isHazard) seen.push(`Not in a METAR for ${missing.map(({ code }) => code).join(" or ")}: answer it yourself`);
    rows[id] = { yes, note: isHazard && !yes ? "" : seen.join(" · ") };
  }
  const { code, report } = ends.at(-1);
  const reporting = report === undefined ? { yes: null, note: "" } : report ? { yes: false, note: `${code} has a METAR` }
    : { yes: true, note: `No METAR for ${code}. Call its AWOS or ATIS if it has one` };
  return { ...rows, vreport: reporting, ireport: reporting };
}

// MARK: Shown on the page, in the sheet, and in the HTML of the server

const escaped = text => String(text).replace(/[&<>"]/g, sign => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign]);
const plain = value => String(value).replace("-", "−");
export const signed = points => (points > 0 ? "+" : "") + plain(points);
const change = (from, { total, band }) => `${plain(from)} → ${plain(total)}, ${BANDS[band].name.toLowerCase()}`;
const isEmpty = answers => !answers.yes.some(id => rowsOf(answers).some(row => row.id === id)) && !isOn("type50", answers) && !approachOf(answers) && !hazardsOf(answers).length;

function adviceFor(answers) {
  const { total, band } = score(answers), [from] = rangeOf(answers).moderate;
  return band === "low" && total >= from - 2 ? EDGE_ADVICE : BANDS[band].advice;
}

const lacksApproach = answers => answers.plan === "ifr" && !approachOf(answers);

/// The band in words and its colour class. Low is never green while a hazard is open, the approach is not picked or nothing is ticked.
function headline(answers) {
  const { band } = score(answers), isBlank = isEmpty(answers), isOpen = hazardsOf(answers).length > 0;
  return {
    name: isBlank ? "Nothing ticked yet" : BANDS[band].name + (isOpen ? " on points" : ""),
    tone: band === "low" && (isBlank || isOpen || lacksApproach(answers)) ? "" : `is-${band}`,
  };
}

/// The hazards to settle, the score, its band and what the band asks for.
export function verdictHTML(answers) {
  const { total, band } = score(answers), { name, tone } = headline(answers), hazards = hazardsOf(answers), isBlank = isEmpty(answers);
  return (hazards.length ? `<div class="resolve"><h3>Resolve before you go</h3><ul>${hazards.map(({ label, fix }) => `<li><b>${label}.</b> ${fix}.</li>`).join("")}</ul></div>` : "")
    + `<p class="total"><b>${plain(total)}</b> <span class="band ${tone}">${name}</span></p>`
    + (lacksApproach(answers) ? `<p class="missing">Pick the best available approach. It is not in the score yet.</p>` : "")
    + `<p class="advice">${isBlank ? "Go through every row before you use this score." : hazards.length && band === "low" ? "The points leave out what is listed above. Settle it first, then look at the score." : adviceFor(answers)}</p>`;
}

/// The three bands with a marker at the total. The scale starts 15 points under moderate; a lower total stands at its start.
export function scaleHTML(answers) {
  const { total } = score(answers), [from, to] = rangeOf(answers).moderate, start = from - 15, end = to + 10;
  const place = Math.round((Math.min(end, Math.max(start, total)) - start) / (end - start) * 1000) / 10;
  const part = (band, size, text) => `<span class="is-${band}" style="flex-grow:${size}">${text}</span>`;
  return `<i style="left:${place}%"></i>${part("low", from - start, `under ${from}`)}${part("moderate", to - from, `${from}–${to}`)}${part("high", 10, `over ${to}`)}`;
}

export function fixesHTML(answers, notes = {}) {
  const { total } = score(answers), list = fixes(answers), more = credits(answers);
  return (list.length ? `<h3>Fix first</h3><ol>${list.map(item => `<li><p><b>${item.fix}</b> <span>${change(total, item)}</span></p><p class="why">${item.label} ${signed(item.points)}</p>`
    + `<input type="text" maxlength="160" data-note="${item.id}" value="${escaped(notes[item.id] ?? "")}" placeholder="Your mitigation" aria-label="Your mitigation: ${escaped(item.label)}" autocomplete="off"></li>`).join("")}</ol>` : "")
    + (more.length ? `<h3>Points you can still take off</h3><ul>${more.map(item => `<li><p><b>${item.fix}</b> <span>${change(total, item)}</span></p></li>`).join("")}</ul>` : "");
}

export function barText(answers) {
  const hazards = hazardsOf(answers).length;
  return { ...headline(answers), total: plain(score(answers).total), note: hazards ? `${hazards} to resolve first` : lacksApproach(answers) ? "Pick the approach" : "See what to fix" };
}

/// The FAA's four score ranges.
export function rangesHTML(attributes = "") {
  const rows = Object.entries(RANGES).flatMap(([plan, sizes]) => Object.entries(sizes).map(([size, { low, moderate: [from, to] }]) =>
    `<tr><th scope="row">${plan.toUpperCase()}, ${size === "over" ? "over" : "under"} 100 hours in type</th><td>${low} to ${from}</td><td>${from} to ${to}</td><td>over ${to}</td></tr>`));
  return `<table${attributes}><thead><tr><th scope="col">Flight</th><th scope="col">Low</th><th scope="col">Moderate</th><th scope="col">High</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

/// The sheet to print. `flight` is { pilot, aircraft, date, from, to, notes, reports: [raw METARs] }; without answers it is the blank form with every row.
export function sheetHTML(answers, flight = {}) {
  const line = (name, value) => `<div><dt>${name}</dt><dd>${escaped(value ?? "")}</dd></div>`, isFilled = Boolean(answers);
  const box = isYes => `<td class="tick">${isYes ? "☒" : "☐"}</td>`;
  const row = ({ label, points }, isYes) => `<tr>${box(isYes)}<td>${label}</td><td>${signed(points)}</td><td>${isYes ? signed(points) : ""}</td></tr>`;
  const groups = GROUPS.filter(group => !isFilled || fits(group, answers));
  const approaches = !isFilled || answers.plan === "ifr";
  const hazards = HAZARDS.filter(hazard => !isFilled || fits(hazard, answers));
  const list = isFilled ? fixes(answers) : [];
  const open = isFilled ? hazardsOf(answers) : [];
  return `<h1>Flight risk assessment</h1><dl>${line("Pilot", flight.pilot)}${line("Aircraft", flight.aircraft)}${line("Date", flight.date)}${line("From", flight.from)}${line("To", flight.to)}`
    + `${line("Flight rules", isFilled ? answers.plan.toUpperCase() : "☐ VFR  ☐ IFR")}${line("Hours in type", isFilled ? HOURS[answers.hours] : "")}</dl>`
    + (isFilled ? `<p class="sheet-total">${open.length ? `Resolve before you go: ${open.map(({ label }) => label).join("; ")}.<br>` : ""}Total ${plain(score(answers).total)}: ${isEmpty(answers) ? "nothing ticked" : BANDS[score(answers).band].name}${approaches && !approachOf(answers) ? ", approach not picked" : ""}</p>` : "")
    + `<table><thead><tr><th>Yes</th><th>Applies to this flight</th><th>Points</th><th>Yours</th></tr></thead>`
    + groups.map(({ title, rows }) => `<tbody><tr><th colspan="4">${title}</th></tr>${rows.map(item => row(item, isFilled && isOn(item.id, answers))).join("")}</tbody>`).join("")
    + (approaches ? `<tbody><tr><th colspan="4">Best available approach, IFR</th></tr>${APPROACHES.map(item => row(item, isFilled && item.id === answers.approach)).join("")}</tbody>` : "")
    + `<tbody><tr class="sum"><td></td><td>Total</td><td></td><td>${isFilled ? plain(score(answers).total) : ""}</td></tr></tbody></table>`
    + `<h2>Score ranges</h2>${rangesHTML()}`
    + `<h2>Resolve before you go (no FAA points)</h2><table>${hazards.map(({ id, label, fix }) => `<tr>${box(isFilled && isOn(id, answers))}<td>${label}</td><td class="fill">${isFilled && isOn(id, answers) ? `${fix}.` : ""}</td></tr>`).join("")}</table>`
    + `<h2>Mitigations</h2><table class="mitigations">${(isFilled ? list : [1, 2, 3, 4]).map(item => isFilled ? `<tr><td>${item.label} ${signed(item.points)}</td><td class="fill">${escaped(flight.notes?.[item.id] ?? "")}</td></tr>` : `<tr><td class="fill"></td><td class="fill"></td></tr>`).join("")}</table>`
    + (flight.reports?.length ? `<h2>METAR</h2>${flight.reports.map(raw => `<p class="raw-metar">${escaped(raw)}</p>`).join("")}` : "")
    + `<p class="sheet-foot">Points and ranges from the FAA Safety Team's FAAST FRAT, 23 June 2015. Not an official FAA form or a weather briefing. The pilot in command decides whether to fly. aviationweather.pro/tools/flight-risk-assessment-tool.html</p>`;
}

// MARK: Link

const KNOWN = [...GROUPS.flatMap(({ rows }) => rows), ...HAZARDS].map(({ id }) => id);

export function toQuery({ plan, hours, approach, yes }, from, to) {
  const query = new URLSearchParams({ plan, hours, yes: yes.join(".") });
  for (const [name, value] of Object.entries({ approach, from, to })) if (value) query.set(name, value);
  return String(query);
}

/// `null` when the address holds no flight.
export function fromQuery(text) {
  const query = new URLSearchParams(text), plan = query.get("plan"), hours = query.get("hours"), approach = query.get("approach");
  if (!Object.hasOwn(RANGES, plan) || !Object.hasOwn(HOURS, hours)) return null;
  const code = name => /^[A-Z0-9-]{2,10}$/.exec(query.get(name)?.toUpperCase() ?? "")?.[0];
  const yes = [...new Set((query.get("yes") ?? "").split("."))].filter(id => KNOWN.includes(id));
  return { answers: { plan, hours, approach: APPROACHES.some(({ id }) => id === approach) ? approach : "", yes }, from: code("from"), to: code("to") };
}

// MARK: Page

const $ = id => document.getElementById(id);
const STORE = "flightRisk";
const TWIN = { vreport: "ireport", ireport: "vreport" };

let answers = EXAMPLE, notes = {}, isBlankForm = false;
/// The airports in the two boxes, the METARs scored, the note under each row, and the rows a METAR ticked.
const ends = {}, pick = {};
let reports = [], reasons = {}, ticked = new Set();

const codeOf = airport => airport?.codes[0];
const minutesOld = report => Math.max(0, Math.round((Date.now() - report.obsTime * 1000) / 60000));

function render() {
  for (const button of document.querySelectorAll("#plan button")) button.ariaPressed = String(button.value === answers.plan);
  for (const button of document.querySelectorAll("#hours button")) button.ariaPressed = String(button.value === answers.hours);
  for (const group of document.querySelectorAll("#rows [data-plan]")) group.hidden = group.dataset.plan !== answers.plan;
  for (const box of document.querySelectorAll("#rows input")) {
    box.checked = box.type === "radio" ? box.value === answers.approach : isOn(box.value, answers);
    if (box.value === "type50") box.disabled = answers.hours === "under50";
  }
  for (const line of document.querySelectorAll("#rows [data-reason]")) line.textContent = reasons[line.dataset.reason] ?? "";
  $("verdict").innerHTML = verdictHTML(answers);
  $("scale").innerHTML = scaleHTML(answers);
  $("fixes").innerHTML = fixesHTML(answers, notes);
  const { total, name, tone, note } = barText(answers);
  $("bar").className = `bar ${tone}`;
  $("bar").innerHTML = `<b>${total}</b> <span>${name}</span> <u>${note}</u>`;
}

/// Weather from a METAR is left out: it is old by the next visit.
function save() {
  const kept = { ...answers, yes: answers.yes.filter(id => !ticked.has(id)) };
  try {
    localStorage.setItem(STORE, JSON.stringify({ query: toQuery(kept, codeOf(ends.from), codeOf(ends.to)), pilot: $("pilot").value, aircraft: $("aircraft").value, notes }));
  } catch { /* storage is off */ }
}

function changed() {
  render();
  save();
}

function setRow(id, isYes) {
  answers = { ...answers, yes: [...answers.yes.filter(yes => yes !== id), ...isYes ? [id] : []] };
}

function say(text, id) {
  $("route-note").textContent = text;
  $("route-note").className = id ? "problem" : "route-note";
  for (const end of ["from", "to"]) $(end).ariaInvalid = String(end === id);
}

/// Another airport: what the old METARs ticked goes with them.
function dropWeather() {
  if (!reports.length && !Object.keys(reasons).length) return;
  answers = { ...answers, yes: answers.yes.filter(id => !ticked.has(id)) };
  reports = []; reasons = {}; ticked = new Set();
  renderReports();
  say("The METAR answers of the last route are cleared.");
  changed();
}

function renderReports() {
  $("reports").hidden = !reports.length;
  $("report-lines").replaceChildren(...reports.map(({ code, report }) => {
    const line = document.createElement("p"), age = minutesOld(report), isOld = age > OLD_MINUTES;
    line.className = isOld ? "report is-old" : "report";
    line.textContent = `${code}, ${age} min ago${isOld ? ", old: get a newer report" : ""}. `;
    const raw = document.createElement("code");
    raw.textContent = report.rawOb;
    line.append(raw);
    return line;
  }));
}

/// The newest METAR of an airport, `null` when it has none.
async function newestMETAR({ station }) {
  if (!station) return null;
  const response = await fetch(`https://api.aviationweather.pro/metar/${station}`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`${response.status} METAR ${station}`);
  return (await response.json())[0] ?? null;
}

async function scoreWeather() {
  const asked = scoreWeather.asked = {}, isOld = () => asked !== scoreWeather.asked;
  say("Loading the METARs…");
  const list = await loadAirports().catch(() => null);
  if (isOld()) return;
  if (!list) return say("The airport list did not load. Check the connection and try again.", "from");
  for (const [end, name] of [["from", "departure"], ["to", "destination"]]) {
    const text = $(end).value.trim(), found = ends[end] ?? searchAirports(list, text)[0];
    if (!found) return say(text ? `No airport found for “${text}”. Try its code, name or city.` : `Type the ${name} airport.${end === "to" ? " For a local flight it is the same one." : ""}`, end);
    if (ends[end] !== found) pick[end](found);
  }
  say("Loading the METARs…");
  const route = codeOf(ends.from) === codeOf(ends.to) ? [ends.to] : [ends.from, ends.to];
  const loaded = await Promise.all(route.map(async airport => ({ code: codeOf(airport), airport, report: await newestMETAR(airport).catch(error => { console.error(error); }) })));
  if (isOld()) return;
  const lost = loaded.filter(({ report }) => report === undefined).map(({ code }) => code);
  if (lost.length === loaded.length) return say(`The METAR did not load for ${lost.join(" or ")}. Nothing was changed: answer the weather rows yourself, or try again.`, "from");

  for (const id of ticked) setRow(id, false);
  ticked = new Set(); reasons = {};
  for (const [id, { yes, note }] of Object.entries(weatherRows(loaded))) {
    reasons[id] = note;
    if (yes === null) continue;
    setRow(id, yes);
    if (yes) ticked.add(id);
  }
  reports = loaded.filter(({ report }) => report);
  renderReports();
  changed();
  const none = loaded.filter(({ report }) => report === null).map(({ code }) => code);
  say([reports.length && `Weather rows answered from ${reports.map(({ code }) => code).join(" and ")}.`, none.length && `No METAR for ${none.join(" or ")}.`, lost.length && `The METAR for ${lost.join(" or ")} did not load: check its weather yourself.`].filter(Boolean).join(" "));
}

function showSheet() {
  $("sheet").innerHTML = isBlankForm ? sheetHTML(null) : sheetHTML(answers, {
    pilot: $("pilot").value, aircraft: $("aircraft").value, date: $("date").value, from: codeOf(ends.from) ?? $("from").value, to: codeOf(ends.to) ?? $("to").value,
    notes, reports: reports.map(({ report }) => report.rawOb),
  });
}

function print(isBlank) {
  isBlankForm = isBlank;
  showSheet();
  window.print();
}

async function copyLink() {
  const button = $("copy"), link = $("link"), address = `${location.origin}${location.pathname}?${toQuery(answers, codeOf(ends.from), codeOf(ends.to))}`;
  try {
    await navigator.clipboard.writeText(address);
    link.hidden = true;
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = "Copy link"; }, 2000);
  } catch {
    link.value = address;
    link.hidden = false;
    link.select();
  }
}

function clear() {
  scoreWeather.asked = {};
  answers = { ...answers, approach: "", yes: [] };
  notes = {}; reports = []; reasons = {}; ticked = new Set();
  for (const end of ["from", "to"]) { delete ends[end]; $(end).value = ""; }
  renderReports();
  say("");
  changed();
}

/// A flight from the address goes before the one of the last visit.
async function restore() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { /* storage is off */ }
  const linked = fromQuery(location.search), flight = linked ?? fromQuery(saved?.query ?? "");
  $("pilot").value = saved?.pilot ?? "";
  $("aircraft").value = saved?.aircraft ?? "";
  if (!flight) return;
  answers = flight.answers;
  if (!linked) {
    notes = saved.notes ?? {};
    say("Your last answers are back, without the METAR rows. Clear them for a new flight.");
  }
  if (!flight.from && !flight.to) return;
  const list = await loadAirports().catch(() => []);
  for (const end of ["from", "to"]) {
    const found = flight[end] && list.find(({ codes }) => codes.includes(flight[end]));
    if (found && !ends[end] && !$(end).value) pick[end](found);
  }
}

function start() {
  document.body.classList.add("has-sheet");
  for (const [end, next] of [["from", "to"], ["to", "score-weather"]]) {
    pick[end] = airportField($(end), {
      onPick: airport => { if (ends[end] !== airport) dropWeather(); ends[end] = airport; },
      onClear: () => { scoreWeather.asked = {}; delete ends[end]; dropWeather(); }, next: $(next),
    });
  }
  const today = new Date();
  $("date").value = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map(part => String(part).padStart(2, "0")).join("-");
  for (const name of ["plan", "hours"]) for (const button of $(name).children) button.onclick = () => { answers = { ...answers, [name]: button.value }; changed(); };
  $("rows").onchange = ({ target }) => {
    if (target.type === "radio") answers = { ...answers, approach: target.value };
    else for (const id of [target.value, TWIN[target.value]].filter(Boolean)) {
      // Answered by the pilot now, so it is no longer the METAR's.
      setRow(id, target.checked);
      ticked.delete(id);
      delete reasons[id];
    }
    changed();
  };
  $("fixes").oninput = ({ target }) => { notes[target.dataset.note] = target.value; save(); };
  $("pilot").oninput = $("aircraft").oninput = save;
  $("route").onsubmit = event => { event.preventDefault(); scoreWeather(); };
  $("print").onclick = () => print(false);
  $("print-blank").onclick = () => print(true);
  $("copy").onclick = copyLink;
  $("clear").onclick = clear;
  window.addEventListener("beforeprint", showSheet);
  window.addEventListener("afterprint", () => { isBlankForm = false; });
  setInterval(renderReports, 60000);
  restore();
  render();
}

if (typeof document !== "undefined" && document.getElementById("flight-risk")) start();
