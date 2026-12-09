/**
 * Mutual coupling — first-order scattering-matrix model.
 *
 * S_mn (m ≠ n) is a parametric function of the separation r = r_n − r_m:
 *   |S| = κ(α) · (r₀ / r)^{p(α)},   arg S = −k (r − r₀) + φ_c,   r₀ = λ/2
 * where α = (r̂ · ê)² is 1 for a separation along the port's E-field (E-plane) and 0
 * across it (H-plane); κ and p interpolate between the E- and H-plane values in dB/exponent.
 * S_mm = isolated element match. Coupling is truncated beyond a radius (in λ).
 *
 * With port excitation a (incident waves):
 *   reflected waves       b = S a,          active reflection Γ_m = b_m / a_m
 *   radiating currents    w_eff = C a,      C = I + S_offdiag  (Steyskal & Herd, first order)
 *   mismatch efficiency   η = 1 − Σ|b|² / Σ|a|²
 * The active (embedded) pattern of element m is the array pattern of column m of C.
 * Digital pre-compensation drives a ≈ C⁻¹ w (Neumann series) so that C a ≈ w.
 */
import { activePort } from './element';
import type { Geometry } from './geometry';
import { latticeGrid } from './pattern';
import type { ArrayConfig, Complex } from './types';
import { C0, DEG } from './units';

export interface CouplingModel {
  n: number;
  nOff: number;
  dx: Float64Array; // offset vectors (m)
  dy: Float64Array;
  nb: Int32Array; // neighbour index per (element, offset), −1 if none
  cfg: Pick<ArrayConfig, 'couplingEdB' | 'couplingHdB' | 'decayE' | 'decayH' | 'couplingPhaseDeg' | 'selfMatchDb' | 'polarization' | 'port'>;
  cache: Map<number, { re: Float64Array; im: Float64Array }>;
}

export function buildCoupling(g: Geometry, cfg: ArrayConfig): CouplingModel | null {
  if (!cfg.couplingOn || g.n < 1) return null;
  const lg = latticeGrid(g);
  const lam0 = C0 / (cfg.f0GHz * 1e9);
  let R = Math.max(0.3, cfg.couplingRadiusLam) * lam0;
  // keep the neighbour table bounded
  const cells = (rr: number) => (2 * Math.floor(rr / lg.sx) + 1) * (2 * Math.floor(rr / lg.sy) + 1);
  while (cells(R) > 900) R *= 0.9;
  const offs: [number, number, number, number][] = [];
  const mh = Math.floor(R / lg.sx);
  const mr = Math.floor(R / lg.sy);
  for (let dr = -mr; dr <= mr; dr++) {
    for (let dh = -mh; dh <= mh; dh++) {
      if (!dh && !dr) continue;
      const x = dh * lg.sx;
      const y = dr * lg.sy;
      if (Math.hypot(x, y) <= R + 1e-12) offs.push([dh, dr, x, y]);
    }
  }
  const idx = new Int32Array(lg.W * lg.H).fill(-1);
  for (let i = 0; i < g.n; i++) idx[lg.r[i] * lg.W + lg.h[i]] = i;
  const nOff = offs.length;
  const nb = new Int32Array(g.n * nOff).fill(-1);
  let used = 0;
  const keep = new Uint8Array(nOff);
  for (let i = 0; i < g.n; i++) {
    for (let o = 0; o < nOff; o++) {
      const h = lg.h[i] + offs[o][0];
      const r = lg.r[i] + offs[o][1];
      if (h < 0 || r < 0 || h >= lg.W || r >= lg.H) continue;
      const j = idx[r * lg.W + h];
      if (j >= 0) {
        nb[i * nOff + o] = j;
        if (!keep[o]) {
          keep[o] = 1;
          used++;
        }
      }
    }
  }
  // drop offsets that never land on an element (e.g. half-pitch holes of a triangular grid)
  const map: number[] = [];
  for (let o = 0; o < nOff; o++) if (keep[o]) map.push(o);
  const nb2 = new Int32Array(g.n * used);
  for (let i = 0; i < g.n; i++) for (let q = 0; q < used; q++) nb2[i * used + q] = nb[i * nOff + map[q]];
  return {
    n: g.n,
    nOff: used,
    dx: Float64Array.from(map, (o) => offs[o][2]),
    dy: Float64Array.from(map, (o) => offs[o][3]),
    nb: nb2,
    cfg,
    cache: new Map(),
  };
}

/** Coupling coefficient for one separation and one linear port orientation. */
function sLinear(cm: CouplingModel, x: number, y: number, fHz: number, vertical: boolean) {
  const lam = C0 / fHz;
  const r0 = lam / 2;
  const r = Math.hypot(x, y);
  const along = vertical ? y : x;
  const a = (along * along) / (r * r);
  const c = cm.cfg;
  const db = a * c.couplingEdB + (1 - a) * c.couplingHdB;
  const p = a * c.decayE + (1 - a) * c.decayH;
  const mag = 10 ** (db / 20) * (r0 / r) ** p;
  const ph = (-2 * Math.PI * (r - r0)) / lam + c.couplingPhaseDeg * DEG;
  return [mag * Math.cos(ph), mag * Math.sin(ph)];
}

/** Off-diagonal coupling values per offset at frequency f (cached). */
export function couplingValues(cm: CouplingModel, fHz: number) {
  const hit = cm.cache.get(fHz);
  if (hit) return hit;
  const port = activePort(cm.cfg);
  const re = new Float64Array(cm.nOff);
  const im = new Float64Array(cm.nOff);
  for (let o = 0; o < cm.nOff; o++) {
    if (port === 'V' || port === 'H') {
      [re[o], im[o]] = sLinear(cm, cm.dx[o], cm.dy[o], fHz, port === 'V');
    } else {
      // circular port: equal-weight combination of the V and H feeds
      const v = sLinear(cm, cm.dx[o], cm.dy[o], fHz, true);
      const h = sLinear(cm, cm.dx[o], cm.dy[o], fHz, false);
      re[o] = (v[0] + h[0]) / 2;
      im[o] = (v[1] + h[1]) / 2;
    }
  }
  if (cm.cache.size > 64) cm.cache.clear();
  const out = { re, im };
  cm.cache.set(fHz, out);
  return out;
}

/** Isolated element reflection S_mm (real, phase 0). */
export const selfMatch = (cm: CouplingModel) => 10 ** (cm.cfg.selfMatchDb / 20);

/** y = S_offdiag · x */
export function mulOffdiag(cm: CouplingModel, x: Complex, fHz: number): Complex {
  const { re: sr, im: si } = couplingValues(cm, fHz);
  const n = cm.n;
  const K = cm.nOff;
  const yr = new Float64Array(n);
  const yi = new Float64Array(n);
  for (let m = 0; m < n; m++) {
    let ar = 0;
    let ai = 0;
    const base = m * K;
    for (let o = 0; o < K; o++) {
      const j = cm.nb[base + o];
      if (j < 0) continue;
      const xr = x.re[j];
      const xi = x.im[j];
      if (xr === 0 && xi === 0) continue;
      ar += sr[o] * xr - si[o] * xi;
      ai += sr[o] * xi + si[o] * xr;
    }
    yr[m] = ar;
    yi[m] = ai;
  }
  return { re: yr, im: yi };
}

/** Radiating weights C·a = a + S_offdiag·a. */
export function applyCoupling(cm: CouplingModel, a: Complex, fHz: number): Complex {
  const s = mulOffdiag(cm, a, fHz);
  for (let i = 0; i < cm.n; i++) {
    s.re[i] += a.re[i];
    s.im[i] += a.im[i];
  }
  return s;
}

/** Drive a ≈ C⁻¹ w = (I − S + S² − S³) w so that the radiating weights match w. */
export function precompensate(cm: CouplingModel, w: Complex, fHz: number, order = 3): Complex {
  const out = { re: Float64Array.from(w.re), im: Float64Array.from(w.im) };
  let term: Complex = w;
  for (let k = 1; k <= order; k++) {
    term = mulOffdiag(cm, term, fHz);
    const sg = k % 2 ? -1 : 1;
    for (let i = 0; i < cm.n; i++) {
      out.re[i] += sg * term.re[i];
      out.im[i] += sg * term.im[i];
    }
  }
  return out;
}

export interface ActiveMatch {
  gammaRe: Float64Array; // active reflection per element (NaN for undriven elements)
  gammaIm: Float64Array;
  gammaDb: Float64Array;
  eta: number; // mismatch efficiency
  maxVswr: number;
  meanGammaDb: number;
}

/** Active reflection coefficients and mismatch efficiency for port drive a. */
export function activeMatch(cm: CouplingModel, a: Complex, fHz: number): ActiveMatch {
  const b = mulOffdiag(cm, a, fHz);
  const s0 = selfMatch(cm);
  const n = cm.n;
  const gr = new Float64Array(n);
  const gi = new Float64Array(n);
  const gdb = new Float64Array(n);
  let pin = 0;
  let pref = 0;
  let maxG = 0;
  let sumG2 = 0;
  let cnt = 0;
  for (let m = 0; m < n; m++) {
    const ar = a.re[m];
    const ai = a.im[m];
    const p = ar * ar + ai * ai;
    const br = b.re[m] + s0 * ar;
    const bi = b.im[m] + s0 * ai;
    pin += p;
    pref += br * br + bi * bi;
    if (p === 0) {
      gr[m] = gi[m] = gdb[m] = NaN;
      continue;
    }
    gr[m] = (br * ar + bi * ai) / p;
    gi[m] = (bi * ar - br * ai) / p;
    const g = Math.hypot(gr[m], gi[m]);
    gdb[m] = 20 * Math.log10(Math.max(g, 1e-6));
    maxG = Math.max(maxG, g);
    sumG2 += g * g;
    cnt++;
  }
  const gm = Math.min(maxG, 0.999);
  return {
    gammaRe: gr,
    gammaIm: gi,
    gammaDb: gdb,
    eta: pin > 0 ? Math.max(1e-6, 1 - pref / pin) : 1,
    maxVswr: (1 + gm) / (1 - gm),
    meanGammaDb: cnt ? 10 * Math.log10(Math.max(sumG2 / cnt, 1e-12)) : -Infinity,
  };
}

/** Coupling magnitude (dB) to the nearest neighbour along x and along y at frequency f. */
export function neighbourCouplingDb(cfg: ArrayConfig, fHz: number) {
  const fake = { cfg, nOff: 0 } as unknown as CouplingModel;
  const port = activePort(cfg);
  const one = (x: number, y: number) => {
    const v = sLinear(fake, x, y, fHz, true);
    const h = sLinear(fake, x, y, fHz, false);
    const s = port === 'V' ? v : port === 'H' ? h : [(v[0] + h[0]) / 2, (v[1] + h[1]) / 2];
    return 20 * Math.log10(Math.hypot(s[0], s[1]));
  };
  return { xDb: one(cfg.dxMm / 1000, 0), yDb: one(0, cfg.dyMm / 1000) };
}
