// Descent speeds, rates and ceilings of 12 aircraft types from the EUROCONTROL Aircraft Performance Database, one page a type. `null` where the database has no data.

const PAGE = "https://learningzone.eurocontrol.int/ilp/customs/ATCPFDB/details.aspx?ICAO=";

/// `mach` above FL240, `ias` down to FL100 and `approach` below it, in knots indicated. `rates` are the published fpm of the same three stages. `ceiling` is in feet.
/// `machLimit` is the published cruise Mach where the descent has none: a constant IAS from high up would be faster than that.
const type = (id, name, kind, mach, ias, approach, rates, level, machLimit = null) => ({ id, name, kind, mach, ias, approach, rates, ceiling: level * 100, machLimit, url: PAGE + id });

export const AIRCRAFT = [
  type("A320", "Airbus A320", "jet", 0.78, 290, 250, [1000, 3500, 1500], 390),
  type("A20N", "Airbus A320neo", "jet", 0.78, 290, 250, [1000, 3000, 1500], 390),
  type("B738", "Boeing 737-800", "jet", 0.78, 280, 250, [800, 3500, 1500], 410),
  type("B38M", "Boeing 737 MAX 8", "jet", 0.78, 290, 250, [1000, 3500, 1500], 410),
  type("B77W", "Boeing 777-300ER", "jet", 0.84, 300, 240, [1000, 3000, 1500], 430),
  type("E190", "Embraer E190", "jet", 0.75, 250, 230, [2100, 2200, 1600], 410),
  type("PC12", "Pilatus PC-12", "turboprop", null, 210, 180, [null, 1500, 1500], 300),
  type("BE20", "Beechcraft King Air 200", "turboprop", null, 250, 180, [null, 1500, 1500], 350, 0.48),
  type("C172", "Cessna 172", "piston", null, 120, 110, [null, 500, 500], 130),
  type("C182", "Cessna 182", "piston", null, 140, 110, [null, 500, 500], 180),
  type("SR22", "Cirrus SR22", "piston", null, 140, 120, [null, 1000, 1000], 175),
  type("P28A", "Piper PA-28", "piston", null, 110, 110, [null, 500, 500], 120),
];

/// A usual cruise and target altitude for the kind, and the traffic pattern height above the airport from AIM 4-3-3.
export const KINDS = {
  jet: { cruise: 35000, target: 3000, pattern: 1500 },
  turboprop: { cruise: 24000, target: 3000, pattern: 1500 },
  piston: { cruise: 8500, target: 1500, pattern: 1000 },
};
