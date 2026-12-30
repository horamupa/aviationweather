// Fuel math without a page: typed times and amounts, trip fuel with a reserve, cost and units. The E6B and the aviation fuel calculator use it.
// The same rounding as the app's PilotCore (FuelReserve): every row up to 0.1, the tanks down, endurance and range down.

import { thousands } from "./atmosphere.js";
import { parseNumber } from "./wind-triangle.js";

/// To the next or the previous multiple of 1/`parts`, past floating point noise.
export const up = (value, parts = 1) => Math.ceil(value * parts - 1e-9) / parts + 0;
export const down = (value, parts = 1) => Math.floor(value * parts + 1e-9) / parts + 0;
const tenth = value => Math.round(value * 10) / 10 + 0;

// MARK: Units

export const LITERS_PER_GAL = 3.785411784, KG_PER_LB = 0.45359237;
const LITERS_PER_IMP_GAL = 4.54609;
/// Pounds per US gallon, as in the app: 6.0 in the POH loading forms for 100LL, 6.7 for Jet A.
export const LB_PER_GAL = { avgas: 6, jet: 6.7 };

/// A fuel unit in US gallons at a density in pounds per US gallon.
const inGallons = (unit, density) => ({
  gal: 1, imp: LITERS_PER_IMP_GAL / LITERS_PER_GAL, L: 1 / LITERS_PER_GAL, lb: 1 / density, kg: 1 / KG_PER_LB / density, t: 1000 / KG_PER_LB / density,
})[unit];
export const convertFuel = (value, from, to, density) => from === to ? value : value * inGallons(from, density) / inGallons(to, density);

/// "0.8 kg/L" and "6.7 lb/gal" in lb/gal. A bare number under 1 is kg/L: no fuel weighs that little per gallon.
export function parseDensity(text) {
  const [, number, unit] = text.trim().match(/^(.*?)\s*(kg\/l|lbs?\/(?:us ?)?gal)?$/i), value = parseNumber(number);
  return value !== null && (/^kg/i.test(unit) || !unit && value < 1) ? value * LITERS_PER_GAL / KG_PER_LB : value;
}

// MARK: Typed text

/// Minutes in "1:30", "130" (the last two digits are minutes), "90", "1.5" (hours), "1h30m", "1h 30", "2 h" and "90 min". `null` when empty, NaN when it is no time.
export function parseTime(text) {
  const typed = text.trim();
  if (!typed) return null;
  if (/^(\d+[.,]\d*|[.,]\d+)$/.test(typed)) return Math.round(Number(typed.replace(",", ".")) * 60);
  const [, hours, minutes] = typed.match(/^(\d+):([0-5]\d)$/) ?? typed.match(/^(\d+)([0-5]\d)$/) ?? typed.match(/^(\d+)\s*h(?:ours?|rs?)?\s*([0-5]?\d)\s*(?:m(?:in(?:utes?|s)?)?)?$/i) ?? [];
  if (minutes) return hours * 60 + Number(minutes);
  const [, whole] = typed.match(/^(\d+(?:[.,]\d+)?)\s*h(?:ours?|rs?)?$/i) ?? [];
  if (whole) return Math.round(Number(whole.replace(",", ".")) * 60);
  const [, only] = typed.match(/^(\d+)\s*m(?:in(?:utes?|s)?)?$/i) ?? [];
  if (only) return Number(only);
  return /^\d{1,2}$/.test(typed) ? Number(typed) : NaN;
}

/// "0:49", "12:05".
export const timeText = minutes => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

const UNIT_NAMES = {
  imp: /^imp(erial)?\.? ?(gal(lons?)?)?$/i, gal: /^((us|u\.s\.) ?)?(gal(lons?)?|g|usg)$/i, L: /^(l|lt|ltrs?|lit(er|re)s?)$/i,
  lb: /^(lbs?|pounds?)$/i, kg: /^(kgs?|kilos?|kilograms?)$/i, t: /^(t|tonnes?|tons?)$/i,
};
/// Fuel or a fuel flow as { value, unit }: "9,1", "63,000", "1.5k", "35 L/h", "60 lb", "8.2 gph". `unit` is undefined when the text names none, the value NaN when it is no fuel. `null` when empty.
export function parseFuel(text) {
  const typed = text.trim();
  if (!typed) return null;
  const [, number, k, rest] = typed.match(/^([\d.,]+)\s*(k(?![a-z]))?\s*(.*)$/i) ?? [];
  if (!number) return { value: NaN };
  const value = parseNumber(number) * (k ? 1000 : 1);
  if (!rest) return { value };
  const name = { gph: "gal", lph: "L", pph: "lb" }[rest.toLowerCase()] ?? rest.replace(/\s*(\/|per)\s*(h|hr|hour)$/i, "").trim();
  const unit = Object.keys(UNIT_NAMES).find(unit => UNIT_NAMES[unit].test(name));
  return unit ? { value, unit } : { value: NaN };
}

const CURRENCIES = "$€£";
/// "7.15", "4,99", "€1.89" and "$7.15/gal" as { value, currency }. `null` when empty.
export function parsePrice(text) {
  const typed = text.trim().replace(/\s*(\/|per)\s*(us ?)?(gal(lon)?|l|liter|litre)$/i, "");
  if (!typed) return null;
  const currency = [...typed].find(letter => CURRENCIES.includes(letter));
  return { value: parseNumber(currency ? typed.replace(currency, "") : typed) ?? NaN, currency };
}

// MARK: Shown text, by hand so the server and every browser print the same

/// "7.4", "1,203.0".
export const tenths = value => thousands(Math.trunc(Number(value.toFixed(1)))) + value.toFixed(1).slice(-2);
/// "81.51", "1,203.40".
export const cents = value => { const [whole, part] = value.toFixed(2).split("."); return `${thousands(Number(whole))}.${part}`; };
/// Three decimals under 1, two under 10, one under 1,000, whole above; no zeros at the end.
export function figure(value) {
  const [whole, part] = value.toFixed(value < 1 ? 3 : value < 10 ? 2 : value < 1000 ? 1 : 0).split("."), decimals = part?.replace(/0+$/, "");
  return thousands(Number(whole)) + (decimals ? `.${decimals}` : "");
}

// MARK: Plans

/// Every row up and the tanks down to 0.1, endurance down to the minute. `spare` is negative when short.
export function fuelPlan({ minutes, flow, taxi, reserve, onBoard }) {
  const trip = up(flow * minutes / 60, 10);
  const needed = trip + up(taxi, 10) + up(flow * reserve / 60, 10);
  const tanks = down(onBoard, 10);
  return { trip, needed, spare: down(tanks - needed, 10), endurance: down(tanks / flow * 60) };
}

export const RESERVES = {
  "vfr-day": { minutes: 30, name: "VFR day", rule: "14 CFR 91.151" },
  "vfr-night": { minutes: 45, name: "VFR night", rule: "14 CFR 91.151" },
  "ifr": { minutes: 45, name: "IFR", rule: "14 CFR 91.167", hasAlternate: true },
  "heli-vfr": { minutes: 20, name: "Helicopter VFR", rule: "14 CFR 91.151" },
  "heli-ifr": { minutes: 30, name: "Helicopter IFR", rule: "14 CFR 91.167", hasAlternate: true },
  "own": { minutes: 60, name: "Your own", rule: "personal minimum" },
};

/// A flight in one fuel unit. `minutes`, or `distance` and `speed`; the time goes up to the minute.
/// Without `onBoard` everything about the tanks is `null`. Endurance starts after taxi and climb; `longest` and `farthest` keep the alternate and the reserve.
export function tripPlan({ minutes, distance, speed, flow, taxi = 0, alternate = 0, reserve, onBoard = null }) {
  const time = minutes ?? Math.max(1, up(distance / speed * 60));
  const rows = { taxi: up(taxi, 10), trip: up(flow * time / 60, 10), alternate: up(flow * alternate / 60, 10), reserve: up(flow * reserve / 60, 10) };
  const plan = { minutes: time, ...rows, needed: tenth(rows.taxi + rows.trip + rows.alternate + rows.reserve), burned: tenth(rows.taxi + rows.trip),
    tanks: null, spare: null, endurance: null, longest: null, farthest: null };
  if (onBoard === null) return plan;
  const tanks = down(onBoard, 10), hours = Math.max(0, tanks - rows.taxi - rows.alternate - rows.reserve) / flow;
  return { ...plan, tanks, spare: tenth(tanks - plan.needed), endurance: down(Math.max(0, tanks - rows.taxi) / flow * 60),
    longest: down(hours * 60), farthest: speed ? down(hours * speed) : null };
}
