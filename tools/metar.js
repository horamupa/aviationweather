// The last METAR of an airport for the calculators, from tools/site-api of the app's repository. No page code here.

/// Altimeter of a METAR as the pilot hears it: "30.01" from A3001, "1003" from Q1003.
export function metarAltimeter(raw, hPa) {
  const [, inHg] = raw.match(/ A(\d{4})(?= |$)/) ?? [];
  if (inHg) return (inHg / 100).toFixed(2);
  const [, q] = raw.match(/ Q(\d{4})(?= |$)/) ?? [];
  return q ? String(Number(q)) : hPa ? String(Math.round(hPa)) : "";
}

/// The newest METAR of a station with a temperature and an altimeter, from tools/site-api of the app's repository; `undefined` without one.
export async function lastMETAR(station) {
  const response = await fetch(`https://api.aviationweather.pro/metar/${station}`);
  if (!response.ok) return undefined;
  return (await response.json()).find(({ temp, altim }) => Number.isFinite(temp) && Number.isFinite(altim));
}
