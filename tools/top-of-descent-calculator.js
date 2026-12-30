// Top of descent calculator: where to start down, the rate to cross a fix and top of climb, from typed numbers, from a published aircraft or along two airports in the forecast wind. The math is in descent.js.

import { airportField, along, bearing, distance as milesBetween, loadAirports, searchAirports } from "./airport-route.js";
import { thousands } from "./atmosphere.js";
import { AIRCRAFT, KINDS } from "./descent-aircraft.js";
import { altitudes, angleFor, descentTAS, distanceFor, groundSpeedIn, layered, milesAt, milesShown, minutesText, parseHeight, parseRate, publishedSpeed, rateFor, rateShown, rateToCross, stageOf, topOfClimb, windBetween } from "./descent.js";
import { dayOf, forecastHours, windAloft, zulu } from "./forecast-tiles.js";
import { compass, components, parseNumber } from "./wind-triangle.js";

// MARK: What is shown, the same text in the page's HTML and in the browser

const tenth = value => String(Number(value.toFixed(1)));
const feet = ft => `${thousands(Math.round(ft))} ft`;
const levelName = ft => ft >= 18000 && ft % 500 === 0 ? `FL${ft / 100}` : feet(ft);
const fpm = rate => `${thousands(rateShown(rate))} fpm`;
const nm = miles => `${thousands(milesShown(miles))} nm`;
const degrees = angle => `${tenth(angle)}°`;
const speedName = ({ mach, ias }) => mach ? `M${mach.toFixed(2)}` : `${ias} kt`;
const codeOf = ({ codes }) => codes[0];
const legName = ({ from, to }) => `${codeOf(from)}–${codeOf(to)}`;

const answerHTML = (name, big, small, text) => `<p class="name">${name}</p><p class="big">${big} <small>${small}</small></p><p class="verdict">${text}</p>`;
const tilesHTML = tiles => tiles.map(([name, big, note = ""]) => `<div><p class="name">${name}</p><p class="big">${big}</p><p>${note}</p></div>`).join("");

/// The side view: `line` runs from left to right as [x, y], `dot` is where the climb or descent starts or ends, `texts` are [x, y, text, anchor].
function profileHTML(name, line, dot, texts) {
  const path = line.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");
  return `<svg viewBox="0 0 560 226" role="img" aria-label="${name}"><path class="under" d="M${path}V200H20Z"/><path class="axis" d="M20 200H540M${dot[0].toFixed(1)} 200V${dot[1]}"/><path class="line" d="M${path}"/><circle cx="${dot[0].toFixed(1)}" cy="${dot[1]}" r="7"/>`
    + texts.map(([x, y, text, anchor = "start"]) => `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" text-anchor="${anchor}">${text}</text>`).join("") + `</svg>`;
}

const HIGH = 52, LOW = 164, START = 120, END = 540;
function descentProfile({ points, distance, angle }, { cruise, target, level = 0 }, name) {
  const x = miles => END - miles / distance * (END - START), y = ft => LOW - (ft - target) / (cruise - target) * (LOW - HIGH);
  const line = [[20, HIGH], ...points.map(([ft, miles]) => [x(miles), y(ft)]).reverse(), ...level ? [[END, LOW]] : []];
  const middle = (cruise + target) / 2, half = points.length > 2 ? milesAt({ points }, middle) : (distance + level) / 2;
  return profileHTML(name, line, [START, HIGH], [
    [20, HIGH - 14, feet(cruise)], [START + 14, HIGH - 14, "Start down"], [x(half) + 14, y(middle) - 8, degrees(angle)], [END, LOW + 24, feet(target), "end"],
    [START, 221, nm(distance), "middle"], [END, 221, "0", "end"], ...level && level / distance > 0.1 && level / distance < 0.85 ? [[x(level), 221, `${tenth(level)} nm`, "middle"]] : [],
  ]);
}

const climbProfile = ({ miles }, { low, high }) => profileHTML(`Climb from ${feet(low)} to ${feet(high)} in ${nm(miles)}`, [[20, LOW], [440, HIGH], [END, HIGH]], [440, HIGH], [
  [20, LOW + 24, feet(low)], [END, HIGH - 14, feet(high), "end"], [426, HIGH - 14, "Top of climb", "end"], [20, 221, "0"], [440, 221, nm(miles), "middle"],
]);

const WAYS = [{ angle: 2.5 }, { angle: 3 }, { angle: 3.5 }, { rate: 500 }, { rate: 1000 }];

/// The true airspeed at an altitude: published for an aircraft, one number otherwise. Without a leg the typed ground speed stands in for it.
const airspeedAt = ({ aircraft, speed }) => ft => aircraft ? descentTAS(aircraft, ft) : speed;
/// The ground speed at an altitude, with the wind of the leg when there is one.
const speedAt = input => {
  const tas = airspeedAt(input), winds = input.leg?.winds;
  return winds ? ft => groundSpeedIn(windBetween(winds, ft), tas(ft)) : tas;
};
const down = (input, way = {}) => layered({ ...input, ...way, speedAt: speedAt(input) });
const isVaried = ({ aircraft, leg }) => Boolean(aircraft || leg?.winds);

function waysHTML(input) {
  const rows = WAYS.map(way => {
    const found = down(input, { angle: undefined, rate: undefined, ...way }), isOn = way.angle ? input.angle === way.angle : input.rate === way.rate;
    const [key, value] = Object.entries(way)[0], name = way.angle ? degrees(value) : `${thousands(value)} fpm`;
    return `<tr${isOn ? ` class="on"` : ""}><th scope="row"><button type="button" data-${key}="${value}" aria-pressed="${isOn}">${name}</button></th>`
      + `<td>${nm(found.distance)}</td><td>${minutesText(found.minutes)}</td><td>${way.angle ? fpm(found.rate) : degrees(found.angle)}</td></tr>`;
  });
  return `<h2>Other ways down</h2><table class="ways"><thead><tr><th scope="col">Path or rate</th><th scope="col">Start down</th><th scope="col">Time</th><th scope="col">Works out${isVaried(input) ? " on average" : ""} at</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

/// The wind of a row, and which altitude it is from when the forecast has none at this one.
function windText(winds, ft) {
  const wind = winds.find(level => level.ft === ft), lowest = winds.reduce((a, b) => a.ft < b.ft ? a : b);
  const shown = wind ?? (ft < lowest.ft ? lowest : null);
  if (!shown) return "";
  const text = Math.round(shown.speed) ? `${String(compass(shown.from)).padStart(3, "0")}° ${Math.round(shown.speed)} kt` : "Calm";
  return text + (wind ? ft > 30000 ? " <small>at FL300</small>" : "" : ` <small>at ${levelName(lowest.ft)}</small>`);
}

/// What each altitude looks like, `[]` when one ground speed holds all the way.
function levelRows(input, found) {
  if (!isVaried(input)) return [];
  return altitudes(input.cruise, input.target).map(ft => {
    const speed = speedAt(input)(ft);
    return { ft, speed, flown: input.aircraft ? speedName(publishedSpeed(input.aircraft, ft)) : `${Math.round(input.speed)} kt`, wind: input.leg?.winds ? windText(input.leg.winds, ft) : null,
      rate: input.rate ?? (speed && rateFor(speed, input.angle)), miles: milesAt(found, ft) };
  });
}

function levelsHTML(input, rows) {
  if (!rows.length) return "";
  const hasWind = rows[0].wind !== null;
  return `<h2>${hasWind ? "Wind, ground speed and rate on the way down" : "Ground speed and rate on the way down"}</h2><div class="scroll"><table class="levels"><thead><tr><th scope="col">Altitude</th><th scope="col">To go</th><th scope="col">${input.aircraft ? "Mach or IAS" : "TAS"}</th>${hasWind ? `<th scope="col">Wind, true</th>` : ""}<th scope="col">Ground speed</th><th scope="col">Descend at</th></tr></thead><tbody>`
    + rows.map(({ ft, miles, flown, wind, speed, rate }) => `<tr><th scope="row">${levelName(ft)}</th><td>${nm(miles)}</td><td>${flown}</td>${hasWind ? `<td>${wind}</td>` : ""}<td>${speed ? `${Math.round(speed)} kt` : "—"}</td><td>${rate ? fpm(rate) : "—"}</td></tr>`).join("")
    + `</tbody></table></div>`;
}

const STAGES = [{ from: 24001, to: 60000, name: "above FL240" }, { from: 10001, to: 24000, name: "between FL240 and 10,000 ft" }, { from: -1500, to: 10000, name: "below 10,000 ft" }];

/// The rate the path needs beside the published one in the same part of the descent, "" for typed numbers.
function publishedText(input) {
  const { aircraft, cruise, target, angle } = input, stage = stageOf(Math.max(target, Math.min(cruise, 24000))), rate = aircraft?.rates[stage];
  if (!rate) return "";
  const { from, to, name } = STAGES[stage], published = `The published rate for the ${aircraft.name} ${name} is ${thousands(rate)} fpm`;
  if (!angle) return `${published}.`;
  // The fastest ground speed can be inside the stage, so look every 500 ft and at the rows of the table too.
  const low = Math.max(from, target), high = Math.min(to, cruise), heights = altitudes(cruise, target).filter(ft => ft > low && ft < high);
  for (let ft = low; ft < high; ft += 500) heights.push(ft);
  const needed = [...heights, high].map(speedAt(input)).filter(Boolean).map(speed => rateFor(speed, angle));
  if (!needed.length) return `${published}.`;
  const steepest = Math.max(...needed), [least, most] = [Math.min(...needed), steepest].map(value => thousands(rateShown(value)));
  return `${published}; ${degrees(angle)} needs ${least === most ? most : `${least} to ${most}`} fpm.${steepest > rate ? " Start down earlier on a shallower path to keep to it." : ""}`;
}

/// Everything the page shows for a set of numbers that passed `problem`: { answer, tiles, profile, ways, levels, published, text, found }. `null` when the wind is too strong to hold the course.
export function show(input) {
  if (input.mode === "fix") {
    const height = input.high - input.low, found = rateToCross({ height, distance: input.distance, groundSpeed: input.speed }), normal = distanceFor(height, 3);
    const line = `${feet(input.high)} to ${feet(input.low)} in ${tenth(input.distance)} nm at ${tenth(input.speed)} kt`;
    return {
      answer: answerHTML("Descend at", thousands(rateShown(found.rate)), "fpm", normal > input.distance ? `A 3° path starts ${nm(normal)} before the fix, so this one is steeper.` : `A 3° path starts ${nm(normal)} before the fix.`),
      tiles: tilesHTML([["Time", minutesText(found.minutes)], ["Path angle", degrees(found.angle)], ["Lose", feet(height)], ["Per nm", feet(height / input.distance)]]),
      profile: descentProfile({ points: [[input.low, 0], [input.high, input.distance]], distance: input.distance, angle: found.angle }, { cruise: input.high, target: input.low }, `Descent of ${line}`),
      ways: "", levels: "", published: "", found, text: [`Cross the fix: ${line}`, `Descend at ${fpm(found.rate)}, ${degrees(found.angle)}, ${minutesText(found.minutes)}`].join("\n"),
    };
  }
  if (input.mode === "climb") {
    const height = input.high - input.low, found = topOfClimb({ height, rate: input.rate, groundSpeed: input.speed });
    return {
      answer: answerHTML("Top of climb", thousands(milesShown(found.miles)), "nm after", `the point where you pass ${feet(input.low)}.`),
      tiles: tilesHTML([["Time", minutesText(found.minutes)], ["Gain", feet(height)], ["Climb gradient", `${thousands(Math.floor(found.perMile + 1e-6))} ft/nm`], ["Path angle", degrees(angleFor(height, found.miles))]]),
      profile: climbProfile(found, input), ways: "", levels: "", published: "", found,
      text: `Top of climb: ${nm(found.miles)}, ${minutesText(found.minutes)}\n${feet(input.low)} to ${feet(input.high)} at ${fpm(input.rate)} and ${tenth(input.speed)} kt`,
    };
  }
  const found = down(input), { leg, level, target, cruise } = input;
  if (!found) return null;
  const rows = levelRows(input, found), place = leg ? codeOf(leg.to) : "", after = leg && `${thousands(Math.max(0, Math.round(leg.nm) - milesShown(found.distance)))} nm after ${codeOf(leg.from)}`;
  const reach = `${feet(target)} ${level ? `${tenth(level)} nm before` : leg ? "over" : "at"} ${place || "your target"}`, average = isVaried(input) ? "average" : "";
  return {
    answer: answerHTML("Start down", nm(found.distance), leg ? `before ${place}` : "before", leg ? `<b>${after}</b> to reach ${reach}.` : `to reach ${reach}.`),
    tiles: tilesHTML([["Time", minutesText(found.minutes)], ["Descend at", fpm(found.rate), average], input.rate ? ["Path angle", degrees(found.angle), average] : ["Ground speed", `${Math.round(found.groundSpeed)} kt`, average], ["Lose", feet(found.height)]]),
    profile: descentProfile(found, input, `Descent from ${feet(cruise)} to ${feet(target)}, starting ${nm(found.distance)} before${place ? ` ${place}` : ""}`),
    ways: waysHTML(input), levels: levelsHTML(input, rows), published: publishedText(input), found,
    text: [
      `Top of descent: ${nm(found.distance)} before ${place || "the target"}${leg ? `, ${after}` : ""}`,
      `${feet(cruise)} to ${feet(target)}, lose ${feet(found.height)} in ${minutesText(found.minutes)}${level ? `, then ${tenth(level)} nm level` : ""}`,
      `${degrees(found.angle)}, ${fpm(found.rate)} at ${Math.round(found.groundSpeed)} kt over the ground${average && ", average"}`,
      ...input.aircraft ? [`Speeds: ${input.aircraft.name}, EUROCONTROL`] : [], ...leg?.winds ? [`Wind: GFS valid ${leg.valid}`] : [],
      ...rows.map(row => [levelName(row.ft).padEnd(10), `${nm(row.miles)} to go`.padEnd(14), row.wind?.replace(/<[^>]+>/g, ""), row.speed && `GS ${Math.round(row.speed)} kt`, row.rate && fpm(row.rate)].filter(Boolean).join("  ")),
    ].join("\n"),
  };
}

export const speedsText = ({ mach, ias, approach }) => [mach && `M${mach.toFixed(2)} above FL240`, ias === approach ? `${ias} kt` : `${ias} kt to 10,000 ft, ${approach} kt below`].filter(Boolean).join(", ");

// MARK: What may be typed

const ALTITUDE = [-1500, 60000];
/// Box: what reads it, its range, what to say, and whether it may be empty.
const BOXES = {
  cruise: { parse: parseHeight, range: ALTITUDE, text: "Type the cruise altitude, such as 8,500 or FL350." },
  target: { parse: parseHeight, range: ALTITUDE, text: "Type the target altitude in feet, such as 1,500." },
  speed: { parse: text => parseNumber(text, "kt"), range: [1, 999], text: "Type the ground speed, 1 to 999 kt." },
  angle: { parse: parseNumber, range: [1, 10], text: "Type the path angle, 1 to 10°." },
  rate: { parse: parseRate, range: [100, 9999], text: "Type the rate of descent, 100 to 9,999 fpm." },
  level: { parse: text => parseNumber(text, "kt"), range: [0, 200], text: "Type the miles to fly level before the target, 0 to 200.", mayBeEmpty: true },
  "fix-high": { parse: parseHeight, range: ALTITUDE, text: "Type your altitude now, such as FL240." },
  "fix-low": { parse: parseHeight, range: ALTITUDE, text: "Type the altitude to cross the fix at, such as 11,000." },
  "fix-distance": { parse: text => parseNumber(text, "kt"), range: [0.1, 999], text: "Type the distance to the fix, up to 999 nm." },
  "fix-speed": { parse: text => parseNumber(text, "kt"), range: [1, 999], text: "Type the ground speed, 1 to 999 kt." },
  "climb-low": { parse: parseHeight, range: ALTITUDE, text: "Type the altitude you climb from, such as 1,500." },
  "climb-high": { parse: parseHeight, range: ALTITUDE, text: "Type the cruise altitude, such as 8,500 or FL350." },
  "climb-rate": { parse: parseRate, range: [50, 9999], text: "Type the average rate of climb, 50 to 9,999 fpm." },
  "climb-speed": { parse: text => parseNumber(text, "kt"), range: [1, 999], text: "Type the average ground speed in the climb, 1 to 999 kt." },
};

// MARK: Page

const $ = id => document.getElementById(id);
const HOUR = 3600000, MODES = ["tod", "fix", "climb"], LEG_BOXES = ["leg-from", "leg-to", "leg-altitude", "leg-tas"];
const pressed = id => document.querySelector(`#${id} [aria-pressed=true]`).value;
const press = (id, value) => { for (const button of $(id).children) button.ariaPressed = String(button.value === value); };
const mark = (ids, wrong) => { for (const id of ids) $(id).ariaInvalid = String(id === wrong); };
const picked = () => AIRCRAFT.find(({ id }) => id === $("aircraft").value) ?? null;

/// The leg in the calculator: { from, to, nm, tas, winds, valid }. `winds` is `null` without a forecast. `null` for typed numbers.
let leg = null;
/// The last answer: the text to copy and the average ground speed.
let shown = null;

/// The boxes of the mode in use.
function inUse(mode) {
  if (mode !== "tod") return Object.keys(BOXES).filter(id => id.startsWith(`${mode}-`));
  return ["cruise", "target", ...picked() || leg ? [] : ["speed"], pressed("by"), "level"];
}

/// What is typed as { input }, or the first box to fix as { id, text }.
function read() {
  const mode = pressed("mode"), aircraft = picked(), values = {};
  for (const id of inUse(mode)) {
    const { parse, range: [low, high], text, mayBeEmpty } = BOXES[id], value = parse($(id).value);
    if (value === null ? !mayBeEmpty : !(value >= low && value <= high)) return { id, text };
    values[id.replace(/^(fix|climb)-/, "")] = value ?? 0;
  }
  if (mode === "fix" && values.low >= values.high) return { id: "fix-low", text: "The fix is not below you. Type a lower altitude for the fix.", climb: [values.high, values.low] };
  if (mode === "climb" && values.low >= values.high) return { id: "climb-high", text: "Type a cruise altitude above the one you climb from." };
  if (mode !== "tod") return { input: { mode, ...values } };
  if (values.target >= values.cruise) return { id: "target", text: "The target is not below the cruise altitude. Type a lower target.", climb: [values.cruise, values.target] };
  if (aircraft && values.cruise > aircraft.ceiling) return { id: "cruise", text: `The published ceiling of the ${aircraft.name} is FL${aircraft.ceiling / 100}. Type a lower cruise altitude.` };
  return { input: { mode, aircraft, leg, ...values, speed: leg ? leg.tas : values.speed } };
}

function render() {
  const mode = pressed("mode"), aircraft = picked(), { input, climb, ...issue } = read();
  for (const id of MODES) $(`${id}-inputs`).hidden = id !== mode;
  $("leg").hidden = mode !== "tod";
  for (const id of ["angle", "rate"]) $(id).closest(".box").hidden = pressed("by") !== id;
  $("speed").closest(".box").hidden = Boolean(aircraft || leg);
  $("leg-tas").parentElement.hidden = Boolean(aircraft);
  $("leg").classList.toggle("no-tas", Boolean(aircraft));

  $("speeds").hidden = mode !== "tod" || !(aircraft || leg);
  $("speeds-text").replaceChildren(aircraft ? `Descent speeds: ${speedsText(aircraft)}, indicated, from ` : leg ? `${Math.round(leg.tas)} kt true airspeed` : "",
    ...aircraft ? [Object.assign(document.createElement("a"), { href: aircraft.url, textContent: "EUROCONTROL" })] : [], leg?.winds ? `, in the forecast wind on ${legName(leg)}.` : aircraft || leg ? ", in still air." : "");

  let { id = "", text = "" } = issue;
  shown = input ? show(input) : null;
  if (input && !shown) { id = "cruise"; text = "The wind is too strong to hold the course at this airspeed."; }
  if (shown && input.leg && shown.found.distance > input.leg.nm) {
    id = "cruise"; text = `The descent takes ${nm(shown.found.distance)} and ${legName(leg)} is ${thousands(Math.round(leg.nm))} nm. Type a lower cruise altitude.`;
    shown = null;
  }
  mark(Object.keys(BOXES), id);
  $("problem").textContent = text;
  $("to-climb").hidden = !climb;
  if (climb) $("to-climb").onclick = () => { $("climb-low").value = thousands(Math.round(climb[0])); $("climb-high").value = thousands(Math.round(climb[1])); press("mode", "climb"); changed(); };
  $("result").hidden = $("copy-plan").hidden = !shown;
  for (const part of ["answer", "tiles", "profile", "ways", "levels", "published"]) $(part).innerHTML = shown?.[part] ?? "";
}

// MARK: Changes

/// Browsers refuse too many address changes in a row, so it waits for a pause in the typing. The wind follows the new altitudes then, too.
function changed() {
  render();
  clearTimeout(changed.timer);
  changed.timer = setTimeout(() => { save(); if (leg) refresh(); }, 400);
}

const patternTarget = airport => Math.ceil((airport.elevation + KINDS[picked()?.kind ?? "piston"].pattern) / 100) * 100;
const setCruise = text => { $("cruise").value = $("leg-altitude").value = text; };

function pickAircraft() {
  const aircraft = picked();
  if (aircraft) {
    setCruise(thousands(KINDS[aircraft.kind].cruise));
    $("target").value = thousands(leg ? patternTarget(leg.to) : KINDS[aircraft.kind].target);
  } else if (leg || shown?.found.groundSpeed) return ownSpeed();
  changed();
}

/// Back to one typed ground speed, starting from the average just shown.
function ownSpeed() {
  if (shown?.found.groundSpeed) $("speed").value = String(Math.round(shown.found.groundSpeed));
  $("aircraft").value = "own";
  leg = null;
  say("");
  changed();
  $("speed").focus({ preventScroll: true });
}

// MARK: Address

function save() {
  const mode = pressed("mode"), query = new URLSearchParams({ mode });
  if (mode === "tod") { query.set("aircraft", $("aircraft").value); query.set("by", pressed("by")); }
  for (const id of inUse(mode)) query.set(id, $(id).value.trim());
  if (mode === "tod" && leg) {
    query.set("from", codeOf(leg.from)); query.set("to", codeOf(leg.to)); query.set("time", $("leg-time").value);
    if (!picked()) query.set("tas", $("leg-tas").value.trim());
  }
  history.replaceState(null, "", `?${query}`);
}

function restore() {
  const query = new URLSearchParams(location.search), take = (id, name = id) => { if (query.has(name)) $(id).value = query.get(name).slice(0, 20); };
  if (MODES.includes(query.get("mode"))) press("mode", query.get("mode"));
  if (["angle", "rate"].includes(query.get("by"))) press("by", query.get("by"));
  if (AIRCRAFT.some(({ id }) => id === query.get("aircraft"))) $("aircraft").value = query.get("aircraft");
  for (const id of Object.keys(BOXES)) take(id);
  take("leg-altitude", "cruise"); take("leg-from", "from"); take("leg-to", "to"); take("leg-tas", "tas");
  return query.has("from") && query.has("to") ? { time: query.get("time") } : null;
}

async function copy(button, text) {
  const label = button.dataset.label ??= button.textContent, box = $("copied");
  try {
    await navigator.clipboard.writeText(text);
    box.hidden = true;
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = label; }, 2000);
  } catch {
    box.value = text;
    box.rows = text.split("\n").length;
    box.hidden = false;
    box.select();
  }
}

// MARK: Leg between two airports

/// The airports picked in the two boxes: { from, to }.
const ends = {};

function say(text, id) {
  $("leg-note").textContent = text;
  $("leg-note").className = id ? "problem" : "leg-note";
  mark(LEG_BOXES, id);
}

/// The forecast wind at up to five altitudes, each over the place on the course where the descent passes it. `null` where the forecast has none at any of them.
async function windsDown(input, { from, to, nm: length }) {
  const still = layered({ ...input, speedAt: airspeedAt(input) }), run = await forecastHours($("leg-time")), hour = $("leg-time").value;
  const winds = await Promise.all(altitudes(input.cruise, input.target).map(async ft => {
    // Not the airport itself: there is no course from a place to itself.
    const place = along(from, to, Math.min(0.99, Math.max(0, 1 - milesAt(still, ft) / length))), wind = await windAloft(run, hour, ft, place);
    return wind && { ft, ...wind, ...components({ course: bearing(place, to), ...wind }) };
  }));
  const found = winds.filter(Boolean), age = Math.round((Date.now() - Date.parse(run)) / HOUR);
  return { winds: found.length ? found : null, valid: `${dayOf(hour)} ${zulu(hour)}`, age };
}

/// Loads the wind for the leg and the numbers in the boxes, then shows the answer.
async function refresh() {
  const asked = refresh.asked = {}, current = leg, { input } = read();
  if (!input || input.mode !== "tod") return;
  let forecast = { winds: null }, isLost = false;
  try {
    forecast = await windsDown(input, current);
  } catch (error) {
    console.error(error);
    isLost = true;
  }
  if (asked !== refresh.asked || leg !== current) return;
  Object.assign(leg, forecast);
  render();
  const { elevation } = leg.to, isTurbine = ["jet", "turboprop"].includes(picked()?.kind), usual = patternTarget(leg.to);
  const why = Math.round(input.target) === usual ? ` ${feet(usual)} is the ${feet(elevation)} field elevation of ${codeOf(leg.to)} plus the usual ${isTurbine ? "1,500 ft pattern for turbine aircraft" : "1,000 ft pattern for propeller aircraft"} (AIM 4-3-3): type the published pattern altitude if it differs.` : "";
  const wind = isLost ? "The forecast did not load, so these numbers are for still air. Try again before you use the rate and time."
    : !leg.winds ? "No forecast wind this close to the ground, so these numbers are for still air."
      : `GFS wind valid ${leg.valid}.${leg.age > 24 ? ` This run is ${leg.age} hours old: use another source.` : ""}`;
  say(`${legName(leg)} is ${thousands(Math.round(leg.nm))} nm. ${wind}${why}`);
}

/// Takes the two airports into the calculator. A link keeps the target it was sent with.
async function fill(keepsTarget = false) {
  const asked = fill.asked = {};
  say("Loading the forecast…");
  const list = await loadAirports().catch(() => null);
  if (asked !== fill.asked) return;
  if (!list) return say("The airport list did not load. Check the connection and try again.", "leg-from");
  for (const [end, name] of [["from", "departure"], ["to", "destination"]]) {
    const text = $(`leg-${end}`).value.trim(), found = ends[end] ?? searchAirports(list, text)[0];
    if (!found) return say(text ? `No airport found for “${text}”. Try its code, name or city.` : `Type the ${name} airport.`, `leg-${end}`);
    fill.pick[end](found);
  }
  const { from, to } = ends, length = milesBetween(from, to), tas = parseNumber($("leg-tas").value, "kt"), cruise = parseHeight($("leg-altitude").value);
  if (length < 1) return say("Departure and destination are the same airport.", "leg-to");
  if (!picked() && !(tas >= 30 && tas <= 600)) return say("Type your true airspeed, 30 to 600 kt.", "leg-tas");
  const target = keepsTarget ? null : patternTarget(to);
  if (!(cruise > (target ?? -1500) && cruise <= 60000)) return say(target === null ? BOXES.cruise.text : `Type a cruise altitude above ${feet(target)}, the pattern at ${codeOf(to)}.`, "leg-altitude");
  leg = { from, to, nm: length, tas, winds: null };
  if (target !== null) $("target").value = thousands(target);
  await refresh();
  render();
  save();
  // On a phone the numbers stand above this form.
  if (!keepsTarget) $("result").scrollIntoView({ block: "nearest" });
}

// MARK: Start

function start() {
  const linked = restore();
  for (const id of ["mode", "by"]) for (const button of $(id).children) button.onclick = () => { press(id, button.value); changed(); };
  for (const id of Object.keys(BOXES)) $(id).oninput = changed;
  $("cruise").oninput = () => { $("leg-altitude").value = $("cruise").value; changed(); };
  $("leg-altitude").oninput = () => { $("cruise").value = $("leg-altitude").value; changed(); };
  $("leg-tas").oninput = () => { const tas = parseNumber($("leg-tas").value, "kt"); if (leg && tas >= 30 && tas <= 600) { leg.tas = tas; changed(); } };
  $("leg-time").onchange = () => { if (leg) refresh().then(save); };
  $("aircraft").onchange = pickAircraft;
  $("own-speed").onclick = ownSpeed;
  $("ways").onclick = event => {
    const button = event.target.closest("button");
    if (!button) return;
    const [[by, value]] = Object.entries(button.dataset);
    press("by", by);
    $(by).value = value;
    changed();
    document.querySelector(`#ways [data-${by}="${value}"]`)?.focus({ preventScroll: true });
  };
  for (const button of document.querySelectorAll("[data-aircraft]")) button.onclick = () => {
    press("mode", "tod");
    $("aircraft").value = button.dataset.aircraft;
    pickAircraft();
    $("tod").scrollIntoView();
    $("aircraft").focus({ preventScroll: true });
  };
  $("copy").onclick = event => { clearTimeout(changed.timer); save(); copy(event.currentTarget, location.href); };
  $("copy-plan").onclick = event => copy(event.currentTarget, shown.text);

  const wire = (end, next) => airportField($(`leg-${end}`), { onPick: airport => { ends[end] = airport; }, onClear: () => { delete ends[end]; }, next: $(next) });
  fill.pick = { from: wire("from", "leg-to"), to: wire("to", "leg-altitude") };
  $("leg").onsubmit = event => { event.preventDefault(); fill(); };
  render();
  const hours = forecastHours($("leg-time")).catch(() => { /* the button tries again */ });
  if (linked) hours.then(() => {
    if ([...$("leg-time").options].some(({ value }) => value && value === linked.time)) $("leg-time").value = linked.time;
    fill(true);
  });
}

if (typeof document !== "undefined" && document.getElementById("tod")) start();
