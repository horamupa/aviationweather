// Weight and balance presets, each number from the EASA type certificate data sheet named in `sheet`.
// Numbers are in the model's `units`: "lb-in" (lb, in, US gal) or "kg-m" (kg, m, L).
// Where the sheet prints both units, a value is a pair ({ lb, kg }, { in, m }, { gal, L }).
// An arm the sheet leaves to the AFM or POH is missing, never filled in; `range` is the sheet's span for a movable load.
// Envelope lines are weight-arm point pairs with straight lines between them. `orLess`: the sheet says the
// lowest point's limit holds "or less"; without it, a weight under the lowest point is outside the table.

const cessna172Stations = [
  { name: "Front seats", range: [34, 46] },
  { name: "Rear seats", arm: 73 },
];

const cessna182Stations = [
  { name: "Front seats" },
  { name: "Rear seats" },
  { name: "Baggage area A", range: [82, 109], max: { lb: 120, kg: 54.4311 } },
  { name: "Baggage area B", range: [109, 134], max: { lb: 80, kg: 36.2874 } },
];

const cessna206Stations = [
  { name: "Front seats", range: [34, 48] },
  { name: "Middle seats", range: [69, 79] },
  { name: "Rear seats", arm: 98 },
  { name: "Baggage", range: [109, 145], max: { lb: 180, kg: 81.6466 } },
];

const cirrusStations = [
  { name: "Front seats" },
  { name: "Rear seats" },
  { name: "Baggage", arm: { in: 208, m: 5.283 }, max: { lb: 130, kg: 59 } },
];

const cirrusDatum = "2.54 m (100 in) in front of the firewall";

const sr22Envelope = {
  forward: [[952, 3.5], [1225, 3.533], [1542, 3.614]],
  aft: [[952, 3.762], [1542, 3.762]],
};
const sr22HeavyEnvelope = {
  forward: [[952, 3.5], [1225, 3.533], [1633, 3.637]],
  aft: [[952, 3.762], [1633, 3.762]],
};
const sr22NoLandingZone = {
  landingForward: [[1456, 3.592], [1542, 3.625]],
  notes: ["No landing forward of the line from 3.592 m at 1,456 kg to 3.625 m at 1,542 kg."],
};

function da40(name, weights, tank) {
  return {
    name,
    ...weights,
    envelope: { forward: [[980, 2.4], [1200, 2.48]], aft: [[1200, tank.aft]], orLess: true },
    usable: tank.usable,
  };
}
const da40Standard = { aft: 2.59, usable: { gal: 40.2, L: 152.2 } };
const da40LongRange = { aft: 2.55, usable: { gal: 50, L: 189.2 } };
const da40Light = { maxTakeoff: { kg: 1150, lb: 2535 }, maxLanding: { kg: 1092, lb: 2407 } };
const da40Heavy = { maxTakeoff: { kg: 1200, lb: 2646 }, maxLanding: { kg: 1150, lb: 2535 } };

export const AIRCRAFT = [
  {
    slug: "cessna-172s",
    name: "Cessna 172S",
    sheet: "EASA TCDS IM.A.051 Issue 11",
    units: "lb-in",
    variants: [
      {
        name: "172S",
        maxRamp: { lb: 2558, kg: 1160.29 },
        maxTakeoff: { lb: 2550, kg: 1156.66 },
        maxLanding: { lb: 2550, kg: 1156.66 },
        envelope: { forward: [[1950, 35], [2550, 41]], aft: [[2550, 47.3]], orLess: true },
        stations: [
          ...cessna172Stations,
          { name: "Baggage area 1", range: [82, 108], max: { lb: 120, kg: 54.4311 } },
          { name: "Baggage area 2", range: [108, 142], max: { lb: 50, kg: 22.6795 } },
        ],
        combined: [{ names: ["Baggage area 1", "Baggage area 2"], max: { lb: 120, kg: 54.4311 } }],
        utility: "Utility category: 2,200 lb; CG 37.5 to 40.5 in at 2,200 lb, 35.0 to 40.5 in at 1,950 lb or less.",
      },
      {
        name: "172R",
        maxRamp: { lb: 2457, kg: 1114.48 },
        maxTakeoff: { lb: 2450, kg: 1111.3 },
        maxLanding: { lb: 2450, kg: 1111.3 },
        envelope: { forward: [[1950, 35], [2450, 40]], aft: [[2450, 47.3]], orLess: true },
        stations: [...cessna172Stations, { name: "Baggage", arm: 95, max: { lb: 120, kg: 54.4311 } }],
        notes: ["A 172R with Cessna kit MK172-72-01 has the 172S weights and limits."],
        utility: "Utility category: 2,100 lb (CG 36.5 to 40.5 in), or 2,200 lb (CG 37.5 to 40.5 in) with POH 172RPHAUS-04 or later or 172RPHBUS-00; 35.0 to 40.5 in at 1,950 lb or less.",
      },
    ],
    fuel: { arm: 48, usable: { gal: 53, L: 200.627 } },
  },
  {
    slug: "cessna-182",
    name: "Cessna 182",
    title: "Cessna 182S/182T",
    sheet: "EASA TCDS IM.A.052 Issue 10",
    units: "lb-in",
    datum: "Lower portion of the front face of the firewall",
    variants: [
      {
        name: "182S",
        maxRamp: { lb: 3110, kg: 1410.67 },
        maxTakeoff: { lb: 3100, kg: 1406.14 },
        maxLanding: { lb: 2950, kg: 1338.1 },
        envelope: { forward: [[2250, 33], [3100, 40.9]], aft: [[3100, 46]], orLess: true },
        fuelArm: 46.5,
        usable: { gal: 88, L: 333.116 },
      },
      {
        name: "182T",
        maxRamp: { lb: 3110, kg: 1410.67 },
        maxTakeoff: { lb: 3100, kg: 1406.14 },
        maxLanding: { lb: 2950, kg: 1338.1 },
        envelope: { forward: [[2250, 33], [2700, 35.5], [3100, 40.9]], aft: [[3100, 46]], orLess: true },
        fuelArm: 46.5,
        usable: { gal: 87, L: 329.331 },
      },
      {
        name: "T182T",
        maxRamp: { lb: 3110, kg: 1410.67 },
        maxTakeoff: { lb: 3100, kg: 1406.14 },
        maxLanding: { lb: 2950, kg: 1338.1 },
        envelope: { forward: [[2250, 33], [2700, 35.5], [3100, 40.9]], aft: [[3100, 46]], orLess: true },
        usable: { gal: 87, L: 329.331 },
      },
    ],
    stations: cessna182Stations,
    combined: [{ names: ["Baggage area A", "Baggage area B"], max: { lb: 200, kg: 90.7185 } }],
  },
  {
    slug: "cessna-206",
    name: "Cessna 206",
    title: "Cessna 206H",
    sheet: "EASA TCDS IM.A.053 Issue 10",
    units: "lb-in",
    datum: "Front face of the firewall (fuselage station 0.0)",
    variants: [
      {
        name: "206H",
        maxRamp: { lb: 3614, kg: 1639.28 },
        maxTakeoff: { lb: 3600, kg: 1632.98 },
        maxLanding: { lb: 3600, kg: 1632.98 },
        usableNote: "88 US gal (333.1 L) on serials 20608001 to 20608173",
      },
      {
        name: "T206H",
        maxRamp: { lb: 3617, kg: 1640.64 },
        maxTakeoff: { lb: 3600, kg: 1632.93 },
        maxLanding: { lb: 3600, kg: 1632.93 },
        usableNote: "88 US gal (333.1 L) on serials T20608001 to T20608361",
      },
    ],
    envelope: { forward: [[2500, 33], [3600, 42.5]], aft: [[3600, 49.7]], orLess: true },
    stations: cessna206Stations,
    fuel: { usable: { gal: 87, L: 329.331 } },
  },
  {
    slug: "cirrus-sr20",
    name: "Cirrus SR20",
    sheet: "EASA TCDS IM.A.007 Issue 19",
    units: "kg-m",
    datum: cirrusDatum,
    variants: [
      {
        name: "S/N 1005 to 1147 without SB 20-01-00",
        maxTakeoff: { kg: 1315, lb: 2900 },
        maxLanding: { kg: 1315, lb: 2900 },
        envelope: {
          forward: [[952, 3.523], [1222, 3.581], [1315, 3.632]],
          aft: [[952, 3.673], [1166, 3.744], [1245, 3.757], [1315, 3.764]],
        },
      },
      {
        name: "S/N 1148 to 1877, 1879 to 1885, or 1005 to 1147 with SB 20-01-00",
        maxTakeoff: { kg: 1361, lb: 3000 },
        maxLanding: { kg: 1315, lb: 2900 },
        maxZeroFuel: { kg: 1315, lb: 2900 },
        envelope: {
          forward: [[952, 3.523], [1222, 3.581], [1361, 3.66]],
          aft: [[952, 3.673], [1166, 3.744], [1315, 3.762], [1361, 3.759]],
        },
        notes: ["All weight over 1,315 kg (2,900 lb) must be wing fuel."],
      },
      {
        name: "S/N 1878, 1886 and on, IO-360-ES",
        maxTakeoff: { kg: 1383, lb: 3050 },
        maxLanding: { kg: 1383, lb: 3050 },
        envelope: { forward: [[953, 3.5], [1225, 3.533], [1383, 3.574]], aft: [[953, 3.762], [1383, 3.762]] },
      },
      {
        name: "S/N 2339 and on, IO-390",
        maxTakeoff: { kg: 1429, lb: 3150 },
        maxLanding: { kg: 1429, lb: 3150 },
        envelope: { forward: [[953, 3.5], [1225, 3.533], [1429, 3.584]], aft: [[953, 3.762], [1429, 3.762]] },
      },
    ],
    stations: cirrusStations,
    fuel: { usable: { gal: 56, L: 212 } },
  },
  {
    slug: "cirrus-sr22",
    name: "Cirrus SR22",
    title: "Cirrus SR22 and SR22T",
    sheet: "EASA TCDS IM.A.007 Issue 19",
    units: "kg-m",
    datum: cirrusDatum,
    variants: [
      {
        name: "SR22 S/N 0002 to 2333, 2335 to 2419, 2421 to 2437",
        maxTakeoff: { kg: 1542, lb: 3400 },
        maxLanding: { kg: 1542, lb: 3400 },
        envelope: { ...sr22Envelope, ...sr22NoLandingZone },
        notes: sr22NoLandingZone.notes,
        usable: { gal: 81, L: 306.6 },
      },
      {
        name: "SR22 S/N 2334, 2420, 2438 to 3914",
        maxTakeoff: { kg: 1542, lb: 3400 },
        maxLanding: { kg: 1542, lb: 3400 },
        envelope: sr22Envelope,
        usable: { gal: 92, L: 348.3 },
      },
      {
        name: "SR22 S/N 3915 and on",
        maxTakeoff: { kg: 1633, lb: 3600 },
        maxLanding: { kg: 1633, lb: 3600 },
        maxZeroFuel: { kg: 1542, lb: 3400 },
        envelope: sr22HeavyEnvelope,
        usable: { gal: 92, L: 348.3 },
      },
      {
        name: "SR22T S/N 0001 to 0441",
        maxTakeoff: { kg: 1542, lb: 3400 },
        maxLanding: { kg: 1542, lb: 3400 },
        envelope: { ...sr22Envelope, ...sr22NoLandingZone },
        notes: sr22NoLandingZone.notes,
        usable: { gal: 92, L: 348.3 },
      },
      {
        name: "SR22T S/N 0442 and on",
        maxTakeoff: { kg: 1633, lb: 3600 },
        maxLanding: { kg: 1633, lb: 3600 },
        maxZeroFuel: { kg: 1542, lb: 3400 },
        envelope: sr22HeavyEnvelope,
        usable: { gal: 92, L: 348.3 },
      },
    ],
    stations: cirrusStations,
    fuel: {},
  },
  {
    slug: "piper-archer",
    name: "Piper Archer",
    title: "Piper Archer PA-28-181",
    sheet: "EASA TCDS IM.A.234 Issue 8",
    units: "lb-in",
    datum: "78.4 in (1.991 m) forward of the inboard intersection of the straight and tapered wing leading edges",
    variants: [
      {
        name: "PA-28-181 Archer III",
        maxRamp: { lb: 2558, kg: 1161 },
        maxTakeoff: { lb: 2550, kg: 1157 },
        envelope: { forward: [[2050, 82], [2550, 88.6]], aft: [[2050, 93], [2550, 93]] },
        utility: "Utility category: 2,130 lb; CG 83.0 to 93.0 in at 2,130 lb, 82.0 to 93.0 in at 2,050 lb.",
      },
    ],
    stations: [
      { name: "Front seats" },
      { name: "Rear seats" },
      { name: "Baggage", arm: { in: 142.8, m: 3.627 }, max: { lb: 200, kg: 91 } },
    ],
    fuel: { usable: { gal: 48, L: 182 } },
  },
  {
    slug: "diamond-da40",
    name: "Diamond DA40",
    sheet: "EASA TCDS IM.A.022 Issue 24",
    units: "kg-m",
    datum: "2.194 m in front of the leading edge of the stub wing at the wing joint",
    variants: [
      da40("DA 40, standard tank", da40Light, da40Standard),
      da40("DA 40, long range tank", da40Light, da40LongRange),
      da40("DA 40 with MÄM 40-227, standard tank", da40Heavy, da40Standard),
      da40("DA 40 with MÄM 40-227, long range tank", da40Heavy, da40LongRange),
    ],
    stations: [
      { name: "Front seats" },
      { name: "Rear seats" },
      { name: "Baggage behind rear seats", max: { kg: 30, lb: 66.14 } },
      { name: "Baggage tube", max: { kg: 5, lb: 11.02 } },
    ],
    notes: [
      "With the baggage extension (OÄM 40-163) the baggage limit is 45 kg (100 lb).",
      "A landing weight of 1,150 kg (2,535 lb) needs MÄM 40-123 or the tall gear strut (OÄM 40-283).",
    ],
    fuel: {},
    utility: "Utility category: 980 kg (2,161 lb).",
  },
];

/** A model's variant with the model-wide fields filled in. */
export function variantOf(model, index) {
  const v = model.variants[index] ?? model.variants[0];
  return {
    ...v,
    envelope: v.envelope ?? model.envelope,
    stations: v.stations ?? model.stations,
    combined: v.combined ?? model.combined ?? [],
    fuelArm: v.fuelArm ?? model.fuel?.arm,
    usable: v.usable ?? model.fuel?.usable,
    notes: [...(v.notes ?? []), ...(model.notes ?? [])],
    utility: v.utility ?? model.utility,
  };
}
