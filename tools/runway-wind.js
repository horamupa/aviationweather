// Wind on a runway without a page: components, rounding, runway numbers, METAR and typed wind.
// The same rules as crosswind-calculator.js, which runs its page code on import. The crosswind limits pages use this file.

const RAD = Math.PI / 180;

// MARK: Components

/// `head` is negative for a tailwind, `cross` is positive from the right. Without a direction the wind is variable: all of it across and all of it behind.
/// Over a reported sector such as 250V310 it is the worst case: the least headwind and the widest crosswind between its ends.
export function components(heading, { from, sector }, speed) {
  if (from === null) return { head: -speed, cross: speed };
  const at = direction => {
    const angle = (direction - heading) * RAD;
    return { head: speed * Math.cos(angle), cross: speed * Math.sin(angle) };
  };
  if (!sector) return at(from);
  const worst = [90, 180, 270].map(turn => heading + turn).filter(direction => isInside(direction, sector));
  const all = [from, ...sector, ...worst].map(at);
  return {
    head: Math.min(...all.map(({ head }) => head)),
    cross: all.map(({ cross }) => cross).reduce((widest, cross) => Math.abs(cross) > Math.abs(widest) ? cross : widest),
  };
}

const turned = degrees => (degrees % 360 + 360) % 360;
const isInside = (direction, [start, end]) => turned(direction - start) <= turned(end - start);

/// The crosswind can come from the left and from the right: no direction, or a sector across the runway.
export const fromEitherSide = (heading, { from, sector }) =>
  from === null || Boolean(sector) && [0, 180].some(turn => isInside(heading + turn, sector));

/// Tenths of a knot, never in the pilot's favour: crosswind and tailwind round up, headwind rounds down.
export const crosswindShown = cross => Math.ceil(Math.abs(cross) * 10 - 1e-9) / 10 + 0;
export const headwindShown = head => Math.floor(head * 10 + 1e-9) / 10 + 0;

// MARK: Runway

/// True heading of "17L", "17" or "268" at an airport, the typed magnetic one without an airport. `null` for anything else.
export function runway(text, field) {
  const [, digits, side] = text.trim().toUpperCase().match(/^(\d{1,3})([LRC]?)$/) ?? [];
  const value = Number(digits), variation = field?.variation ?? 0;
  if (!digits || digits.length === 3 && side) return null;
  if (digits.length === 3) return value <= 360 ? { heading: value + variation, known: true } : null;
  if (value < 1 || value > 36) return null;
  const ident = digits.padStart(2, "0") + side;
  const end = field?.runways.find(end => end.ident === ident) ?? (side ? undefined : field?.runways.find(end => end.ident.startsWith(ident)));
  return end ? { heading: end.heading, known: true } : { heading: value * 10 + variation, known: !field };
}

/// The runway ends of an airport, the most headwind first and then the least crosswind, in whole knots. Without a wind they keep their order.
export function ranked(runways, wind) {
  const rows = runways.map(end => ({ ...end, ...wind && components(end.heading, wind, wind.speed) }));
  return wind ? rows.sort((a, b) => Math.round(b.head) - Math.round(a.head) || Math.round(Math.abs(a.cross)) - Math.round(Math.abs(b.cross))) : rows;
}

// MARK: Wind

const MPS = 1.943844;

/// Wind of a raw METAR in knots; `from` is `null` for VRB, `sector` is [250, 310] for 250V310. `null` when the report has no wind.
export function metarWind(raw) {
  const [, from, speed, gust, unit, start, end] =
    raw.match(/\d{6}Z (?:[A-Z]{3,4} )*(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)(?: (\d{3})V(\d{3}))?(?= |$)/) ?? [];
  if (!speed) return null;
  const knots = text => Math.round(text * (unit === "MPS" ? MPS : 1));
  return {
    from: from === "VRB" ? null : Number(from), speed: knots(speed), gust: gust ? knots(gust) : null,
    sector: start && from !== "VRB" ? [Number(start), Number(end)] : null,
  };
}

/// "310/18G25", "31018G25KT", "310 at 18 gusting 25", "VRB06KT", "calm". `null` when it is not a wind.
export function parseWind(text) {
  const line = text.trim().toUpperCase().replace(/\s+/g, " ");
  if (line === "CALM") return { from: 0, speed: 0, gust: null, sector: null };
  const [, from, speed, gust, unit] =
    line.match(/^(VRB|\d{3}) ?(\d{2,3})(?: ?G ?(\d{2,3}))? ?(KTS?|MPS)?$/)
    ?? line.match(/^(VRB|\d{1,3})°? ?(?:\/|@|AT| ) ?(\d{1,3})(?: ?(?:G|GUSTS?|GUSTING)(?: TO)? ?(\d{1,3}))? ?(KTS?|KNOTS|MPS)?$/) ?? [];
  if (!speed || from !== "VRB" && Number(from) > 360) return null;
  const knots = value => unit === "MPS" ? Math.round(value * MPS) : Number(value);
  return { from: from === "VRB" ? null : Number(from), speed: knots(speed), gust: gust && knots(gust) > knots(speed) ? knots(gust) : null, sector: null };
}
