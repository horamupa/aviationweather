// Regions of the turbulence forecast: the box of the map, the wind of the upper air by month and what is particular to each region.

/// Large airports as "code lat lon": the first ones in the search for a city and the labels of the map.
export const MAJORS = `
  JFK 40.6 -73.8, EWR 40.7 -74.2, LGA 40.8 -73.9, BOS 42.4 -71.0, PHL 39.9 -75.2, IAD 38.9 -77.5, DCA 38.9 -77.0, BWI 39.2 -76.7, ATL 33.6 -84.4, CLT 35.2 -80.9, MIA 25.8 -80.3, FLL 26.1 -80.2,
  MCO 28.4 -81.3, TPA 28.0 -82.5, ORD 42.0 -87.9, MDW 41.8 -87.8, DTW 42.2 -83.4, MSP 44.9 -93.2, STL 38.7 -90.4, DFW 32.9 -97.0, IAH 30.0 -95.3, DEN 39.9 -104.7, SLC 40.8 -112.0, PHX 33.4 -112.0,
  LAS 36.1 -115.2, LAX 33.9 -118.4, SAN 32.7 -117.2, SFO 37.6 -122.4, SJC 37.4 -121.9, SEA 47.4 -122.3, PDX 45.6 -122.6, ANC 61.2 -150.0, FAI 64.8 -147.9, JNU 58.4 -134.6, HNL 21.3 -157.9, OGG 20.9 -156.4,
  KOA 19.7 -156.0, LIH 22.0 -159.3, YYZ 43.7 -79.6, YUL 45.5 -73.7, YVR 49.2 -123.2, YYC 51.1 -114.0, YEG 53.3 -113.6, YWG 49.9 -97.2, YHZ 44.9 -63.5, YOW 45.3 -75.7, KEF 64.0 -22.6, LHR 51.5 -0.5,
  LGW 51.1 -0.2, MAN 53.3 -2.3, EDI 56.0 -3.4, DUB 53.4 -6.3, CDG 49.0 2.6, ORY 48.7 2.4, AMS 52.3 4.8, BRU 50.9 4.5, FRA 50.0 8.6, MUC 48.4 11.8, DUS 51.3 6.8, BER 52.4 13.5,
  HAM 53.6 10.0, ZRH 47.5 8.5, GVA 46.2 6.1, VIE 48.1 16.6, PRG 50.1 14.3, BUD 47.4 19.3, WAW 52.2 21.0, CPH 55.6 12.7, ARN 59.6 17.9, OSL 60.2 11.1, HEL 60.3 25.0, MAD 40.5 -3.6,
  BCN 41.3 2.1, LIS 38.8 -9.1, FCO 41.8 12.3, MXP 45.6 8.7, ATH 37.9 23.9, IST 41.3 28.7, SAW 40.9 29.3, SVO 56.0 37.4, OTP 44.6 26.1, SOF 42.7 23.4, DXB 25.2 55.4, AUH 24.4 54.6,
  DOH 25.3 51.6, RUH 25.0 46.7, JED 21.7 39.2, KWI 29.2 48.0, BAH 26.3 50.6, MCT 23.6 58.3, AMM 31.7 36.0, BEY 33.8 35.5, TLV 32.0 34.9, BGW 33.3 44.2, IKA 35.4 51.2, DEL 28.6 77.1,
  BOM 19.1 72.9, BLR 13.2 77.7, MAA 13.0 80.2, HYD 17.2 78.4, CCU 22.7 88.4, CMB 7.2 79.9, DAC 23.8 90.4, KTM 27.7 85.4, KHI 24.9 67.2, LHE 31.5 74.4, ISB 33.5 72.8, TAS 41.3 69.3,
  ALA 43.4 77.0, PEK 40.1 116.6, PVG 31.1 121.8, CAN 23.4 113.3, CTU 30.6 103.9, HKG 22.3 113.9, TPE 25.1 121.2, ICN 37.5 126.5, HND 35.5 139.8, NRT 35.8 140.4, KIX 34.4 135.2, CTS 42.8 141.7,
  FUK 33.6 130.5, MNL 14.5 121.0, BKK 13.7 100.7, SIN 1.4 104.0, KUL 2.7 101.7, CGK -6.1 106.7, DPS -8.7 115.2, HAN 21.2 105.8, SGN 10.8 106.7, RGN 16.9 96.1, CAI 30.1 31.4, ALG 36.7 3.2,
  TUN 36.9 10.2, CMN 33.4 -7.6, ACC 5.6 -0.2, LOS 6.6 3.3, ABV 9.0 7.3, ADD 9.0 38.8, NBO -1.3 36.9, DAR -6.9 39.2, EBB 0.0 32.4, KGL -2.0 30.1, LAD -8.9 13.2, JNB -26.1 28.2,
  CPT -34.0 18.6, DUR -29.6 31.1, HRE -17.9 31.1, LUN -15.3 28.5, MRU -20.4 57.7, TNR -18.8 47.5, DSS 14.7 -17.1, SYD -33.9 151.2, MEL -37.7 144.8, BNE -27.4 153.1, PER -31.9 116.0, AKL -37.0 174.8,
  CHC -43.5 172.5, NAN -17.8 177.4, PPT -17.6 -149.6, GUM 13.5 144.8, MEX 19.4 -99.1, CUN 21.0 -86.9, PTY 9.1 -79.4, BOG 4.7 -74.1, LIM -12.0 -77.1, SCL -33.4 -70.8, EZE -34.8 -58.5, GRU -23.4 -46.5,
  GIG -22.8 -43.3,
`.split(",").map(row => row.trim().split(" ")).filter(([code]) => code).map(([code, lat, lon]) => ({ code, lat: Number(lat), lon: Number(lon) }));

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/// `box` is south, north, west, east in degrees; west above east crosses the 180° meridian. `view` is a wider box for the map alone.
/// `wind` is the average wind at 250 hPa, near FL340, in knots, January to December; `belt` is the row of the 2.5° grid with the strongest average wind
/// and its speed. NCEP Reanalysis monthly means for 1991-2020, NOAA PSL, wspd.mon.ltm.1991-2020.nc, weighted by the cosine of the latitude.
export const REGIONS = [
  {
    slug: "united-states", name: "United States", place: "the United States", heading: "US turbulence forecast",
    title: "US Turbulence Forecast: Map for the Next 48 Hours",
    description: "Live US turbulence forecast map for the next 48 hours at FL180, FL240 and FL300, with SIGMETs, G-AIRMET Tango areas and fresh pilot reports.",
    lede: "Forecast bumps over the lower 48 states, in 3-hour steps, with every turbulence warning and pilot report.",
    box: [25, 50, -125, -67], near: ["north-atlantic", "canada", "hawaii"],
    wind: [69, 70, 65, 58, 48, 39, 33, 33, 39, 52, 62, 68],
    belt: [[35, 74], [35, 78], [30, 70], [35, 61], [45, 54], [45, 53], [47.5, 54], [47.5, 50], [50, 57], [47.5, 63], [42.5, 69], [37.5, 76]],
    expect: [
      "The belt of strongest wind near FL340 follows the seasons. In January and February it lies near 35° N, across the southern half of the country, at 74 to 78 kt on average. By July and August it is near 47.5° N, along the Canadian border, and down to 50 to 54 kt. A summer flight from Dallas to Atlanta is well south of it; a winter one is close to it.",
      "This is the best covered sky on the map. Three kinds of evidence overlap here: SIGMETs for severe turbulence, G-AIRMET Tango areas for moderate turbulence, and <a href=\"/tools/pireps.html\">pilot reports</a> from crews, more of them than anywhere else.",
      "Around Denver, look below the forecast colours too. Air around mountains causes turbulence, and much of it sits lower than FL180, where the model does not reach. G-AIRMET areas and pilot reports cover that part.",
    ],
  },
  {
    slug: "north-atlantic", name: "North Atlantic", place: "the North Atlantic", heading: "North Atlantic turbulence forecast",
    title: "North Atlantic Turbulence Forecast: 48-Hour Live Map",
    description: "Live North Atlantic turbulence forecast map for the next 48 hours. Check a transatlantic flight in 3-hour steps, with SIGMETs over the ocean and wind by month.",
    lede: "The Atlantic Ocean between North America and Europe, in 3-hour steps, for transatlantic flights.",
    box: [35, 65, -60, -10], near: ["united-states", "europe", "canada"],
    wind: [62, 61, 55, 51, 47, 44, 41, 42, 48, 55, 58, 60],
    belt: [[47.5, 73], [45, 70], [45, 60], [45, 57], [45, 54], [47.5, 54], [50, 57], [50, 58], [52.5, 63], [50, 65], [50, 69], [47.5, 69]],
    expect: [
      "The strongest wind near FL340 hardly leaves the flight paths between the United States and Europe. It averages 54 to 73 kt and stays between 45° and 52.5° N in every month, so a transatlantic flight meets it all year. July is the calmest month at 41 kt over the whole area, January the windiest at 62 kt.",
      "Over the ocean the warnings are SIGMETs from the oceanic centres: New York, Gander, Santa Maria, Shanwick and Reykjavik. There are no G-AIRMET areas here, and few pilot reports reach the public feed, so the forecast colours carry more of the weight than over land.",
      "A night flight to Europe takes six to eight hours, and the pattern moves in that time. The route check below reads the forecast for the hour you reach each point, not for takeoff.",
    ],
  },
  {
    slug: "europe", name: "Europe", place: "Europe", heading: "Europe turbulence forecast",
    title: "Europe Turbulence Forecast: Map for the Next 48 Hours",
    description: "Live Europe turbulence forecast map for the next 48 hours at three flight levels, with current European SIGMETs and the average wind near FL340 by month.",
    lede: "European airspace from Portugal to the Black Sea, in 3-hour steps, with the SIGMETs in force.",
    box: [35, 70, -10, 40], near: ["north-atlantic", "middle-east", "africa"],
    wind: [49, 48, 47, 43, 40, 39, 39, 39, 42, 44, 47, 49],
    belt: [[35, 56], [35, 58], [35, 57], [35, 57], [35, 50], [35, 45], [40, 44], [52.5, 43], [57.5, 46], [55, 50], [35, 51], [35, 56]],
    expect: [
      "Europe has two windy zones that take turns. From November to June the average wind near FL340 is strongest along the southern edge of this map, 35° N, the latitude of Crete and Cyprus, at 45 to 58 kt. From August to October the peak is in the north, between 52.5° and 57.5° N, the latitudes of Ireland, Britain and Denmark.",
      "The seasons differ less than over America or Asia: 49 kt in December and January against 39 kt in summer, averaged over the area.",
      "Each country issues its own SIGMETs, so one patch of rough air can appear as two or three neighbouring areas. European crews report to their controllers, and almost none of those reports reach the public feed. No markers over Europe does not mean a smooth sky.",
    ],
  },
  {
    slug: "alaska", name: "Alaska", place: "Alaska", heading: "Alaska turbulence forecast",
    title: "Alaska Turbulence Forecast: Map for the Next 48 Hours",
    description: "Live Alaska turbulence forecast map for the next 48 hours at FL180, FL240 and FL300, with Anchorage SIGMETs, pilot reports and the windiest months.",
    lede: "Alaska and the Gulf, in 3-hour steps, with SIGMETs for the Anchorage region and pilot reports.",
    box: [52, 72, -170, -130], near: ["pacific", "canada", "united-states"],
    wind: [41, 42, 40, 36, 34, 31, 35, 41, 45, 45, 44, 43],
    belt: [[52.5, 47], [52.5, 49], [52.5, 51], [52.5, 47], [52.5, 44], [52.5, 44], [52.5, 49], [52.5, 53], [52.5, 61], [52.5, 63], [52.5, 61], [52.5, 56]],
    expect: [
      "Autumn is the windy season aloft: September and October average 45 kt near FL340, June only 31 kt. The wind is strongest along the southern edge of this map in every month, near 52.5° N, and reaches 61 to 63 kt there from September to November. Flights along the Aleutians are closest to it.",
      "SIGMETs for Alaska come from the Alaska Aviation Weather Unit in Anchorage. Its AIRMETs are text bulletins and are not drawn here. The unit also publishes its own <a href=\"https://www.weather.gov/aawu/turb\">turbulence forecast charts</a>.",
      "Much flying in Alaska is far below FL180, where this forecast starts. For those altitudes use the AIRMETs, the charts and <a href=\"/tools/pireps.html\">pilot reports</a>.",
    ],
  },
  {
    slug: "hawaii", name: "Hawaii", place: "Hawaii", heading: "Hawaii turbulence forecast",
    title: "Hawaii Turbulence Forecast: Map for the Next 48 Hours",
    description: "Live Hawaii turbulence forecast map for the next 48 hours: the islands and the route from the mainland, with Honolulu SIGMETs and wind by month.",
    lede: "The islands and the crossing from the mainland, in 3-hour steps, with the SIGMETs in force.",
    box: [17, 24, -162, -153], view: [12, 42, -165, -115], near: ["pacific", "united-states", "asia"],
    wind: [54, 57, 58, 46, 36, 30, 29, 25, 26, 31, 38, 44],
    belt: [[22.5, 62], [22.5, 65], [22.5, 60], [17.5, 51], [17.5, 41], [17.5, 32], [22.5, 31], [22.5, 31], [22.5, 29], [20, 32], [20, 38], [22.5, 47]],
    expect: [
      "Over the islands the wind near FL340 peaks in March at 58 kt and is lightest in August at 25 kt. From January to March the strongest part, 60 to 65 kt, lies near 22.5° N, the latitude of Kauai.",
      "The map opens wide enough to show the crossing from California, because most of a flight to Hawaii is over open ocean. The numbers in the line above are for the islands alone.",
      "SIGMETs around the islands are issued by the Weather Service Forecast Office in Honolulu, and those on the way from the mainland by the Aviation Weather Center. Honolulu also writes AIRMETs, for example for low-level turbulence near the mountains. They are text bulletins and are not drawn here.",
    ],
  },
  {
    slug: "canada", name: "Canada", place: "Canada", heading: "Canada turbulence forecast",
    title: "Canada Turbulence Forecast: Map for the Next 48 Hours",
    description: "Live Canada turbulence forecast map for the next 48 hours at FL180, FL240 and FL300, with Canadian SIGMETs, pilot reports and average wind by month.",
    lede: "Canadian airspace coast to coast, in 3-hour steps, with SIGMETs and pilot reports.",
    box: [42, 70, -140, -53], near: ["united-states", "north-atlantic", "alaska"],
    wind: [55, 52, 49, 46, 45, 44, 42, 44, 50, 54, 55, 54],
    belt: [[42.5, 72], [42.5, 70], [42.5, 65], [42.5, 61], [45, 56], [45, 55], [47.5, 53], [47.5, 51], [52.5, 60], [47.5, 64], [45, 70], [42.5, 74]],
    expect: [
      "The strongest wind near FL340 runs along the south of the country, where most flights are. From November to April it averages 61 to 74 kt between 42.5° and 45° N, the latitude of Toronto and Montreal. In summer it eases to 51 to 55 kt and by July moves up to 47.5° N, closer to Vancouver and Winnipeg.",
      "September stands out: the strongest wind is then near 52.5° N, the latitude of Saskatoon, at 60 kt.",
      "Canadian SIGMETs are on the map. US G-AIRMET areas end near the border, so an empty map north of it is not a sign of better air than south of it. <a href=\"/tools/pireps.html\">Pilot reports</a> are fewer than over the United States.",
    ],
  },
  {
    slug: "pacific", name: "Pacific", place: "the Pacific", heading: "Pacific turbulence forecast",
    title: "Pacific Turbulence Forecast: Map for the Next 48 Hours",
    description: "Live Pacific turbulence forecast map for the next 48 hours, from Japan to the US West Coast, with ocean SIGMETs, 3-hour steps and average wind by month.",
    lede: "The Pacific Ocean from Japan to the West Coast, in 3-hour steps, across the date line.",
    box: [20, 55, 140, -125], near: ["hawaii", "asia", "alaska"],
    wind: [71, 71, 65, 57, 48, 40, 32, 33, 41, 50, 59, 67],
    belt: [[32.5, 105], [32.5, 98], [35, 81], [40, 78], [40, 72], [42.5, 63], [47.5, 48], [50, 53], [47.5, 68], [45, 80], [40, 82], [37.5, 95]],
    expect: [
      "The Pacific swings further between seasons than the Atlantic. In January the strongest wind near FL340 averages 105 kt near 32.5° N, the latitude of southern Japan. In July it is 48 kt near 47.5° N. The windiest months over the whole area are January and February, the calmest is July.",
      "A flight from Asia to America often rides that wind, and a flight the other way goes around it, so the two directions can have a very different ride on the same day. Check each of them on its own.",
      "Warnings are SIGMETs for the big ocean regions, such as Oakland, Anchorage and Fukuoka. Pilot reports are rare in the middle of the ocean.",
    ],
  },
  {
    slug: "asia", name: "Asia", place: "Asia", heading: "Asia turbulence forecast",
    title: "Asia Turbulence Forecast: Map for the Next 48 Hours",
    description: "Live Asia turbulence forecast map for the next 48 hours, from India to Japan, with current SIGMETs, three flight levels and average wind by month.",
    lede: "India, China, Southeast Asia, Korea and Japan, in 3-hour steps, with the SIGMETs in force.",
    box: [5, 55, 65, 145], near: ["middle-east", "pacific", "europe"],
    wind: [56, 55, 51, 44, 35, 30, 28, 29, 33, 38, 46, 53],
    belt: [[30, 113], [30, 108], [27.5, 93], [27.5, 70], [35, 59], [37.5, 58], [40, 51], [42.5, 55], [40, 64], [35, 69], [30, 87], [30, 105]],
    expect: [
      "Asia has the strongest wind belt of the ten regions here. In January it averages 113 kt near 30° N, a line from northern India across central China to the south of Japan. In summer it fades to 51 to 55 kt and moves north to between 40° and 42.5° N, close to Beijing.",
      "The average for the whole area hides this, 56 kt in January, because the south has light wind all year. Singapore, Bangkok and Manila lie far south of the belt. There thunderstorms matter more than wind, and the coloured forecast does not include them: watch the storm SIGMETs.",
      "Very few pilot reports from Asia reach the public feed, so the forecast and the SIGMETs are what you have.",
    ],
  },
  {
    slug: "middle-east", name: "Middle East", place: "the Middle East", heading: "Middle East turbulence forecast",
    title: "Middle East Turbulence Forecast: Map for the Next 48 Hours",
    description: "Live Middle East turbulence forecast map for the next 48 hours at three flight levels, with current SIGMETs and the average wind near FL340 by month.",
    lede: "From Turkey and Egypt to Iran and Oman, in 3-hour steps, with the SIGMETs in force.",
    box: [12, 42, 32, 63], near: ["asia", "africa", "europe"],
    wind: [68, 68, 62, 51, 40, 32, 28, 27, 29, 36, 48, 59],
    belt: [[27.5, 101], [27.5, 103], [27.5, 90], [27.5, 69], [30, 57], [37.5, 58], [40, 55], [40, 52], [37.5, 53], [32.5, 54], [27.5, 70], [27.5, 84]],
    expect: [
      "Winter and summer are two different skies. In January and February the strongest wind near FL340 averages 101 to 103 kt near 27.5° N, over northern Saudi Arabia and the Gulf. From June to September it is only 52 to 58 kt and has moved to between 37.5° and 40° N, over Turkey and northern Iran.",
      "A flight from Europe to Dubai or Doha crosses that belt shortly before landing in winter, and over Turkey in summer.",
      "Turbulence warnings here are SIGMETs from the national weather offices. Almost no pilot reports from the region reach the public feed.",
    ],
  },
  {
    slug: "africa", name: "Africa", place: "Africa", heading: "Africa turbulence forecast",
    title: "Africa Turbulence Forecast: Map for the Next 48 Hours",
    description: "Live Africa turbulence forecast map for the next 48 hours, from Cairo to Cape Town, with current SIGMETs, three flight levels and average wind by month.",
    lede: "The whole continent, in 3-hour steps, from the Mediterranean to the Cape.",
    box: [-35, 37, -18, 51], near: ["middle-east", "europe", "asia"],
    wind: [38, 37, 36, 36, 35, 32, 32, 31, 30, 30, 34, 36],
    belt: [[25, 85], [25, 89], [25, 85], [25, 72], [-35, 57], [-35, 66], [-35, 66], [-35, 67], [-35, 69], [-35, 62], [27.5, 62], [27.5, 73]],
    expect: [
      "The average for the continent looks flat, 30 to 38 kt all year, and that is misleading. Africa has windy air at both ends and light wind in between. From December to April the peak is in the north, 72 to 89 kt near 25° to 27.5° N, over the Sahara. From May to October it is along the southern edge of the map, 35° S, at 57 to 69 kt, by Cape Town.",
      "Between the two belts, over Lagos, Nairobi and Kinshasa, thunderstorms matter more than wind. The coloured forecast does not show them: look at the storm SIGMETs.",
      "Almost no pilot reports from Africa reach the public feed, and SIGMETs come from many separate offices. An empty map means no one has issued a warning, not that the air is smooth.",
    ],
  },
];
