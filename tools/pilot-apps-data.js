// Pilot apps: the one source for /tools/pilot-apps.html and its split pages.
// The pages are static HTML written from this file, so a change here needs the pages written again.
//
// tier: "Free" (nothing to buy), "Free plan" (works unpaid, has a paid part), "Free trial", "Paid".
// price: the lowest price the vendor shows, in the vendor's currency and billing period; left out when not published.
// platforms: only those the vendor's page or store listing names. A missing one is unconfirmed, not unsupported.
// domain: the product's own domain, for its favicon; null shows the first letter instead.
// best: at most 12 words.

export const CATEGORIES = [
  { slug: "flight-planning", name: "Flight planning" },
  { slug: "weather", name: "Weather" },
  { slug: "logbook", name: "Logbook" },
  { slug: "e6b", name: "E6B and calculators" },
  { slug: "training", name: "Training" },
  { slug: "reference", name: "Reference and tracking" },
];

export const APPS = [
  // Flight planning
  { name: "8Flight Aviator EFB", url: "https://www.eightflight.com/", domain: "eightflight.com", category: "flight-planning", platforms: ["iphone", "ipad"], tier: "Free trial", price: "$129/yr", best: "Comparing FBO fuel prices and forecast weather before a trip" },
  { name: "Airmate", url: "https://www.airmate.aero/?page=why_airmate_is_free", domain: null, category: "flight-planning", platforms: ["iphone", "ipad", "android"], tier: "Free plan", best: "Private flying with free VFR and IFR plates in many countries" },
  { name: "Avare", url: "https://www.apps4av.com/", domain: null, category: "flight-planning", platforms: ["android"], tier: "Free plan", best: "FAA charts and approach plates offline on an Android device" },
  { name: "Aviator EFB", url: "https://www.aviatorassistant.com/products/efb", domain: "aviatorassistant.com", category: "flight-planning", platforms: ["iphone", "ipad", "android"], tier: "Free trial", price: "$10.83/mo, billed annually", best: "A full EFB with the ASA FAR/AIM included" },
  { name: "AvPlan EFB", url: "https://www.avplan-efb.com/us-subscriptions/", domain: null, category: "flight-planning", platforms: ["iphone", "ipad", "watch"], tier: "Free trial", price: "$59/yr", best: "Day VFR pilots who want a low yearly price" },
  { name: "Enroute Flight Navigation", url: "https://akaflieg-freiburg.github.io/enroute/", domain: null, category: "flight-planning", platforms: ["iphone", "ipad", "android", "mac"], tier: "Free", best: "A simple open source VFR moving map with free maps" },
  { name: "FlightDeck EFB", url: "https://www.flightdeckefb.com/", domain: "flightdeckefb.com", category: "flight-planning", platforms: ["iphone", "ipad", "watch"], tier: "Free plan", best: "Checklists, notepad and flight times on an electronic kneeboard" },
  { name: "FltPlan Go", url: "https://fltplan.com/", domain: "fltplan.com", category: "flight-planning", platforms: ["iphone", "ipad", "android"], tier: "Free", best: "Taking FltPlan.com routes and maps into the cockpit, offline" },
  { name: "FlyQ+ EFB", url: "https://www.seattleavionics.com/products/FlyQ_efb/", domain: "seattleavionics.com", category: "flight-planning", platforms: ["iphone", "ipad"], tier: "Free trial", price: "$99.99/yr", best: "GA pilots who want larger text and fewer taps" },
  { name: "ForeFlight", url: "https://foreflight.com/pricing/", domain: "foreflight.com", category: "flight-planning", platforms: ["iphone", "ipad", "watch"], tier: "Free trial", price: "$10.83/mo, billed annually", best: "Planning, charts, weather and filing in one EFB" },
  { name: "Garmin Pilot", url: "https://www.garmin.com/en-US/aviation/garminpilot/overview/", domain: "garmin.com", category: "flight-planning", platforms: ["iphone", "ipad", "android"], tier: "Free trial", price: "$109.99/yr", best: "Pilots flying behind a Garmin touchscreen panel" },
  { name: "iFlightPlanner", url: "https://www.iflightplanner.com/Features/", domain: "iflightplanner.com", category: "flight-planning", platforms: ["iphone", "ipad", "web"], tier: "Paid", price: "$49.99/yr", best: "Planning in a browser, then syncing the route to an iPad" },
  { name: "iFly EFB", url: "https://www.iflyefb.com/STORE/Product/new-ifly-efb-subscription", domain: "iflyefb.com", category: "flight-planning", platforms: ["iphone", "ipad", "android", "windows"], tier: "Paid", price: "$94.99/yr", best: "VFR charts and synthetic vision on Android or Windows tablets" },
  { name: "PilotPal", url: "https://apps.apple.com/us/app/pilotpal-flight-planner-efb/id1060952159", domain: null, category: "flight-planning", platforms: ["iphone", "ipad"], tier: "Free plan", price: "$2.99/mo", best: "Quick airport lookups, diagrams and FAA directory pages" },
  { name: "Pilots Atlas", url: "https://www.absolutezero.de/", domain: "absolutezero.de", category: "flight-planning", platforms: ["iphone", "ipad", "watch"], tier: "Free plan", price: "$44.99/yr for the world", best: "Offline world charts with free live ADS-B traffic" },
  { name: "SkyDemon", url: "https://www.skydemon.aero/Store", domain: "skydemon.aero", category: "flight-planning", platforms: ["iphone", "ipad", "android", "windows"], tier: "Free trial", price: "£118/yr", best: "VFR planning and navigation in Europe" },
  { name: "Stratus Insight", url: "https://stratusinsight.app/pricing/", domain: "stratusinsight.app", category: "flight-planning", platforms: ["iphone", "ipad", "watch"], tier: "Free trial", price: "$9.99/mo", best: "US flights with a vertical weather profile and ATC transcription" },
  { name: "US EFB Aviation Charts", url: "https://www.flygo-aviation.com/aviation-apps/navigation-apps/us-efb-aviation-charts/", domain: "flygo-aviation.com", category: "flight-planning", platforms: ["iphone", "ipad"], tier: "Free plan", price: "$1.99/mo", best: "FAA approach plates that show your position on them" },

  // Weather
  { name: "AeroWeather", url: "https://www.lakehorn.com/products/aviation/aeroweather-pro/", domain: null, category: "weather", platforms: ["iphone", "ipad", "android", "watch", "mac"], tier: "Free plan", price: "Pro $4.79", best: "METAR read aloud like an ATIS, and cached for offline use" },
  { name: "Avia Weather", url: "https://play.google.com/store/apps/details?id=com.mytowntonight.aviationweather", domain: null, category: "weather", platforms: ["android"], tier: "Free plan", best: "Color-coded METAR, TAF and NOTAM with a home screen widget" },
  { name: "Aviation Weather", url: "/", domain: null, category: "weather", platforms: ["iphone"], tier: "Free plan", price: "Pro $4.99 a month or $29.99 a year", best: "Weather at departure, destination and along the route between them" },
  { name: "Aviation Weather – METAR TAF", url: "https://apps.apple.com/us/app/aviation-weather-metar-taf/id1161404799", domain: "free-flight-aviation.com", category: "weather", platforms: ["iphone", "ipad"], tier: "Free plan", price: "PRO $5.99", best: "Watching one home airport free: METAR, TAF and NOTAM" },
  { name: "Aviation Weather Route Planner", url: "https://www.flygo-aviation.com/aviation-apps/weather-apps/aviation-weather-route-planner/", domain: "flygo-aviation.com", category: "weather", platforms: ["iphone", "ipad"], tier: "Free plan", price: "$9.99 once", best: "METAR, TAF and NOTAM for every airport along a route" },
  { name: "METAR Pilot", url: "https://metarpilot.com/", domain: "metarpilot.com", category: "weather", platforms: ["iphone", "ipad", "watch"], tier: "Free trial", price: "from $1.99/mo", best: "METAR and D-ATIS on an Apple Watch face" },
  { name: "Metar-Taf", url: "https://apps.apple.com/us/app/metar-taf/id1608949422", domain: "metar-taf.com", category: "weather", platforms: ["iphone", "ipad", "android"], tier: "Paid", price: "$5.99 once", best: "A picture of the METAR, with crosswind and weather trends" },
  { name: "MyRadar", url: "https://myradar.com/", domain: "myradar.com", category: "weather", platforms: ["iphone", "ipad", "android", "watch", "windows"], tier: "Free plan", best: "Animated radar and rain alerts before a local flight" },
  { name: "NOAA Aviation Live Sky Weather", url: "https://apps.apple.com/us/app/noaa-aviation-live-sky-weather/id1069784955", domain: null, category: "weather", platforms: ["iphone", "ipad", "android"], tier: "Free plan", price: "$1.49/mo", best: "Keeping the last METAR and TAF readable without a signal" },
  { name: "StationWeather", url: "https://stationweather.com/", domain: "stationweather.com", category: "weather", platforms: ["iphone", "ipad", "watch", "mac"], tier: "Free plan", price: "$8.99/yr", best: "Crews who want briefings built from their calendar roster" },
  { name: "Windy.com", url: "https://www.windy.com/", domain: "windy.com", category: "weather", platforms: ["iphone", "ipad", "android", "watch", "web"], tier: "Free plan", best: "Comparing forecast models for clouds, icing and turbulence on a map" },
  { name: "WX Aviation Weather", url: "https://wxaviationweather.com/", domain: "wxaviationweather.com", category: "weather", platforms: ["iphone", "ipad", "watch"], tier: "Free plan", price: "$2.99/mo", best: "Checking METAR, TAF and NOTAM against your own minimums" },

  // Logbook
  { name: "CrewLounge PILOTLOG", url: "https://pilotlog.crewlounge.aero/pricing/", domain: "crewlounge.aero", category: "logbook", platforms: ["iphone", "ipad", "android"], tier: "Free plan", price: "€39.99/yr", best: "Commercial crews who print official logbook formats" },
  { name: "dBrief", url: "https://www.dbrief.me/", domain: "dbrief.me", category: "logbook", platforms: ["iphone", "ipad"], tier: "Free", best: "Part 91 pilots who want to log a flight in seconds" },
  { name: "FlightLog", url: "https://flightlog.io/", domain: "flightlog.io", category: "logbook", platforms: ["iphone", "ipad", "android"], tier: "Free plan", price: "from €2.49/mo", best: "Logbook, roster import and flight time limits in one app" },
  { name: "FLYLOG", url: "https://www.flylog.io/pricing", domain: "flylog.io", category: "logbook", platforms: ["iphone", "ipad", "android", "mac", "windows", "web"], tier: "Free plan", price: "$3.99/mo, billed annually", best: "One logbook across Apple, Android and Windows devices" },
  { name: "Logbook Pro", url: "https://www.nc-software.com/", domain: "nc-software.com", category: "logbook", platforms: ["iphone", "ipad", "android", "web"], tier: "Paid", price: "Mobile $69.99/yr, desktop from $99.95 once", best: "Logging on your phone after landing, with detailed reports on desktop" },
  { name: "Logger", url: "https://www.getlogger.com/pricing", domain: "getlogger.com", category: "logbook", platforms: ["iphone", "ipad", "mac"], tier: "Free plan", price: "$3.33/mo, billed annually", best: "Apple users who want interactive statistics and iCloud sync" },
  { name: "LogTen", url: "https://logten.com/pricing/", domain: "logten.com", category: "logbook", platforms: ["iphone", "ipad", "watch", "mac"], tier: "Free plan", price: "$79.99/yr", best: "Airline careers: currency, duty and rest tracking, 100+ reports" },
  { name: "MyFlightbook", url: "https://myflightbook.com/logbook/mvc/pub", domain: "myflightbook.com", category: "logbook", platforms: ["iphone", "ipad", "android", "watch", "web"], tier: "Free", best: "A free logbook you can open in any browser" },
  { name: "Pilot Logbook – Flight Tracker", url: "https://www.flygo-aviation.com/aviation-apps/logbook-app/pilot-logbook-flight-tracker/", domain: "flygo-aviation.com", category: "logbook", platforms: ["iphone", "ipad", "mac"], tier: "Free trial", price: "$65.99 once", best: "Buying a logbook once, with automatic night time" },
  { name: "Swift Logbook", url: "https://swiftlogbook.com/", domain: "swiftlogbook.com", category: "logbook", platforms: ["iphone", "ipad"], tier: "Free plan", best: "Students and new pilots: free under 300 hours" },
  { name: "TopLog", url: "https://toplog.app/pricing", domain: "toplog.app", category: "logbook", platforms: ["iphone", "ipad", "web"], tier: "Free plan", price: "$49.99/yr", best: "Scanning a paper logbook into digital entries" },

  // E6B and calculators
  { name: "E6B Computer Online", url: "/tools/e6b-computer-online.html", domain: null, category: "e6b", platforms: ["web"], tier: "Free", best: "Wind, time, fuel and airspeed in a browser, nothing to install" },
  { name: "E6B+", url: "https://apps.apple.com/us/app/e6b-e6b-flight-calculator/id6742122583", domain: null, category: "e6b", platforms: ["iphone", "ipad"], tier: "Free", best: "Student pilots who want an E6B that works offline" },
  { name: "FlightReady E6B", url: "https://apps.apple.com/us/app/flightready-e6b/id999497481", domain: "flightready.net", category: "e6b", platforms: ["iphone", "ipad"], tier: "Free", best: "Learning the formula behind each E6B function" },
  { name: "FlyBy E6B", url: "https://www.skywritersoft.com/ios/flybye6b/", domain: null, category: "e6b", platforms: ["iphone", "ipad"], tier: "Paid", price: "$9.99 once", best: "An FMC-style layout with over 60 functions" },
  { name: "GoFly", url: "https://goflycalculator.app/", domain: "goflycalculator.app", category: "e6b", platforms: ["iphone", "ipad"], tier: "Free plan", best: "A free wind triangle, fuel and unit converter" },
  { name: "Sporty's E6B", url: "https://apps.apple.com/us/app/sportys-e6b-flight-computer/id371817955", domain: "sportys.com", category: "e6b", platforms: ["iphone", "ipad", "android", "watch", "mac"], tier: "Paid", price: "$9.99 once", best: "The handheld Sporty's E6B on iPhone, iPad, Android, Mac and Apple Watch" },

  // Training
  { name: "ARSim by PlaneEnglish", url: "https://planeenglishsim.com/", domain: null, category: "training", platforms: ["iphone", "ipad", "android", "web"], tier: "Free trial", price: "$8/mo, billed annually", best: "Practicing VFR and IFR radio calls with a simulated controller" },
  { name: "FlyCowboys", url: "https://www.flycowboys.io/", domain: "flycowboys.io", category: "training", platforms: ["iphone", "ipad"], tier: "Free trial", price: "$13.99/mo, billed annually", best: "FAA written test questions for private and instrument students" },
  { name: "Ground School by The Finer Points", url: "https://www.learnthefinerpoints.com/", domain: "learnthefinerpoints.com", category: "training", platforms: ["iphone", "ipad", "mac"], tier: "Free trial", price: "$299/yr", best: "Instructor-led lessons with a live question session every Friday" },
  { name: "IFR Trainer Flight Instruments", url: "https://www.flygo-aviation.com/aviation-apps/trainer-apps/ifr-trainer-flight-instruments/", domain: "flygo-aviation.com", category: "training", platforms: ["iphone", "ipad"], tier: "Free plan", price: "modules from $5.99", best: "Practicing VOR, ILS, HSI and holds for the instrument rating" },
  { name: "Prepware Online", url: "https://asa2fly.com/test-prep/pilot/prepware/", domain: "asa2fly.com", category: "training", platforms: ["web"], tier: "Paid", price: "$49.95", best: "ASA study software for FAA knowledge exams, in a browser" },
  { name: "Sporty's Pilot Training", url: "https://courses.sportys.com/training/portal/home/learn", domain: "sportys.com", category: "training", platforms: ["iphone", "ipad", "android", "web"], tier: "Paid", price: "$399/yr for all courses", best: "Video courses that carry on past the private certificate" },

  // Reference and tracking
  { name: "CloudAhoy", url: "https://www.cloudahoy.com/product.php", domain: "cloudahoy.com", category: "reference", platforms: ["iphone", "ipad", "web"], tier: "Free plan", price: "$65/yr", best: "Debriefing a flight on a chart, segment by segment" },
  { name: "FlightAware", url: "https://www.flightaware.com/", domain: "flightaware.com", category: "reference", platforms: ["iphone", "ipad", "android", "web"], tier: "Free plan", best: "Flight alerts, and past flights for filling in a logbook" },
  { name: "Flightradar24", url: "https://apps.apple.com/us/app/flightradar24-flight-tracker/id382233851", domain: "flightradar24.com", category: "reference", platforms: ["iphone", "ipad", "android"], tier: "Free plan", price: "$2.99/mo", best: "Live airline traffic, airport boards and playback of past flights" },
  { name: "Tailvision", url: "https://www.adsbexchange.com/maps/tailvision/", domain: "adsbexchange.com", category: "reference", platforms: ["iphone", "android"], tier: "Free", best: "Pointing your phone at an aircraft overhead to identify it" },
];

/** One page per split. `lock` names the filter the page has already made: "cat", "os" or "free". */
export const SPLITS = [
  {
    slug: "flight-planning", label: "Flight planning apps", lock: "cat", filter: (app) => app.category === "flight-planning",
    title: "Flight Planning Apps for Pilots: EFBs and Prices",
    h1: "Flight planning apps and EFBs for pilots",
    description: "Flight planning apps for pilots: ForeFlight, Garmin Pilot, SkyDemon, iFly EFB, Avare and more, with platforms, price and the pilot each one suits.",
    intro: "Start with where you fly and whether you need approach plates: FltPlan Go and Enroute cost nothing, and eight of these EFBs open with a free trial.",
    faq: [
      ["What is the best flight planning app for pilots?", "ForeFlight covers planning, charts, weather and filing in one app on iPhone and iPad. With a Garmin panel, look at Garmin Pilot first: its screens mirror Garmin's newest touchscreen avionics. For VFR in Europe, take SkyDemon."],
      ["Is there a free flight planning app?", "FltPlan Go is the free companion to FltPlan.com, with planning and filing on the website and maps in the app. Enroute is a free VFR moving map. Airmate is free for private flying, and Avare puts FAA charts on Android."],
      ["What tools do I need for cross-country flight planning?", "Charts and a route, winds at your altitude, time and fuel, weight and balance, and the weather at both ends and in between. An EFB does most of that in one app. In a browser you can use the <a href=\"/tools/winds-aloft.html\">winds aloft forecast</a>, the <a href=\"/tools/e6b-computer-online.html\">E6B</a> and the <a href=\"/tools/weight-and-balance.html\">weight and balance calculator</a>."],
    ],
  },
  {
    slug: "weather", label: "Weather apps", lock: "cat", filter: (app) => app.category === "weather",
    title: "Best Weather Apps for Pilots: Price and Platforms",
    h1: "Best weather apps for pilots",
    description: "Weather apps for pilots compared: METAR and TAF readers, route hazards, radar and NOTAM apps, with platforms, price and what each one is best for.",
    intro: "For a route check on iPhone we recommend Aviation Weather, which we make: METAR, TAF and hazards for both ends and the line between them. For iPad, Android or Apple Watch, filter the rest by device.",
    faq: [
      ["What is the best aviation weather app?", "Aviation Weather, if you fly with an iPhone and want the weather at departure, destination and along the route. On iPad and Apple Watch, take WX Aviation Weather, which checks airports against your own minimums. On Android, take Avia Weather for METAR and TAF. Eight iPhone apps are compared feature by feature in <a href=\"/blog/aviation-weather-center-app.html\">Aviation Weather Center app</a>."],
      ["Which app shows radar and thunderstorms for pilots?", "MyRadar animates radar around you and sends rain alerts. Windy.com maps radar, lightning and thunderstorm forecasts. Aviation Weather puts thunderstorm SIGMETs on your route free, with radar for the US. Radar in an app is already minutes old, so use it to stay well clear of storms, never to pick a gap between cells."],
      ["Can a weather app replace a preflight briefing?", "No. Aviation Weather is a reference tool, not an official briefing. Get an official briefing before you fly; the pilot in command decides whether to go."],
    ],
  },
  {
    slug: "logbook", label: "Logbook apps", lock: "cat", filter: (app) => app.category === "logbook",
    title: "Best Pilot Logbook Apps: Price and Platforms",
    h1: "Best pilot logbook apps",
    description: "Pilot logbook apps compared: LogTen, MyFlightbook, FLYLOG, Logbook Pro and more, with platforms, price and what each electronic logbook is best for.",
    intro: "Before you move your hours, check three things: how the old logbook gets in, which formats come out, and where the free plan stops.",
    faq: [
      ["What is the best free pilot logbook app?", "MyFlightbook is free on the web, iPhone, iPad and Android and tracks currency. dBrief is free on iPhone and iPad with no locked features. Free plans with a limit: LogTen for your first 50 hours, Swift Logbook under 300 hours, FLYLOG and Logger for your first 50 flights."],
      ["Can a digital logbook export for the FAA, EASA or Canada?", "FlightLog exports for seven authorities, including the FAA, EASA and Transport Canada. CrewLounge PILOTLOG prints 60 official logbook formats. Ask your authority, school or airline which format it accepts before you stop keeping paper."],
      ["Which electronic logbook imports airline schedules?", "LogTen Pro imports schedules from over 100 airlines, and FLYLOG reads more than 150 crew systems. FlightLog, Logger and TopLog Unlimited import rosters too."],
    ],
  },
  {
    slug: "e6b", label: "E6B apps", lock: "cat", filter: (app) => app.category === "e6b",
    title: "Best E6B Apps: Flight Computers and Calculators",
    h1: "Best E6B and flight computer apps",
    description: "E6B apps compared: flight computers and aviation calculators for iPhone, iPad, Android, Apple Watch and browsers, with price and what each is best for.",
    intro: "FlightReady E6B and E6B+ are free on iPhone and iPad. Sporty's E6B is the one to buy if you also want it on Android, a Mac or Apple Watch.",
    faq: [
      ["What is the best free E6B app?", "FlightReady E6B: it covers wind, fuel, airspeed, altitude and descent, and explains the formula behind each function. Without installing anything, the <a href=\"/tools/e6b-computer-online.html\">online E6B</a> does wind, time, fuel and true airspeed in a browser."],
      ["Which E6B app calculates density altitude?", "Sporty's E6B, FlightReady E6B and E6B+ all do. For one quick number, the <a href=\"/tools/density-altitude-calculator.html\">density altitude calculator</a> fills in the last METAR for your airport."],
      ["Can an E6B app work out fuel, time and true airspeed?", "Yes. Sporty's E6B has leg time, fuel required, endurance, and planned and actual true airspeed. FlightReady E6B adds the point of no return. Check the fuel flow you type against the POH of your own airplane."],
    ],
  },
  {
    slug: "training", label: "Training apps", lock: "cat", filter: (app) => app.category === "training",
    title: "Pilot Training Apps: Ground School and ATC Practice",
    h1: "Pilot training apps",
    description: "Pilot training apps compared: ground school, FAA written test prep, ATC radio practice and IFR trainers, with platforms, price and what each is best for.",
    intro: "Ground school, the written test, radio calls and instrument procedures are four different jobs, so pick the app for the one you are stuck on.",
    faq: [
      ["What is the best app for private pilot ground school?", "Ground School by The Finer Points puts private and instrument lessons under one subscription, taught by instructor Jason Miller. Sporty's sells video courses one by one or all together for a yearly fee. FlyCowboys and Prepware Online are for practicing written test questions."],
      ["Which app helps you practice ATC radio calls?", "ARSim by PlaneEnglish listens to your call, answers as a controller and shows where the call broke down. It covers VFR and IFR and runs on mobile and the web. FlyCowboys includes radio practice next to its test questions."],
      ["Do pilot training apps give the written test endorsement?", "Sporty's courses include an automatic written test endorsement, and The Finer Points gives one in its app. Your instructor still signs you off for solo flight and the checkride."],
    ],
  },
  {
    slug: "android", label: "Android apps", lock: "os", filter: (app) => app.platforms.includes("android"),
    title: "Best Android Apps for Pilots: Price and Use",
    h1: "Best Android apps for pilots",
    description: "Android apps for pilots compared: EFB, weather, logbook, E6B, training and flight tracking apps, with the price and best use of each one.",
    intro: "You can fill an Android tablet without paying: Avare or FltPlan Go for charts, Avia Weather for METAR and TAF, MyFlightbook for your hours.",
    faq: [
      ["What is the best EFB for Android?", "Garmin Pilot if you fly behind a Garmin panel, and SkyDemon for VFR in Europe. In the US, Avare has FAA charts and plates free, while iFly EFB and Aviator EFB are paid and add synthetic vision. For VFR with free maps of many countries, try Enroute."],
      ["Is there a free aviation weather app for Android?", "Avia Weather decodes METAR and TAF for more than 9,500 airports and works out the crosswind for each runway. NOAA Aviation Live Sky Weather is another free METAR and TAF reader."],
      ["Which pilot tools work in an Android browser?", "Ours do, with nothing to install: the <a href=\"/tools/crosswind-calculator.html\">crosswind calculator</a>, the <a href=\"/tools/winds-aloft.html\">winds aloft forecast</a> and the <a href=\"/tools/pireps.html\">PIREP map</a>."],
    ],
  },
  {
    slug: "apple-watch", label: "Apple Watch apps", lock: "os", filter: (app) => app.platforms.includes("watch"),
    title: "Best Apple Watch Apps for Pilots",
    h1: "Best Apple Watch apps for pilots",
    description: "Apple Watch apps for pilots: METAR on the watch face, EFB, logbook and E6B apps that run on the Watch, with the price and best use of each one.",
    intro: "Decide what you want on your wrist first: METAR Pilot for weather on the watch face, LogTen for logging a flight, Sporty's E6B for the math.",
    faq: [
      ["Which app shows a METAR on the Apple Watch face?", "METAR Pilot has more than ten complications, including the raw METAR and D-ATIS. AeroWeather Pro has a Watch app with a complication too. Background updates can lag when the watch is in Low Power Mode, so check the observation time before you use a number."],
      ["Can you log a flight from an Apple Watch?", "Yes, LogTen takes entries on the watch, iPhone and iPad. MyFlightbook also has an Apple Watch app and costs nothing."],
      ["Is there an E6B for Apple Watch?", "Yes, Sporty's E6B lists Apple Watch next to iPhone, iPad and Mac. It has 27 flight functions and 15 unit conversions."],
    ],
  },
  {
    slug: "free", label: "Free apps", lock: "free", filter: (app) => app.tier === "Free",
    title: "Best Free Apps for Pilots: Nothing to Buy",
    h1: "Best free apps for pilots",
    description: "Free apps for pilots with no subscription and nothing to buy: flight planning, logbook, E6B and aircraft tracking apps, with the devices each runs on.",
    intro: "No subscription, no trial and no paid tier in any of these. Apps with a free plan and a paid upgrade are in the <a href=\"/tools/pilot-apps.html\">full list</a>.",
    faq: [
      ["What is the best free app for pilots?", "For planning, FltPlan Go, which works with the free FltPlan.com filing site. For your hours, MyFlightbook. For the math, FlightReady E6B. Together they cover a flight from the plan to the logbook entry."],
      ["Is there a free weather app for pilots?", "Several weather apps are free to use and sell an upgrade, so they are not in this list. In Aviation Weather for iPhone, METAR, TAF, SIGMET, radar and runway wind are free. The <a href=\"/tools/pilot-apps/weather.html\">weather list</a> has the others."],
      ["Which free pilot apps work offline?", "FltPlan Go is made for offline use in flight, Enroute downloads its maps to the device, and E6B+ needs no connection. Download the charts and check their dates before you leave the ground."],
    ],
  },
];
