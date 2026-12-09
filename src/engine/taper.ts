import type { Geometry } from './geometry';
import type { ArrayConfig, TaperType } from './types';

/**
 * Taylor n̄ line-source distribution sampled at normalised position p ∈ [-1, 1].
 * g(p) = 1 + 2 Σ_{m=1}^{n̄-1} F_m cos(m π p)
 */
export function taylorCoefficients(sllDb: number, nbar: number): number[] {
  const nb = Math.max(2, Math.round(nbar));
  const R = 10 ** (Math.abs(sllDb) / 20);
  const A = Math.acosh(R) / Math.PI;
  const sigma2 = nb ** 2 / (A ** 2 + (nb - 0.5) ** 2);
  const F: number[] = [];
  for (let m = 1; m < nb; m++) {
    let num = 1;
    for (let n = 1; n < nb; n++) num *= 1 - m ** 2 / (sigma2 * (A ** 2 + (n - 0.5) ** 2));
    let den = 1;
    for (let n = 1; n < nb; n++) if (n !== m) den *= 1 - m ** 2 / n ** 2;
    F.push(((-1) ** (m + 1) * num) / (2 * den));
  }
  return F;
}

export function taylorLine(p: number, F: number[]) {
  let g = 1;
  for (let m = 1; m <= F.length; m++) g += 2 * F[m - 1] * Math.cos(m * Math.PI * p);
  return g;
}

/** Chebyshev polynomial T_n(x) for any real x. */
function chebT(n: number, x: number) {
  if (Math.abs(x) <= 1) return Math.cos(n * Math.acos(x));
  if (x > 1) return Math.cosh(n * Math.acosh(x));
  return (n % 2 ? -1 : 1) * Math.cosh(n * Math.acosh(-x));
}

/** Dolph-Chebyshev weights for N elements with sidelobes sllDb below the peak. */
export function chebyshevWeights(N: number, sllDb: number): number[] {
  if (N <= 1) return [1];
  const order = N - 1;
  const beta = Math.cosh(Math.acosh(10 ** (Math.abs(sllDb) / 20)) / order);
  // p[k] = T_order(beta cos(pi k / N)), then a real DFT (see scipy.signal.windows.chebwin).
  const pr = new Float64Array(N);
  const pi = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const val = chebT(order, beta * Math.cos((Math.PI * k) / N));
    if (N % 2) {
      pr[k] = val;
    } else {
      pr[k] = val * Math.cos((Math.PI * k) / N);
      pi[k] = val * Math.sin((Math.PI * k) / N);
    }
  }
  const dftRe = (m: number) => {
    let s = 0;
    for (let k = 0; k < N; k++) {
      const a = (-2 * Math.PI * m * k) / N;
      s += pr[k] * Math.cos(a) - pi[k] * Math.sin(a);
    }
    return s;
  };
  const w: number[] = [];
  if (N % 2) {
    const n = (N + 1) / 2;
    const half = Array.from({ length: n }, (_, m) => dftRe(m));
    for (let m = n - 1; m >= 1; m--) w.push(half[m]);
    w.push(...half);
  } else {
    const n = N / 2 + 1;
    const half = Array.from({ length: n }, (_, m) => dftRe(m));
    for (let m = n - 1; m >= 1; m--) w.push(half[m]);
    for (let m = 1; m < n; m++) w.push(half[m]);
  }
  const mx = Math.max(...w.map(Math.abs));
  return w.map((v) => v / mx);
}

export interface TaperParams {
  sllDb: number;
  nbar: number;
  cosN: number;
  pedestalDb: number;
}

/** Continuous taper value at normalised position p ∈ [-1, 1]. Chebyshev handled by caller. */
export function continuousTaper(type: TaperType, p: number, prm: TaperParams, F?: number[]) {
  const a = Math.min(1, Math.abs(p));
  switch (type) {
    case 'uniform':
      return 1;
    case 'taylor':
      return taylorLine(a, F ?? taylorCoefficients(prm.sllDb, prm.nbar));
    case 'cosine': {
      const ped = 10 ** (-Math.abs(prm.pedestalDb) / 20);
      return ped + (1 - ped) * Math.cos((Math.PI * a) / 2) ** prm.cosN;
    }
    case 'hamming':
      return 0.54 + 0.46 * Math.cos(Math.PI * a);
    case 'chebyshev':
      return 1;
  }
}

function interp(arr: number[], t: number) {
  // t in [0, 1] across the array
  const x = t * (arr.length - 1);
  const i = Math.min(arr.length - 2, Math.max(0, Math.floor(x)));
  const f = x - i;
  return arr.length === 1 ? arr[0] : arr[i] * (1 - f) + arr[i + 1] * f;
}

/** Amplitude taper per element, normalised to a maximum of 1. */
export function computeTaper(g: Geometry, cfg: ArrayConfig): Float64Array {
  const prm: TaperParams = cfg;
  const F = taylorCoefficients(cfg.sllDb, cfg.nbar);
  const a = new Float64Array(g.n);
  if (cfg.taperMode === 'radial') {
    const cheb = cfg.taperX === 'chebyshev' ? chebyshevWeights(Math.max(g.nx, g.ny) * 2, cfg.sllDb) : null;
    for (let i = 0; i < g.n; i++) {
      const r = Math.min(1, Math.hypot(g.x[i] / g.halfX, g.y[i] / g.halfY));
      a[i] = cheb ? interp(cheb, 0.5 + r / 2) : continuousTaper(cfg.taperX, r, prm, F);
    }
  } else {
    const chx = cfg.taperX === 'chebyshev' ? chebyshevWeights(g.nx, cfg.sllDb) : null;
    const chy = cfg.taperY === 'chebyshev' ? chebyshevWeights(g.ny, cfg.sllDb) : null;
    for (let i = 0; i < g.n; i++) {
      const fx = chx ? chx[g.col[i]] : continuousTaper(cfg.taperX, g.x[i] / g.halfX, prm, F);
      const fy = chy ? chy[g.row[i]] : continuousTaper(cfg.taperY, g.y[i] / g.halfY, prm, F);
      a[i] = fx * fy;
    }
  }
  let mx = 0;
  for (let i = 0; i < g.n; i++) mx = Math.max(mx, Math.abs(a[i]));
  if (mx > 0) for (let i = 0; i < g.n; i++) a[i] = Math.abs(a[i]) / mx;
  return a;
}

/** Aperture (taper) efficiency |Σa|² / (N Σa²). */
export function taperEfficiency(a: ArrayLike<number>) {
  let s = 0;
  let s2 = 0;
  for (let i = 0; i < a.length; i++) {
    s += a[i];
    s2 += a[i] * a[i];
  }
  return s2 > 0 ? (s * s) / (a.length * s2) : 0;
}
