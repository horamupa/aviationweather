// Descent and climb arithmetic for site tools: top of descent, the rate to cross a fix, top of climb, and a descent in layers with its own ground speed in each. No page code here.
// Same formulas as the app's PilotCore (Descent).

import { trueAirspeed, SEA_LEVEL_SOUND_KT } from "./airspeed.js";
import { SEA_LEVEL_K, standardAir } from "./atmosphere.js";
import { parseAltitude } from "./ground-speed-calculator.js";
import { holdCourse, parseNumber } from "./wind-triangle.js";

export const FEET_PER_NM = 6076.12;
const RAD = Math.PI / 180;
const slope = angle => FEET_PER_NM * Math.tan(angle * RAD);

/// Nautical miles to lose a height on a path angle.
export const distanceFor = (height, angle) => height / slope(angle);
/// Feet per minute that hold a path angle at a ground speed.
export const rateFor = (groundSpeed, angle) => groundSpeed / 60 * slope(angle);
export const angleFor = (height, distance) => Math.atan(height / (distance * FEET_PER_NM)) / RAD;

// MARK: Rounding, never short of the miles or the rate needed

const up = value => Math.ceil(value - 1e-6);
export const milesShown = up;
export const rateShown = value => up(value / 10) * 10;
export const minutesText = value => {
  const minutes = Math.max(1, Math.round(value));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
};

// MARK: The three questions

const LAYER_FT = 1000;

/// A descent from `cruise` to `target` by `angle` or by `rate`, layer by layer from the bottom. `speedAt(ft)` is the ground speed there, `null` where the wind is too strong.
/// `level` are the miles flown level before the target. `points` are [altitude, miles to go] from the bottom up. `null` when some layer has no ground speed.
export function layered({ cruise, target, angle, rate, level = 0, speedAt }) {
  const points = [[target, level]];
  let miles = 0, minutes = 0;
  for (let bottom = target; bottom < cruise;) {
    const top = Math.min(cruise, (Math.floor(bottom / LAYER_FT) + 1) * LAYER_FT), speed = speedAt((bottom + top) / 2);
    if (!speed) return null;
    const time = (top - bottom) / (rate ?? rateFor(speed, angle));
    minutes += time;
    miles += speed * time / 60;
    points.push([top, level + miles]);
    bottom = top;
  }
  const height = cruise - target;
  return { height, miles, distance: miles + level, minutes, groundSpeed: miles / minutes * 60, rate: height / minutes, angle: angleFor(height, miles), points };
}

/// The same at one ground speed.
export const topOfDescent = ({ groundSpeed, ...descent }) => layered({ ...descent, speedAt: () => groundSpeed });

/// What it takes to lose a height in a distance.
export const rateToCross = ({ height, distance, groundSpeed }) => ({ minutes: distance / groundSpeed * 60, rate: height * groundSpeed / distance / 60, angle: angleFor(height, distance) });

export const topOfClimb = ({ height, rate, groundSpeed }) => ({ minutes: height / rate, miles: groundSpeed * height / rate / 60, perMile: rate * 60 / groundSpeed });

/// The miles to go at an altitude of a layered descent.
export function milesAt({ points }, ft) {
  const i = Math.max(1, points.findIndex(([altitude]) => altitude >= ft)), [low, near] = points[i - 1], [high, far] = points[i];
  return near + (far - near) * (ft - low) / (high - low);
}

/// Up to five altitudes from the top to the bottom of a descent, whole thousands or five hundreds between the ends.
export function altitudes(cruise, target) {
  const step = cruise - target >= 8000 ? 1000 : 500, inside = [0.75, 0.5, 0.25].map(part => Math.round((target + (cruise - target) * part) / step) * step);
  return [cruise, ...new Set(inside.filter(ft => ft < cruise && ft > target)), target];
}

// MARK: The speed of an aircraft on the way down

const machTAS = (mach, ft) => mach * SEA_LEVEL_SOUND_KT * Math.sqrt((standardAir(ft).temperatureC + 273.15) / SEA_LEVEL_K);

/// The published speed at an altitude as { mach } or { ias }: Mach above FL240, then the descent IAS, then the approach IAS below 10,000 ft, at most 250 kt there (14 CFR 91.117).
export function publishedSpeed({ mach, ias, approach }, ft) {
  return ft > 24000 && mach ? { mach } : { ias: ft > 10000 ? ias : Math.min(approach, 250) };
}

/// Its true airspeed in the standard atmosphere, with IAS taken as CAS.
export function descentTAS(aircraft, ft) {
  const { mach, ias } = publishedSpeed(aircraft, ft);
  if (mach) return machTAS(mach, ft);
  const { tas } = trueAirspeed({ altitude: ft, altimeter: 1013.25, temperature: standardAir(ft).temperatureC, cas: ias });
  return aircraft.machLimit ? Math.min(tas, machTAS(aircraft.machLimit, ft)) : tas;
}

/// The stage of `rates` an altitude falls in: 0 above FL240, 1 above FL100, 2 below.
export const stageOf = ft => ft > 24000 ? 0 : ft > 10000 ? 1 : 2;

// MARK: Wind on the way down

/// `winds` are { ft, head, cross } in knots along and across the course, `head` negative for a tailwind. Linear between two altitudes, the nearest one beyond the ends.
export function windBetween(winds, ft) {
  const sorted = [...winds].sort((a, b) => a.ft - b.ft), i = sorted.findIndex(wind => wind.ft >= ft);
  if (i < 1) return sorted.at(i);
  const [low, high] = [sorted[i - 1], sorted[i]], part = (ft - low.ft) / (high.ft - low.ft);
  return { head: low.head + (high.head - low.head) * part, cross: low.cross + (high.cross - low.cross) * part };
}

/// Ground speed on the course in that wind, `null` when it cannot be held.
export function groundSpeedIn({ head, cross }, tas) {
  return holdCourse({ course: 0, tas, from: Math.atan2(cross, head) / RAD, speed: Math.hypot(head, cross) })?.groundSpeed ?? null;
}

// MARK: Typed text

/// "8,500", "fl350", "3000ft", "8.5k", "12 000" and "10,600 m" in feet. `null` when empty, NaN when it is no altitude.
export function parseHeight(typed) {
  const text = typed.replace(/(\d)[ \u00a0\u202f](?=\d{3})/g, "$1");
  const [, meters] = text.trim().match(/^(.*\d)\s*(?:m|meters|metres)$/i) ?? [], [, kilo] = text.trim().match(/^(.*\d)\s*k(?:\s*(?:ft|feet))?$/i) ?? [];
  if (meters) return Math.round(parseNumber(meters) / 0.3048);
  return kilo ? parseNumber(kilo) * 1000 : parseAltitude(text);
}

/// "500", "1,800 fpm", "-700 ft/min": pilots write a descent with and without the minus.
export function parseRate(text) {
  const value = parseNumber(text.replace(/\s*(fpm|ft\/min)\.?\s*$/i, ""));
  return value === null ? null : Math.abs(value);
}
