/** Physical constants, dB helpers, direction conversions, seeded RNG. */

export const C0 = 299_792_458; // m/s
export const KB = 1.380649e-23; // J/K
export const T0 = 290; // K, IEEE reference temperature
export const DEG = Math.PI / 180;

export const db10 = (x: number) => 10 * Math.log10(x);
export const db20 = (x: number) => 20 * Math.log10(x);
export const lin10 = (db: number) => 10 ** (db / 10);
export const lin20 = (db: number) => 10 ** (db / 20);
export const wavelength = (fHz: number) => C0 / fHz;
export const wavenumber = (fHz: number) => (2 * Math.PI * fHz) / C0;

/** Direction cosines (u, v) for a direction given in degrees. */
export function dirToUV(thetaDeg: number, phiDeg: number) {
  const s = Math.sin(thetaDeg * DEG);
  return { u: s * Math.cos(phiDeg * DEG), v: s * Math.sin(phiDeg * DEG) };
}

/** Direction (degrees) from direction cosines. r > 1 is clamped to the horizon. */
export function uvToDir(u: number, v: number) {
  const s = Math.min(1, Math.hypot(u, v));
  return { theta: Math.asin(s) / DEG, phi: Math.atan2(v, u) / DEG };
}

/** Small, fast, seedable PRNG returning uniform numbers in [0, 1). */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal sample (Box-Muller). */
export function gaussian(rng: () => number) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Wrap an angle in radians to (-π, π]. */
export function wrapPi(x: number) {
  const t = 2 * Math.PI;
  x = x % t;
  if (x <= -Math.PI) x += t;
  else if (x > Math.PI) x -= t;
  return x;
}
