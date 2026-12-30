// Published fuel burn by aircraft and average fuel prices for the aviation fuel calculator.
// Flows in US gal per hour as the source prints them; `power` is null where the source names no power setting.
// `tanks` is usable fuel in US gal, null when the source gives none or it depends on the serial number; `tanksNote` says which tanks, or what is known without a figure.

import { AIRCRAFT as TYPE_DATA, variantOf } from "./weight-and-balance-aircraft.js";

const DA40 = { name: "Diamond Aircraft", url: "https://www.diamondaircraft.com/en/private-owners/aircraft/da40/tech-specs/" };
const DA62 = { name: "Diamond Aircraft", url: "https://www.diamondaircraft.com/en/private-owners/aircraft/da62/tech-specs/" };
const FLYING = { name: "Flying magazine", url: "https://www.flyingmag.com/buyers-single-engine-pistons/" };

/// Usable gallons from the type certificate data sheets of the weight and balance calculator.
function usable(slug, variant) {
  const model = TYPE_DATA.find(model => model.slug === slug);
  return variantOf(model, model.variants.findIndex(({ name }) => name === variant)).usable.gal;
}

export const AIRCRAFT = [
  { id: "da40-xlt", name: "Diamond DA40 XLT", fuel: "avgas", flow: 8.2, power: "65%", tanks: usable("diamond-da40", "DA 40 with MÄM 40-227, long range tank"), tanksNote: "long range tank", source: DA40 },
  { id: "da40-ng", name: "Diamond DA40 NG", fuel: "jet", flow: 5.1, power: "60%", tanks: null, tanksNote: "39 gal total capacity", source: DA40 },
  { id: "da62", name: "Diamond DA62", fuel: "jet", flow: 11.8, power: "60% at 12,000 ft, both engines", tanks: 86.4, tanksNote: "with the auxiliary tank", source: DA62 },
  { id: "c172s", name: "Cessna Skyhawk 172S", fuel: "avgas", flow: 10, power: null, tanks: usable("cessna-172s", "172S"), source: FLYING },
  { id: "c182t", name: "Cessna Skylane 182T", fuel: "avgas", flow: 13, power: null, tanks: usable("cessna-182", "182T"), source: FLYING },
  { id: "t206h", name: "Cessna Turbo Stationair HD", fuel: "avgas", flow: 19, power: null, tanks: null, tanksNote: "87 or 88 gal by serial number", source: FLYING },
  { id: "sr22", name: "Cirrus SR22", fuel: "avgas", flow: 13.1, power: null, tanks: null, tanksNote: "81 or 92 gal by serial number", source: FLYING },
  { id: "archer", name: "Piper Archer LX", fuel: "avgas", flow: 9, power: null, tanks: usable("piper-archer", "PA-28-181 Archer III"), source: FLYING },
  { id: "g36", name: "Beechcraft Bonanza G36", fuel: "avgas", flow: 17, power: null, tanks: null, source: FLYING },
  { id: "husky", name: "Aviat Husky A1-C-200", fuel: "avgas", flow: 7.6, power: "55%", tanks: null, source: FLYING },
  { id: "xcub", name: "CubCrafters XCub", fuel: "avgas", flow: 9, power: null, tanks: null, source: FLYING },
];

/// AirNav's nationwide averages in dollars per US gallon.
export const PRICES = { avgas: 7.15, jet: 7.19, date: "29 Dec 2026", url: "https://www.airnav.com/fuel/report.html" };
