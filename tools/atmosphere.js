// The standard atmosphere for the calculators: the same math as the app's PilotCore (ISA, Pressure). No page code here.

const STANDARD_HPA = 1013.25;
const HPA_PER_INHG = 33.8639;
export const SEA_LEVEL_K = 288.15;
/// K per ft.
const LAPSE_RATE = -0.0019812;
const PRESSURE_EXPONENT = 5.25588;
/// 288.15 / 0.0065 m in ft: the altitude of zero pressure in ISA.
const ISA_BASE_FT = 288.15 / 0.0065 / 0.3048;
const PA_EXPONENT = 0.190263;

export const QNH_HPA = [850, 1100];
export const TEMPERATURE_C = [-100, 60];

/// 25 to 35 is read as inHg, anything else as hPa.
export const altimeterHPa = value => value >= 25 && value <= 35 ? value * HPA_PER_INHG : value;

/// PA = elevation + H0 · (1 − (QNH / 1013.25)^0.190263): exactly the elevation at 1013.25 hPa.
export const pressureAltitudeFt = (elevationFt, qnhHPa) => ISA_BASE_FT * (1 - (qnhHPa / STANDARD_HPA) ** PA_EXPONENT) + elevationFt;

export const isaTemperatureC = altitudeFt => 15 + LAPSE_RATE * altitudeFt;

export const isaDeviationC = (temperatureC, altitudeFt) => temperatureC - isaTemperatureC(altitudeFt);

/// Standard pressure at a pressure altitude over the one at sea level. Troposphere only.
export const pressureRatio = pressureAltitude => (1 + LAPSE_RATE * pressureAltitude / SEA_LEVEL_K) ** PRESSURE_EXPONENT;

/// The ISA altitude of the same air density. Moist air with a dew point (NWS virtual temperature), dry air without one.
export function densityAltitudeFt(pressureAltitude, temperatureC, dewPointC = null) {
  const pressure = STANDARD_HPA * pressureRatio(pressureAltitude);
  const vapour = dewPointC === null ? 0 : 6.11 * 10 ** (7.5 * dewPointC / (237.3 + dewPointC));
  const virtualK = (temperatureC + 273.15) / (1 - 0.378 * vapour / pressure);
  const densityRatio = pressure / STANDARD_HPA / (virtualK / SEA_LEVEL_K);
  return SEA_LEVEL_K / -LAPSE_RATE * (1 - densityRatio ** (1 / (PRESSURE_EXPONENT - 1)));
}

/// As both are shown: pressure altitude to the nearest 10 ft, density altitude up to the next 10 ft.
export const nearest10 = feet => Math.round(feet / 10) * 10 + 0;
export const upTo10 = feet => Math.ceil(feet / 10) * 10 + 0;

/// "7,810", "−1,230": the same text on the server and in every browser.
export function thousands(value) {
  const digits = String(Math.abs(value)).replace(/\B(?=(\d{3})+$)/g, ",");
  return value < 0 ? `−${digits}` : digits;
}
