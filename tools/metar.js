// The last METAR of an airport for the calculators, from tools/site-api of the app's repository. No page code here.

/// Altimeter of a METAR as the pilot hears it: "30.01" from A3001, "1003" from Q1003.
export function metarAltimeter(raw, hPa) {
  const [, inHg] = raw.match(/ A(\d{4})(?= |$)/) ?? [];
  if (inHg) return (inHg / 100).toFixed(2);
  const [, q] = raw.match(/ Q(\d{4})(?= |$)/) ?? [];
  return q ? String(Number(q)) : hPa ? String(Math.round(hPa)) : "";
}

/// The METARs of a station in the last three hours, newest first, from tools/site-api of the app's repository; `undefined` when the service refuses.
/// The service can answer with older reports as the newest, so their age is checked here.
export async function recentMETARs(station) {
  const response = await fetch(`https://api.aviationweather.pro/metar/${station}`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) return undefined;
  const oldest = Date.now() - 3 * 3600000;
  return (await response.json()).filter(({ obsTime }) => obsTime * 1000 >= oldest);
}

/// The newest METAR of a station with a temperature and an altimeter; `undefined` without one.
export async function lastMETAR(station) {
  return (await recentMETARs(station))?.find(({ temp, altim }) => Number.isFinite(temp) && Number.isFinite(altim));
}
