// Points and score ranges of the FAA Safety Team's Flight Risk Assessment Tool, and the hazards it gives no points. No page code here.
// Points and ranges: "FAAST FRAT For Windows" (GA FRAT6.xlsm, 23 June 2015), https://www.faasafety.gov/gslac/alc/libview_normal.aspx?id=103987
// The advice for each band follows https://www.faa.gov/general/flight-risk-assessment-tool-frat-faa-safety-team

/// `plan` limits a group to one kind of flight. `fix` is what takes the points off again; a row that lowers the score has none.
export const GROUPS = [
  { title: "Pilot", rows: [
    { id: "type50", label: "Less than 50 hours in this aircraft or avionics type", points: 5, fix: "Fly an aircraft and avionics you know" },
    { id: "recent", label: "Less than 15 hours in the last 90 days", points: 3, fix: "Get back to 15 hours in 90 days first" },
    { id: "work", label: "Flight will occur after work", points: 4, fix: "Fly on a day off" },
    { id: "sleep", label: "Less than 8 hours of sleep before the flight", points: 5, fix: "Sleep 8 hours first" },
    { id: "dual", label: "Dual instruction in the last 90 days", points: -1 },
    { id: "wings", label: "WINGS phase completed in the last 6 months", points: -3 },
    { id: "rated", label: "Instrument rating, current and proficient", points: -3 },
  ] },
  { title: "Flight conditions", rows: [
    { id: "night", label: "Twilight or night", points: 5, fix: "Leave in daylight" },
    { id: "wind", label: "Surface wind over 15 kt", points: 4, fix: "Wait for 15 kt of wind or less" },
    { id: "crosswind", label: "Crosswind over 7 kt", points: 4, fix: "Wait for 7 kt of crosswind or less, or use another runway" },
    { id: "mountains", label: "Mountainous terrain", points: 4, fix: "Route around the mountains" },
  ] },
  { title: "Airport", rows: [
    { id: "untowered", label: "Non-towered airport, or tower closed at departure or arrival", points: 5, fix: "Use airports with an open tower" },
    { id: "short", label: "Runway shorter than 3,000 ft", points: 3, fix: "Use a runway of 3,000 ft or more" },
    { id: "soft", label: "Wet or soft field runway", points: 3, fix: "Use a dry, hard runway" },
    { id: "obstacles", label: "Obstacles on approach or departure", points: 3, fix: "Use a runway with clear approach and departure paths" },
  ] },
  { title: "VFR flight", plan: "vfr", rows: [
    { id: "vceiling", label: "Ceiling under 3,000 ft AGL", points: 2, fix: "Wait for a ceiling of 3,000 ft or more" },
    { id: "vvisibility", label: "Visibility under 5 SM", points: 2, fix: "Wait for 5 SM or more" },
    { id: "vreport", label: "No weather reporting at the destination", points: 4, fix: "Go to a destination that reports its weather" },
    { id: "filed", label: "Flight plan filed and activated", points: -2, credit: "File and activate a VFR flight plan" },
    { id: "following", label: "ATC flight following used", points: -3, credit: "Use ATC flight following" },
  ] },
  { title: "IFR flight", plan: "ifr", rows: [
    { id: "iceiling", label: "Ceiling under 1,000 ft AGL", points: 2, fix: "Wait for a ceiling of 1,000 ft or more" },
    { id: "ivisibility", label: "Visibility under 3 SM", points: 2, fix: "Wait for 3 SM or more" },
    { id: "ireport", label: "No weather reporting at the destination", points: 4, fix: "Go to a destination that reports its weather" },
  ] },
];

/// IFR only: the best approach available, one of the four.
export const APPROACHES = [
  { id: "precision", label: "Precision approach", points: -2 },
  { id: "nonprecision", label: "Non-precision approach", points: 3 },
  { id: "none", label: "No instrument approach", points: 4 },
  { id: "circling", label: "Circling approach", points: 7 },
];
export const APPROACH_FIX = "Pick a destination with a precision approach";

/// Moderate runs from the first number to the second, both included. Below it is low, above it is high.
/// `low` is where the FAA's own table starts the low range.
export const RANGES = {
  vfr: { under: { low: 5, moderate: [15, 20] }, over: { low: 15, moderate: [20, 25] } },
  ifr: { under: { low: 20, moderate: [25, 30] }, over: { low: 25, moderate: [30, 35] } },
};

export const BANDS = {
  low: { name: "Low risk", advice: "Bring down the biggest items anyway. A low score does not make the go or no-go decision for you." },
  moderate: { name: "Moderate risk", advice: "Bring down the items with the most points. If it stays moderate, talk the flight through with an instructor or a FAASTeam Representative." },
  high: { name: "High risk", advice: "Cancel unless you can safely bring these risks down. Having to be somewhere is not a reason to go." },
};
export const EDGE_ADVICE = "This is the top of the low range, so check the flight again. Bring down the biggest items before you decide.";

/// Hazards without FAA points. `fix` is what settles each one.
export const HAZARDS = [
  { id: "imc", plan: "vfr", label: "VFR with a ceiling under 1,000 ft or visibility under 3 SM", fix: "Wait for better weather" },
  { id: "storms", label: "Thunderstorms near the route", fix: "Wait, or plan a route well clear of them" },
  { id: "ice", label: "Icing forecast, no approved ice protection", fix: "Change the route, the altitude or the day" },
  { id: "fuel", label: "Fuel and reserve not worked out", fix: "Work out the fuel for this route and wind" },
  { id: "balance", label: "Weight and balance or runway performance not checked", fix: "Work out both for today's load and weather" },
  { id: "maintenance", label: "Open maintenance item", fix: "Have it settled before you fly" },
  { id: "unfit", label: "Illness, medication or alcohol", fix: "Do not fly until you are fit to" },
  { id: "pressure", label: "Someone is waiting, or you must be back today", fix: "Tell them now that you may not come, and plan another way" },
];
