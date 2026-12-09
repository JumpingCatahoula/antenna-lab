import type { Geometry } from './geometry';
import type { ArrayConfig, Complex, SteerMode } from './types';
import { C0, DEG, dirToUV, gaussian, mulberry32 } from './units';

/** Fixed, seeded per-element manufacturing errors (independent of steering). */
export interface ElementErrors {
  amp: Float64Array; // linear amplitude factor
  phase: Float64Array; // radians
  failed: Uint8Array;
}

export function makeErrors(g: Geometry, cfg: Pick<ArrayConfig, 'ampErrDb' | 'phaseErrDeg' | 'failPct' | 'seed'>): ElementErrors {
  const rng = mulberry32(cfg.seed * 7919 + 13);
  const amp = new Float64Array(g.n);
  const phase = new Float64Array(g.n);
  const failed = new Uint8Array(g.n);
  for (let i = 0; i < g.n; i++) {
    amp[i] = 10 ** ((cfg.ampErrDb * gaussian(rng)) / 20);
    phase[i] = cfg.phaseErrDeg * DEG * gaussian(rng);
  }
  // Fail an exact count of elements, chosen by a seeded shuffle.
  const nFail = Math.round((Math.max(0, Math.min(100, cfg.failPct)) / 100) * g.n);
  if (nFail > 0) {
    const idx = Array.from({ length: g.n }, (_, i) => i);
    for (let i = g.n - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    for (let k = 0; k < nFail; k++) failed[idx[k]] = 1;
  }
  return { amp, phase, failed };
}

export const noErrors = (n: number): ElementErrors => ({
  amp: new Float64Array(n).fill(1),
  phase: new Float64Array(n),
  failed: new Uint8Array(n),
});

export function quantizePhase(ph: number, bits: number) {
  if (!bits || bits <= 0) return ph;
  const lsb = (2 * Math.PI) / 2 ** Math.round(bits);
  const t = 2 * Math.PI;
  const wrapped = ((ph % t) + t) % t;
  return Math.round(wrapped / lsb) * lsb;
}

export function quantizeAmp(a: number, lsbDb: number) {
  if (!lsbDb || lsbDb <= 0 || a <= 0) return a;
  const att = Math.min(63, -20 * Math.log10(a));
  return 10 ** (-(Math.round(att / lsbDb) * lsbDb) / 20);
}

/**
 * Phase (rad) produced by a steering control for a path difference `path` (m)
 * needed to point at the beam direction:
 *  - phase shifter: set at the design frequency, constant over frequency (→ squint)
 *  - true time delay: delay τ = −path/c, phase −2πfτ scales with frequency (no squint)
 */
function steerPhase(mode: SteerMode, path: number, f0: number, f: number, psBits: number, ttdLsbS: number) {
  if (mode === 'phase') return quantizePhase((-2 * Math.PI * f0 * path) / C0, psBits);
  let tau = -path / C0;
  if (ttdLsbS > 0) tau = Math.round(tau / ttdLsbS) * ttdLsbS;
  return 2 * Math.PI * f * tau;
}

export interface SteerOptions {
  fHz: number;
  f0Hz: number;
  theta0: number;
  phi0: number;
  taper: Float64Array;
  errors: ElementErrors;
  /** Override the architecture (used for wideband comparisons). */
  architecture?: ArrayConfig['architecture'];
  elemSteer?: SteerMode;
  /** Only excite one subarray (for the subarray envelope pattern). */
  onlySub?: number;
}

export interface Excitation extends Complex {
  amp: Float64Array;
  phase: Float64Array; // commanded phase incl. errors, rad
  /** Port drive (incident waves) when it differs from re/im, e.g. with mutual coupling. */
  drive?: Complex;
}

/** Complex excitation of every element for one beam at one frequency. */
export function excitation(g: Geometry, cfg: ArrayConfig, o: SteerOptions): Excitation {
  const arch = o.architecture ?? cfg.architecture;
  const elemSteer = o.elemSteer ?? cfg.elemSteer;
  const { u: u0, v: v0 } = dirToUV(o.theta0, o.phi0);
  const re = new Float64Array(g.n);
  const im = new Float64Array(g.n);
  const amp = new Float64Array(g.n);
  const phase = new Float64Array(g.n);
  const ttdLsb = cfg.ttdLsbPs * 1e-12;
  for (let i = 0; i < g.n; i++) {
    if (o.errors.failed[i] || (o.onlySub !== undefined && g.sub[i] !== o.onlySub)) continue;
    const x = g.x[i];
    const y = g.y[i];
    let ph: number;
    let a = o.taper[i];
    if (arch === 'digital') {
      ph = steerPhase(cfg.digSteer, x * u0 + y * v0, o.f0Hz, o.fHz, 0, 0);
    } else if (arch === 'subarray') {
      const s = g.sub[i];
      const xs = g.subX[s];
      const ys = g.subY[s];
      ph =
        steerPhase(elemSteer, (x - xs) * u0 + (y - ys) * v0, o.f0Hz, o.fHz, cfg.psBits, ttdLsb) +
        steerPhase(cfg.subSteer, xs * u0 + ys * v0, o.f0Hz, o.fHz, 0, 0);
      a = quantizeAmp(a, cfg.attLsbDb);
    } else {
      ph = steerPhase(elemSteer, x * u0 + y * v0, o.f0Hz, o.fHz, cfg.psBits, ttdLsb);
      a = quantizeAmp(a, cfg.attLsbDb);
    }
    a *= o.errors.amp[i];
    ph += o.errors.phase[i];
    amp[i] = a;
    phase[i] = ph;
    re[i] = a * Math.cos(ph);
    im[i] = a * Math.sin(ph);
  }
  return { re, im, amp, phase };
}

/** Which subarray contains the element nearest the array centre. */
export function centralSubarray(g: Geometry) {
  let best = 0;
  let bd = Infinity;
  for (let s = 0; s < g.nSub; s++) {
    const d = Math.hypot(g.subX[s], g.subY[s]);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}
