// Published crosswind figures by aircraft version, in knots. The hub table, the twelve type pages and the check on them read this file.
// A page is static HTML: after a change here the same figure has to be changed in /tools/crosswind-limits.html and /tools/crosswind-limits/.

export const SOURCES = {
  nlr: { title: "NLR-TP-2001-217, table 2", year: 2001, url: "https://reports.nlr.nl/server/api/core/bitstreams/81ef0555-fb3f-4be3-a3c6-5b5c5f66325c/content" },
  c150: { title: "Cessna 150M handbook, 1977", year: 1977, url: "https://www.aopa.org/news-and-media/all-news/2010/february/26/cust-(9)" },
  c152: { title: "Cessna 152 handbook, 1978", year: 1978, url: "https://rotatepilot.com/guides/cessna-152-guide" },
  c172n: { title: "NTSB report LAX97LA166", year: 1997, url: "https://data.ntsb.gov/carol-repgen/api/Aviation/ReportMain/GenerateNewestReport/29777/pdf" },
  c172s: { title: "Cessna 172S NAV III manual 172SPHAUS-03", year: 2005, url: "https://kerrville.cap.gov/media/cms/C172SP_IM_2005_navIII_B45C89F810DC8.pdf" },
  c172s2: { title: "Cessna 172S handbook 172SPHBUS-02", year: 2010, url: "https://txwg.cap.gov/media/cms/N769CP_36D3BCCD33047.pdf" },
  c182: { title: "Cessna 182T NAV III manual 182TPHAUS-04", year: 2005, url: "https://kerrville.cap.gov/media/cms/C182T_PIM_NAV_III_40A06356D07A3.pdf" },
  diamond: { title: "Diamond DA40 technical specifications", year: 2026, url: "https://www.diamondaircraft.com/en/private-owners/aircraft/da40/tech-specs/" },
  bea: { title: "BEA report on DA40 D F-HPYB", year: 2019, url: "https://bea.aero/en/investigation-reports/notified-events/detail/accident-to-the-diamond-da40-d-registered-f-hpyb-on-18-12-2019-at-brest-bretagne-ad/" },
  sr22: { title: "Cirrus SR22 handbook 13772-006", year: 2019, url: "https://rotatepilot.com/guides/cirrus-sr22-guide" },
  boldmethod: { title: "Boldmethod", year: 2023, url: "https://www.boldmethod.com/learn-to-fly/maneuvers/how-maximum-demonstrated-crosswind-is-calculated-ga-aircraft/" },
  bfu: { title: "BFU report 5X003-0/08", year: 2010, url: "https://www.bfu-web.de/DE/Publikationen/Untersuchungsberichte/2008/Bericht_08_5X003_A320_Hamburg-Seitenwindlandung.pdf?__blob=publicationFile" },
  tpg: { title: "Charlie Page in The Points Guy", year: 2021, url: "https://thepointsguy.com/airline/pilots-manage-crosswind-landings/" },
  a380: { title: "FlightGlobal", year: 2006, url: "https://www.flightglobal.com/airframers/2006/11/crosswinds-prove-no-problem-for-the-a380/" },
};

/// `kt` is one figure for takeoff and landing; `takeoff` and `landing` are separate ones. `gust` is the published figure for gusts.
/// `flaps` holds the figure of each flap setting. `type` is the slug of the page that covers the version.
const light = (id, type, maker, name, figures, source) => ({ id, type, maker, name, group: "light", status: "demonstrated", source, ...figures });
const nlr = (group, maker, name, figures, type = null) =>
  ({ id: `${maker} ${name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"), type, maker, name, group, status: "demonstrated", source: "nlr", ...typeof figures === "number" ? { kt: figures } : figures });

export const RECORDS = [
  light("150m", "cessna-150", "Cessna", "150M (1977)", { kt: 13 }, "c150"),
  light("152", "cessna-152", "Cessna", "152 (1978)", { kt: 12 }, "c152"),
  light("172n", "cessna-172", "Cessna", "172N (1977)", { kt: 15 }, "c172n"),
  light("172s", "cessna-172", "Cessna", "172S, earlier", { kt: 15 }, "c172s"),
  light("172s-2", "cessna-172", "Cessna", "172S, handbook -02",
    { takeoff: 20, landing: 15, flaps: { takeoff: { UP: 20, "10°": 20 }, landing: { FULL: 15, "10°": 20 } } }, "c172s2"),
  light("182t", "cessna-182", "Cessna", "182T", { kt: 15 }, "c182"),
  light("da40-xlt", "diamond-da40", "Diamond", "DA40 XLT", { kt: 20 }, "diamond"),
  light("da40-ng", "diamond-da40", "Diamond", "DA40 NG", { kt: 25 }, "diamond"),
  light("da40-d", "diamond-da40", "Diamond", "DA40 D", { kt: 20 }, "bea"),
  light("sr22-g6", "cirrus-sr22", "Cirrus", "SR22 G6", { kt: 21 }, "sr22"),
  light("sr22t-g6", "cirrus-sr22", "Cirrus", "SR22T G6", { kt: 21 }, "boldmethod"),

  nlr("airliner", "Airbus", "A300-600", 32),
  nlr("airliner", "Airbus", "A310-200/300", 28),
  { ...nlr("airliner", "Airbus", "A320-100/200", { takeoff: 29, landing: 33, gust: 38 }, "airbus-a320"), source: "bfu" },
  nlr("airliner", "Airbus", "A321", { takeoff: 27, landing: 28 }, "airbus-a320"),
  nlr("airliner", "Airbus", "A330-300", { takeoff: 17, landing: 22 }),
  nlr("airliner", "Airbus", "A340-200/300", 27),
  { ...nlr("airliner", "Airbus", "A380", { kt: 40, gust: 56 }, "airbus-a380"), status: "flight test", source: "a380" },
  nlr("airliner", "Boeing", "707-300B ADV/C", 33),
  nlr("airliner", "Boeing", "727-100/200", 29),
  nlr("airliner", "Boeing", "737-100/200", 29, "boeing-737"),
  nlr("airliner", "Boeing", "737-300/400/500 without winglets", 35, "boeing-737"),
  nlr("airliner", "Boeing", "747-100/200", 28, "boeing-747"),
  nlr("airliner", "Boeing", "747SP", { takeoff: 34, landing: 32 }, "boeing-747"),
  nlr("airliner", "Boeing", "747-400", 30, "boeing-747"),
  nlr("airliner", "Boeing", "757-200", 30),
  nlr("airliner", "Boeing", "767-200", 29),
  nlr("airliner", "Boeing", "767-300", 33),
  nlr("airliner", "Boeing", "777-200", 38, "boeing-777"),
  { ...nlr("airliner", "Boeing", "787", { landing: 40 }, "boeing-787"), status: "limit", source: "tpg" },
  nlr("airliner", "Douglas", "DC-8-61", 17),
  nlr("airliner", "Douglas", "DC-8-62", 32),
  nlr("airliner", "Douglas", "DC-8-63", 23.5),
  nlr("airliner", "Douglas", "DC-8-71/72/73", 28),
  nlr("airliner", "Douglas", "DC-9-30/34/40", 36),
  nlr("airliner", "Douglas", "DC-9-50", 28),
  nlr("airliner", "Douglas", "DC-10-10/30", 29),
  nlr("airliner", "Douglas", "DC-10-40", 23.5),
  nlr("airliner", "Douglas", "MD-11", 35),
  nlr("airliner", "Douglas", "MD-80", 28),
  nlr("airliner", "Douglas", "MD-87", 28),
  nlr("airliner", "Douglas", "MD-90", 30),
  nlr("airliner", "Lockheed", "L-1011-1", 33),
  nlr("airliner", "Lockheed", "L-1011-500", 28),

  nlr("regional", "ATR", "42", { takeoff: 45, landing: 38 }),
  nlr("regional", "ATR", "72", 35),
  nlr("regional", "British Aerospace", "BAe 146-100", { takeoff: 25, landing: 30 }),
  nlr("regional", "British Aerospace", "BAe 146-200", { takeoff: 30, landing: 35 }),
  nlr("regional", "British Aerospace", "Jetstream 4100", 35),
  nlr("regional", "Canadair", "CL-65 Regional Jet", 24),
  nlr("regional", "de Havilland", "DHC-8-100/200/300", 36),
  nlr("regional", "Dornier", "328-100", 21),
  nlr("regional", "Embraer", "EMB-120", 30),
  nlr("regional", "Embraer", "EMB-145", 30),
  nlr("regional", "Fokker", "F27, all series", 25),
  nlr("regional", "Fokker", "F28, all series", 30),
  nlr("regional", "Fokker", "50", 33),
  nlr("regional", "Fokker", "70", 35),
  nlr("regional", "Fokker", "100", 30),
  nlr("regional", "Saab", "340", 35),

  nlr("business", "Canadair", "CL-600/601/604", 24),
  nlr("business", "Cessna", "Citation 500", 25),
  nlr("business", "Cessna", "Citation 550", 23),
  nlr("business", "Cessna", "Citation 560", 20),
  nlr("business", "Cessna", "Citation 650", 25),
  nlr("business", "Cessna", "Citation 750", 21),
  nlr("business", "Dassault", "Falcon 20", 23.5),
  nlr("business", "Dassault", "Falcon 50", 24.7),
  nlr("business", "Dassault", "Falcon 900", 30),
  nlr("business", "Dassault", "Falcon 2000", 35),
  nlr("business", "Gulfstream", "II", 24.5),
  nlr("business", "Gulfstream", "III", 21),
  nlr("business", "Gulfstream", "IV", 24),
  nlr("business", "Learjet", "24", 26),
  nlr("business", "Learjet", "25", 33),
  nlr("business", "Learjet", "31", 30),
  nlr("business", "Learjet", "35/36", 26.5),
  nlr("business", "Learjet", "55", 27),
  nlr("business", "Learjet", "60", 29),
];

export const GROUPS = { light: "Light aircraft", airliner: "Airliners", regional: "Regional aircraft", business: "Business jets" };

/// Boeing's landing guidelines by runway surface, NLR-TP-2001-217, table 3. From simulation and analysis, not demonstrated.
export const BOEING_SURFACES = ["dry", "wet", "water", "snow", "ice"];
export const SURFACE_NAMES = { dry: "Dry", wet: "Wet", water: "Standing water or slush", snow: "Snow, not melting", ice: "Ice, not melting" };
export const BOEING_GUIDELINES = { 737: [40, 40, 20, 35, 17], 747: [36, 32, 20, 25, 15], 757: [40, 40, 20, 35, 17], 767: [40, 40, 20, 35, 17], 777: [45, 40, 20, 35, 17] };
const FOR_SURFACE = { dry: "for a dry runway", wet: "for a wet runway", water: "for standing water or slush", snow: "for snow, not melting", ice: "for ice, not melting" };
const boeing = model => BOEING_SURFACES.map((key, i) => ({ key, label: SURFACE_NAMES[key], kt: BOEING_GUIDELINES[model][i], status: "guideline", where: FOR_SURFACE[key] }));

/// The aircraft with a page of their own. `example` is what the check opens with. `surfaces` are landing figures by runway condition.
export const TYPES = [
  { slug: "cessna-172", name: "Cessna 172", example: { record: "172s-2", runway: "27", wind: "310/18G25" } },
  { slug: "cessna-150", name: "Cessna 150", example: { record: "150m", runway: "09", wind: "140/15" } },
  { slug: "cessna-152", name: "Cessna 152", example: { record: "152", runway: "18", wind: "240/14" } },
  { slug: "cessna-182", name: "Cessna 182", example: { record: "182t", runway: "35", wind: "290/14G19" } },
  { slug: "diamond-da40", name: "Diamond DA40", example: { record: "da40-xlt", runway: "24", wind: "290/20G27" } },
  { slug: "cirrus-sr22", name: "Cirrus SR22", example: { record: "sr22-g6", runway: "16", wind: "210/22G28" } },
  { slug: "boeing-737", name: "Boeing 737", surfaces: boeing(737), example: { record: "boeing-737-300-400-500-without-winglets", runway: "04", wind: "100/24" } },
  { slug: "boeing-747", name: "Boeing 747", surfaces: boeing(747), example: { record: "boeing-747-400", runway: "24", wind: "300/34" } },
  { slug: "boeing-777", name: "Boeing 777", surfaces: boeing(777), example: { record: "boeing-777-200", runway: "12", wind: "190/36" } },
  { slug: "boeing-787", name: "Boeing 787", example: { record: "boeing-787", runway: "23", wind: "280/40" },
    surfaces: [{ key: "6", label: "RWYCC 6, dry", kt: 40, status: "limit", where: "at RWYCC 6" }, { key: "1", label: "RWYCC 1, poor braking", kt: 15, status: "limit", where: "at RWYCC 1" }] },
  { slug: "airbus-a320", name: "Airbus A320", example: { record: "airbus-a320-100-200", runway: "23", wind: "290/35G44" } },
  { slug: "airbus-a380", name: "Airbus A380", example: { record: "airbus-a380", runway: "29", wind: "010/42G55" } },
];
