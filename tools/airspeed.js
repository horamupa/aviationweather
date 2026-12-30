// True and calibrated airspeed: the app's PilotCore CruiseSpeed, subsonic compressible flow. No page code here.

import { altimeterHPa, densityAltitudeFt, isaDeviationC, nearest10, pressureAltitudeFt, pressureRatio, SEA_LEVEL_K, upTo10 } from "./atmosphere.js";

/// Speed of sound at the ISA sea level, kt.
export const SEA_LEVEL_SOUND_KT = 661.4786;

/// Pressure altitude, the local speed of sound and what is shown about the air.
function air({ altitude, altimeter, temperature }) {
  const pa = pressureAltitudeFt(altitude, altimeterHPa(altimeter));
  return {
    pa,
    soundKt: SEA_LEVEL_SOUND_KT * Math.sqrt((temperature + 273.15) / SEA_LEVEL_K),
    shown: {
      densityAltitude: upTo10(densityAltitudeFt(pa, temperature)),
      pressureAltitude: nearest10(pa),
      isaDeviation: Math.round(isaDeviationC(temperature, pa)) + 0,
    },
  };
}

/// Impact pressure over the static pressure for a Mach number.
const impactRatio = mach => (1 + 0.2 * mach ** 2) ** 3.5 - 1;
/// The Mach number of an impact pressure over the static pressure.
const machOf = impact => Math.sqrt(5 * ((impact + 1) ** (2 / 7) - 1));

/// TAS from calibrated airspeed, with the density and pressure altitude of the same air. Above Mach 1 the formula no longer holds: check `mach`.
export function trueAirspeed({ altitude, altimeter, temperature, cas }) {
  const { pa, soundKt, shown } = air({ altitude, altimeter, temperature });
  const mach = machOf(impactRatio(cas / SEA_LEVEL_SOUND_KT) / pressureRatio(pa));
  return { tas: Math.round(mach * soundKt), mach, ...shown };
}

/// The calibrated airspeed that gives a TAS in this air: `trueAirspeed` run backwards.
export function calibratedAirspeed({ altitude, altimeter, temperature, tas }) {
  const { pa, soundKt, shown } = air({ altitude, altimeter, temperature });
  const mach = tas / soundKt;
  return { cas: Math.round(machOf(impactRatio(mach) * pressureRatio(pa)) * SEA_LEVEL_SOUND_KT), mach, ...shown };
}
