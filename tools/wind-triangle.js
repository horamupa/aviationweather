// The wind triangle without a page: solve it for any side, read typed numbers and winds, draw it. The E6B and the ground speed calculator use it.
// Same formula as the app's PilotCore (WindTriangle). Directions are true, the wind is where it blows from, speeds share one unit.

const RAD = Math.PI / 180;

/// 1…360: north is 360, not 0.
export const compass = degrees => ((Math.round(degrees) - 1) % 360 + 360) % 360 + 1;
/// The turn from one direction to another, −180…180, positive to the right.
export const turn = (from, to) => ((to - from) % 360 + 540) % 360 - 180;

const towards = (degrees, length) => ({ east: length * Math.sin(degrees * RAD), north: length * Math.cos(degrees * RAD) });
const directionOf = ({ east, north }) => (Math.atan2(east, north) / RAD + 360) % 360;

/// The wind along and across a course: `head` is negative for a tailwind, `cross` positive from the right.
export function components({ course, from, speed }) {
  const angle = (from - course) * RAD;
  return { head: speed * Math.cos(angle), cross: speed * Math.sin(angle) };
}

/// Heading and ground speed that hold a course, not rounded. `null` when the wind is too strong for that.
export function holdCourse({ course, tas, from, speed }) {
  const { head, cross } = components({ course, from, speed });
  if (Math.abs(cross) > tas) return null;
  const correction = Math.asin(cross / tas), groundSpeed = tas * Math.cos(correction) - head;
  return groundSpeed < 0.5 ? null : { correction: correction / RAD, heading: course + correction / RAD, groundSpeed };
}

/// The same in whole degrees and knots. `correction` is positive to the right, `variation` positive west, `null` when not typed.
export function windTriangle({ variation = null, ...leg }) {
  const held = holdCourse(leg);
  if (!held) return null;
  // The shown course plus the shown correction, so the numbers on the page add up.
  const correction = Math.round(held.correction) + 0;
  const trueHeading = compass(Math.round(leg.course) + correction);
  return {
    correction, trueHeading, groundSpeed: Math.round(held.groundSpeed),
    magneticHeading: variation === null ? null : compass(trueHeading + Math.round(variation)),
  };
}

/// Track and ground speed of a heading. `null` when the airplane stands still over the ground.
export function trackFrom({ heading, tas, from, speed }) {
  const air = towards(heading, tas), wind = towards(from + 180, speed);
  const ground = { east: air.east + wind.east, north: air.north + wind.north }, groundSpeed = Math.hypot(ground.east, ground.north);
  if (groundSpeed < 0.5) return null;
  const course = directionOf(ground);
  return { course, groundSpeed, drift: turn(heading, course) };
}

/// The airspeed and heading behind a ground speed on a course. `null` when the tailwind alone is faster than that.
export function airspeedFor({ course, groundSpeed, from, speed }) {
  const { head, cross } = components({ course, from, speed }), along = groundSpeed + head;
  if (along <= 0) return null;
  const correction = Math.atan2(cross, along) / RAD;
  return { tas: Math.hypot(along, cross), heading: course + correction, correction };
}

/// The wind that turns a heading and airspeed into a track and ground speed.
export function windFrom({ heading, tas, track, groundSpeed }) {
  const air = towards(heading, tas), ground = towards(track, groundSpeed);
  const wind = { east: air.east - ground.east, north: air.north - ground.north };
  return { from: directionOf(wind), speed: Math.hypot(wind.east, wind.north) };
}

// MARK: Typed text

/// Speed units in knots. Nautical miles, statute miles and kilometers have the same sizes.
export const UNIT_KT = { "kt": 1, "mph": 1.609344 / 1.852, "km/h": 1 / 1.852 };
const UNIT_NAMES = { "kt": /^(kts?|kn|knots?|nm|nmi)$/i, "mph": /^(mph|sm|mi|miles?)$/i, "km/h": /^(km\/?h|kph|kmh|km)$/i };

/// "117,5", "1,200", "275°", and with a `unit` also "120 kt" or "138 mph", turned into that unit. `null` when empty, NaN when it is no number.
export function parseNumber(text, unit) {
  const typed = text.trim();
  if (!typed) return null;
  const [, sign, digits, rest] = typed.match(/^([+−-]?)([\d.,]+)\s*(.*)$/) ?? [];
  if (!digits) return NaN;
  const plain = /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(digits) ? digits.replaceAll(",", "") : digits.replace(",", ".");
  const value = Number(plain) * (sign && sign !== "+" ? -1 : 1);
  if (!rest) return value;
  if (!unit) return /^(°|deg|degrees)$/i.test(rest) ? value : NaN;
  const named = Object.keys(UNIT_NAMES).find(name => UNIT_NAMES[name].test(rest));
  return named ? value * UNIT_KT[named] / UNIT_KT[unit] : NaN;
}

/// "13018KT", "13018G25KT", "130/18", "130@18" and "130° at 18" as { from, speed, unit }, without the gust. `unit` is undefined when the text does not say. `null` when it is no wind.
export function parseWind(text) {
  const [, from, speed, unit] = text.trim().toUpperCase().match(/^(\d{3})(\d{2,3})(?:G\d{2,3})?\s*(KT|MPS|KMH)?$/)
    ?? text.trim().toUpperCase().match(/^(\d{1,3})°?\s*(?:\/|@|AT)\s*(\d{1,3})(?:G\d{1,3})?\s*(KTS?|MPS|KMH)?$/) ?? [];
  if (!from) return null;
  const size = unit === "MPS" ? 3600 / 1852 : 1;
  return { from: Number(from), speed: Number(speed) * size, unit: unit && (unit === "KMH" ? "km/h" : "kt") };
}

// MARK: Drawing

const RADIUS = 84;
const point = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/// An arrow with an open head, as an SVG path.
function arrow([x1, y1], [x2, y2]) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (length < 1) return "";
  const head = Math.min(11, length * 0.6), turn = Math.atan2(y2 - y1, x2 - x1);
  const barb = side => [x2 - head * Math.cos(turn + side), y2 - head * Math.sin(turn + side)];
  return `M${point([x1, y1])}L${point([x2, y2])}M${point(barb(0.5))}L${point([x2, y2])}L${point(barb(-0.5))}`;
}

/// The triangle with north up, centred in the circle: the airplane through the air, the wind that carries it, the track over the ground.
export function trianglePaths({ heading, tas, from, speed }) {
  const vector = (degrees, length) => [length * Math.sin(degrees * RAD), -length * Math.cos(degrees * RAD)];
  const air = vector(heading, tas), wind = vector(from + 180, speed);
  const corners = [[0, 0], air, [air[0] + wind[0], air[1] + wind[1]]];
  const middle = axis => (Math.min(...corners.map(corner => corner[axis])) + Math.max(...corners.map(corner => corner[axis]))) / 2;
  const centre = [middle(0), middle(1)];
  const scale = RADIUS / Math.max(...corners.map(([x, y]) => Math.hypot(x - centre[0], y - centre[1])));
  const [start, nose, end] = corners.map(([x, y]) => [(x - centre[0]) * scale, (y - centre[1]) * scale]);
  return { heading: arrow(start, nose), wind: arrow(nose, end), course: arrow(start, end) };
}
