// Aviation fuel calculator: trip fuel with a reserve against the tanks, range, weight and cost, and fuel in six units. The math is in fuel.js, the aircraft and prices in aviation-fuel-data.js.

import { airportField, distance as milesBetween, loadAirports, searchAirports } from "./airport-route.js";
import { thousands } from "./atmosphere.js";
import { AIRCRAFT, PRICES } from "./aviation-fuel-data.js";
import { dayOf, forecastHours, windAloft, zulu } from "./forecast-tiles.js";
import { LB_PER_GAL, RESERVES, cents, convertFuel, down, figure, parseDensity, parseFuel, parsePrice, parseTime, tenths, timeText, tripPlan } from "./fuel.js";
import { legBetween, parseAltitude } from "./ground-speed-calculator.js";
import { compass, holdCourse, parseNumber } from "./wind-triangle.js";

// MARK: What is shown, the same text in the page's HTML and in the browser

const NAMES = { gal: "US gallons", imp: "Imperial gallons", L: "Liters", lb: "Pounds", kg: "Kilograms", t: "Metric tons" };
/// Fuel is sold by the liter to those who count in liters or kilograms.
export const soldBy = unit => unit === "L" || unit === "kg" ? "L" : "gal";
const isMass = unit => unit === "lb" || unit === "kg";

/// The rows the table, the bar and the copied text share: [key, name, time, fuel].
function rows(plan, { reserve, reserveMinutes, alternate }) {
  const { rule, hasAlternate } = RESERVES[reserve];
  return [
    ["taxi", "Taxi and climb", "", plan.taxi],
    ["trip", "Trip", timeText(plan.minutes), plan.trip],
    ...hasAlternate ? [["alternate", "To alternate", timeText(alternate), plan.alternate]] : [],
    ["reserve", `Reserve, ${rule}`, timeText(reserveMinutes), plan.reserve],
  ];
}

const tile = (name, big, note = "") => `<div><p class="name">${name}</p><p class="big">${big}</p><p>${note}</p></div>`;
const isShort = plan => plan.tanks !== null && plan.spare < 0;
const verdict = (plan, unit) => isShort(plan) ? `Short by ${tenths(-plan.spare)} ${unit}` : `${tenths(plan.spare)} ${unit} spare`;

export function answerHTML(plan, { unit }) {
  let line = "Type the usable fuel on board to see if it is enough.";
  if (isShort(plan)) {
    const most = !plan.longest ? "" : plan.farthest === null ? `, or fly ${timeText(plan.longest)} at most` : `, or fly ${thousands(plan.farthest)} nm at most`;
    line = `<b class="short">${verdict(plan, unit)}</b> Add ${tenths(-plan.spare)} ${unit}${most}.`;
  } else if (plan.tanks !== null) {
    line = `<b>${verdict(plan, unit)}</b> with ${tenths(plan.tanks)} ${unit} usable on board.`;
  }
  return `<p class="name">Fuel needed</p><p class="big">${tenths(plan.needed)} ${unit}</p><p class="verdict">${line}</p>`;
}

export function rowsHTML(plan, input) {
  const { unit } = input, all = rows(plan, input), scale = Math.max(plan.needed, plan.tanks ?? 0), width = value => `${(value / scale * 100).toFixed(1)}%`;
  const bar = all.filter(([, , , fuel]) => fuel > 0).map(([key, , , fuel]) => `<span class="k-${key}" style="width:${width(fuel)}"></span>`).join("");
  return `<table class="fuel-rows"><tbody>`
    + all.map(([key, name, time, fuel]) => `<tr><th scope="row"><i class="k-${key}"></i>${name}</th><td>${time}</td><td>${tenths(fuel)} ${unit}</td></tr>`).join("")
    + `</tbody></table><div class="fuel-bar" aria-hidden="true">${bar}${plan.tanks === null ? "" : `<b style="left:${width(plan.tanks)}"></b>`}</div>`
    + (plan.tanks === null ? "" : `<p class="fuel-key">White line: fuel on board.</p>`);
}

/// What the taxi, climb and trip fuel costs, "" without a price.
function costText({ burned }, { unit, density, price, currency }) {
  return price === null ? "" : currency + cents(convertFuel(burned, unit, soldBy(unit), density) * price);
}

export function tilesHTML(plan, input) {
  const { unit, density, price, currency } = input, whole = to => `${thousands(Math.round(convertFuel(plan.needed, unit, to, density)))} ${to}`;
  const other = to => `${figure(convertFuel(plan.needed, unit, to, density))} ${to}`;
  const [size, sizeNote] = unit === "kg" ? [other("L"), other("gal")] : unit === "lb" ? [other("gal"), other("L")] : unit === "L" ? [whole("kg"), whole("lb")] : [whole("lb"), whole("kg")];
  return [
    tile("Flight time", timeText(plan.minutes)),
    ...plan.tanks === null ? [] : [
      tile("Endurance", timeText(plan.endurance), "after taxi and climb"),
      plan.farthest === null ? tile("Longest flight", timeText(plan.longest), "with the reserve kept") : tile("Farthest", `${thousands(plan.farthest)} nm`, "with the reserve kept"),
    ],
    tile("Fuel cost", costText(plan, input) || "—", price === null ? "type a price" : `${tenths(plan.burned)} ${unit} burned at ${currency}${cents(price)}/${soldBy(unit)}`),
    tile(isMass(unit) ? "Volume" : "Weight", size, `${sizeNote}, fuel needed`),
  ].join("");
}

/// Plain lines for a nav log.
export function breakdown(plan, input) {
  const { unit, distance, speed, flow } = input, line = (name, value) => `${name.padEnd(32)}${value.padStart(12)}`, fuel = value => `${tenths(value)} ${unit}`;
  const cost = costText(plan, input);
  return [
    `${distance ? `${figure(distance)} nm at ${figure(speed)} kt, ` : ""}${timeText(plan.minutes)}, ${figure(flow)} ${unit}/h`,
    ...rows(plan, input).map(([, name, time, value]) => line(`${name} ${time}`.trim(), fuel(value))),
    line("Fuel needed", fuel(plan.needed)),
    ...plan.tanks === null ? [] : [line("Usable on board", fuel(plan.tanks)), line(isShort(plan) ? "Short by" : "Spare", fuel(Math.abs(plan.spare))), line("Endurance after taxi and climb", timeText(plan.endurance))],
    ...cost ? [line("Cost of fuel burned", cost)] : [],
  ].join("\n");
}

export const unitsHTML = (amount, unit, density) => Object.keys(NAMES).map(to => tile(NAMES[to], `${figure(convertFuel(amount, unit, to, density))} ${to === "imp" ? "imp gal" : to}`)).join("");

// MARK: Page

const $ = id => document.getElementById(id);
const HOUR = 3600000, STORE = "aviation-fuel";
const GROUPS = ["mode", "by", "grade", "unit"], FUEL_BOXES = ["flow", "taxi", "on-board"];
const BOXES = ["aircraft", "distance", "speed", "time", "flow", "taxi", "on-board", "reserve", "alternate", "own", "currency", "price", "amount", "amount-unit", "density"];
const pressed = id => document.querySelector(`#${id} [aria-pressed=true]`).value;
const press = (id, value) => { for (const button of $(id).children) button.ariaPressed = String(button.value === value); };
/// At most one decimal, so a number carried to another box comes back the same.
const short = value => String(Number(value.toFixed(1)));

/// The average price as it stands in the box.
const averageText = () => cents(convertFuel(PRICES[pressed("grade")], soldBy(pressed("unit")), "gal", 6));
const isAverage = () => $("currency").value === "$" && $("price").value === averageText();
const useAverage = () => { $("price").value = $("currency").value === "$" ? averageText() : ""; };

/// A box of fuel in the unit of the page: a unit typed with it is converted. `null` when empty, NaN when it is no fuel.
function fuelIn(id, unit) {
  const typed = parseFuel($(id).value);
  return typed && convertFuel(typed.value, typed.unit ?? unit, unit, LB_PER_GAL[pressed("grade")]);
}

/// What is typed as { input } or the first box to fix as { id, text }.
function read() {
  const unit = pressed("unit"), grade = pressed("grade"), isByTime = pressed("by") === "time", reserve = $("reserve").value, { minutes, hasAlternate } = RESERVES[reserve];
  const values = { distance: parseNumber($("distance").value, "kt"), speed: parseNumber($("speed").value, "kt"), time: parseTime($("time").value),
    flow: fuelIn("flow", unit), taxi: fuelIn("taxi", unit), "on-board": fuelIn("on-board", unit), alternate: parseTime($("alternate").value), own: parseTime($("own").value) };
  const typedPrice = parsePrice($("price").value);
  const checks = [
    ...isByTime ? [["time", 1, 5999, "Type the flight time, such as 1:30 or 1h30m."]]
      : [["distance", 0.1, 9999, "Type the distance, up to 9,999 nm."], ["speed", 1, 999, "Type the ground speed, 1 to 999 kt."]],
    ["flow", 0.1, 99999, `Type the fuel flow, more than 0 ${unit}/h.`],
    ["taxi", 0, 99999, "Type the taxi and climb fuel as a number, such as 1.5.", true],
    ["on-board", 0, 999999, "Type the usable fuel on board as a number, such as 40.", true],
    ...hasAlternate ? [["alternate", 0, 5999, "Type the time to the alternate, such as 0:27, or 0 when the forecast meets 1-2-3."]] : [],
    ...reserve === "own" ? [["own", 0, 5999, "Type your reserve as a time, such as 1:00."]] : [],
  ];
  for (const [id, low, high, text, mayBeEmpty] of checks) {
    if (values[id] === null ? !mayBeEmpty : !(values[id] >= low && values[id] <= high)) return { id, text };
  }
  if (typedPrice && !(typedPrice.value >= 0 && typedPrice.value <= 9999)) return { id: "price", text: "Type the price as a number, such as 6.95." };
  return { input: { unit, density: LB_PER_GAL[grade], ...isByTime ? { minutes: values.time } : { distance: values.distance, speed: values.speed }, flow: values.flow, taxi: values.taxi ?? 0,
    reserve, reserveMinutes: reserve === "own" ? values.own : minutes, alternate: hasAlternate ? values.alternate : 0, onBoard: values["on-board"] || null,
    price: typedPrice?.value ?? null, currency: $("currency").value } };
}

let copied = "";
const mark = (ids, wrong) => { for (const id of ids) $(id).ariaInvalid = String(id === wrong); };

function renderTrip() {
  const unit = pressed("unit"), isByTime = pressed("by") === "time", { input, id, text } = read();
  for (const box of ["distance", "speed"]) $(box).closest(".box").hidden = isByTime;
  $("time").closest(".box").hidden = !isByTime;
  $("alternate").closest(".box").hidden = !RESERVES[$("reserve").value].hasAlternate;
  $("own").closest(".box").hidden = $("reserve").value !== "own";
  for (const label of document.querySelectorAll("#trip .u")) label.textContent = unit;
  $("price-unit").textContent = soldBy(unit);
  $("average").hidden = !isAverage();
  const aircraft = AIRCRAFT.find(({ id }) => id === $("aircraft").value);
  $("burn").replaceChildren(...aircraft ? [`${aircraft.flow} gal/h${aircraft.power ? ` at ${aircraft.power}` : ""}, `, Object.assign(document.createElement("a"), { href: aircraft.source.url, textContent: aircraft.source.name }), "."] : []);
  mark(["distance", "speed", "time", "flow", "taxi", "on-board", "alternate", "own", "price"], id);
  $("problem").textContent = text ?? "";
  $("result").hidden = $("copy-rows").hidden = !input;
  if (!input) return;
  const plan = tripPlan({ ...input, reserve: input.reserveMinutes });
  $("answer").innerHTML = answerHTML(plan, input);
  $("rows").innerHTML = rowsHTML(plan, input);
  $("tiles").innerHTML = tilesHTML(plan, input);
  copied = breakdown(plan, input);
}

function renderConvert() {
  const typed = parseFuel($("amount").value), density = parseDensity($("density").value);
  const wrong = !(typed?.value >= 0 && typed.value <= 1e9) ? "amount" : !(density >= 4 && density <= 10) ? "density" : "";
  mark(["amount", "density"], wrong);
  $("convert-problem").textContent = { amount: "Type the amount of fuel, such as 63,000.", density: "Type the density, 4 to 10 lb/gal or 0.5 to 1.2 kg/L." }[wrong] ?? "";
  $("units").hidden = Boolean(wrong);
  if (!wrong) $("units").innerHTML = unitsHTML(typed.value, typed.unit ?? $("amount-unit").value, density);
}

function render() {
  const isTrip = pressed("mode") === "trip";
  $("trip").hidden = $("leg").hidden = !isTrip;
  $("convert").hidden = isTrip;
  for (const id of ["by", "unit"]) $(id).parentElement.hidden = !isTrip;
  if (isTrip) renderTrip(); else { renderConvert(); $("copy-rows").hidden = true; }
}

// MARK: Changes

/// What a fuel box held before it was shown in the unit of the page, so 50 gal comes back as 50 gal from liters.
const origin = {};
function write(id, value, unit) {
  const to = pressed("unit"), shown = convertFuel(value, unit, to, LB_PER_GAL[pressed("grade")]);
  $(id).value = short(id === "on-board" ? down(shown, 10) : shown);
  origin[id] = { text: $(id).value, value, unit };
}

/// The price and the density follow the grade.
function setGrade(grade) {
  const wasAverage = isAverage();
  press("grade", grade);
  if (wasAverage) useAverage();
  $("density").value = LB_PER_GAL[grade].toFixed(1);
}

function pickAircraft() {
  const aircraft = AIRCRAFT.find(({ id }) => id === $("aircraft").value);
  if (aircraft) {
    setGrade(aircraft.fuel);
    write("flow", aircraft.flow, "gal");
    if (aircraft.tanks) write("on-board", aircraft.tanks, "gal"); else $("on-board").value = "";
  }
  changed();
}

function pickGrade(grade) {
  setGrade(grade);
  for (const id of FUEL_BOXES) delete origin[id];
  if (AIRCRAFT.some(({ id, fuel }) => id === $("aircraft").value && fuel !== grade)) $("aircraft").value = "own";
  changed();
}

function pickUnit(unit) {
  const old = pressed("unit"), wasAverage = isAverage(), price = parsePrice($("price").value)?.value;
  const held = FUEL_BOXES.map(id => {
    if (origin[id]?.text === $(id).value) return origin[id];
    const typed = parseFuel($(id).value);
    return typed && { value: typed.value, unit: typed.unit ?? old };
  });
  press("unit", unit);
  FUEL_BOXES.forEach((id, i) => { if (held[i] && !Number.isNaN(held[i].value)) write(id, held[i].value, held[i].unit); });
  if (wasAverage) useAverage();
  else if (price) $("price").value = String(Number(convertFuel(price, soldBy(unit), soldBy(old), 6).toFixed(soldBy(unit) === "L" ? 3 : 2)));
  changed();
}

function pick(group, value) {
  if (group === "grade") return pickGrade(value);
  if (group === "unit") return pickUnit(value);
  press(group, value);
  changed();
}

function typed(id) {
  if (id === "flow") $("aircraft").value = "own";
  const currency = id === "price" && parsePrice($("price").value)?.currency;
  if (currency) $("currency").value = currency;
  const unit = id === "amount" && parseFuel($("amount").value)?.unit;
  if (unit) $("amount-unit").value = unit;
  changed();
}

// MARK: Address and the last setup

/// Everything typed. The average price is left out, so a link opened later takes the average of its day.
function setup() {
  const query = new URLSearchParams(GROUPS.map(id => [id, pressed(id)]));
  for (const id of BOXES) if (id !== "price" || !isAverage()) query.set(id, $(id).value.trim());
  return query;
}

function save() {
  const query = setup();
  history.replaceState(null, "", `?${query}`);
  try { localStorage.setItem(STORE, query); } catch { /* private browsing: the address still holds it */ }
}

/// Browsers refuse too many address changes in a row, so it waits for a pause in the typing.
function changed() {
  render();
  clearTimeout(changed.timer);
  changed.timer = setTimeout(save, 400);
}

function restore() {
  let query = new URLSearchParams(location.search);
  if (![...GROUPS, ...BOXES].some(id => query.has(id))) {
    try { query = new URLSearchParams(localStorage.getItem(STORE) ?? ""); } catch { return; }
  }
  for (const id of GROUPS) if ([...$(id).children].some(button => button.value === query.get(id))) press(id, query.get(id));
  for (const id of BOXES) {
    if (!query.has(id)) continue;
    const box = $(id), value = query.get(id).slice(0, 20);
    if (box.tagName !== "SELECT" || [...box.options].some(option => option.value === value)) box.value = value;
  }
  if (!query.has("price")) useAverage();
}

async function copy(button, text) {
  const label = button.textContent, box = $("copied");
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
  mark(["leg-from", "leg-to", "leg-altitude", "leg-tas"], id);
}

/// Distance from the airports, ground speed from the airspeed and the forecast wind over the middle of the leg.
async function fill() {
  const asked = fill.asked = {}, isOld = () => asked !== fill.asked;
  say("Loading the forecast…");
  const list = await loadAirports().catch(() => null);
  if (isOld()) return;
  if (!list) return say("The airport list did not load. Check the connection and try again.", "leg-from");
  for (const [end, name] of [["from", "departure"], ["to", "destination"]]) {
    const text = $(`leg-${end}`).value.trim(), found = ends[end] ?? searchAirports(list, text)[0];
    if (!found) return say(text ? `No airport found for “${text}”. Try its code, name or city.` : `Type the ${name} airport.`, `leg-${end}`);
    fill.pick[end](found);
  }
  const ft = parseAltitude($("leg-altitude").value), tas = parseNumber($("leg-tas").value, "kt");
  if (!(ft >= 3000 && ft <= 30000)) return say("The altitude is 3,000 to 30,000 ft.", "leg-altitude");
  if (!(tas >= 30 && tas <= 500)) return say("Type your true airspeed, 30 to 500 kt.", "leg-tas");
  if (milesBetween(ends.from, ends.to) < 1) return say("Departure and destination are the same airport.", "leg-to");

  const { middle, course, nm } = legBetween(ends.from, ends.to);
  let run, hour, wind, isLost = false;
  try {
    run = await forecastHours($("leg-time"));
    hour = $("leg-time").value;
    wind = await windAloft(run, hour, ft, middle);
  } catch (error) {
    console.error(error);
    isLost = true;
  }
  if (isOld()) return;

  const speed = wind ? holdCourse({ course, tas, ...wind })?.groundSpeed : undefined;
  press("by", "distance");
  $("distance").value = String(Math.round(nm));
  // Without a forecast the old ground speed must not stand for this leg.
  $("speed").value = speed ? String(Math.round(speed)) : "";
  changed();
  fill.isDone = true;

  const leg = `${ends.from.codes[0]}–${ends.to.codes[0]}`, height = `${thousands(ft)} ft`, miles = `${leg} is ${thousands(Math.round(nm))} nm`;
  if (isLost) return say(`${miles}. The forecast did not load: type the ground speed, or try again.`);
  if (!wind) return say(`${miles}. No forecast wind at ${height}, too close to the ground there: choose a higher altitude or type the ground speed.`, "leg-altitude");
  if (!speed) return say(`${miles}. The wind is too strong to hold the course at this airspeed.`, "leg-tas");
  const age = Math.round((Date.now() - Date.parse(run)) / HOUR), knots = Math.round(wind.speed);
  say(`${miles}, ${Math.round(speed)} kt over the ground. Forecast wind at ${height}: ${knots ? `${String(compass(wind.from)).padStart(3, "0")}° at ${knots} kt` : "calm"}, valid ${dayOf(hour)} ${zulu(hour)}, GFS.`
    + (age > 24 ? ` This run is ${age} hours old: use another source.` : ""));
  $("result").scrollIntoView({ block: "nearest" });
}

// MARK: Start

function start() {
  restore();
  for (const id of GROUPS) for (const button of $(id).children) button.onclick = () => { if (button.ariaPressed !== "true") pick(id, button.value); };
  for (const id of BOXES) $(id).oninput = () => typed(id);
  $("aircraft").oninput = pickAircraft;
  $("currency").oninput = () => { useAverage(); changed(); };
  // "130" turns into "1:30" when the pilot leaves the box, so it is clear how it was read.
  for (const id of ["time", "alternate", "own"]) $(id).onchange = () => {
    const minutes = parseTime($(id).value);
    if (minutes) { $(id).value = timeText(minutes); changed(); }
  };
  for (const button of document.querySelectorAll("[data-aircraft]")) button.onclick = () => {
    press("mode", "trip");
    $("aircraft").value = button.dataset.aircraft;
    pickAircraft();
    $("fuel").scrollIntoView();
    $("aircraft").focus({ preventScroll: true });
  };
  $("copy").onclick = event => { clearTimeout(changed.timer); save(); copy(event.currentTarget, location.href); };
  $("copy-rows").onclick = event => copy(event.currentTarget, copied);

  const wire = (end, next) => airportField($(`leg-${end}`), { onPick: airport => { ends[end] = airport; }, onClear: () => { delete ends[end]; fill.isDone = false; }, next: $(next) });
  fill.pick = { from: wire("from", "leg-to"), to: wire("to", "leg-altitude") };
  $("leg").onsubmit = event => { event.preventDefault(); fill(); };
  // Once a leg is filled in, another altitude, airspeed or hour changes the ground speed at once.
  for (const id of ["leg-altitude", "leg-tas", "leg-time"]) $(id).onchange = () => { if (fill.isDone) fill(); };
  forecastHours($("leg-time")).catch(() => { /* the button tries again */ });
  render();
}

if (typeof document !== "undefined" && document.getElementById("fuel")) start();
