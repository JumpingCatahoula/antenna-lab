import type { Geometry } from './geometry';
import type { ElementFn } from './element';
import type { Complex } from './types';
import { DEG } from './units';

/**
 * Array factor AF(u,v) = Σ w_n exp(j k (x_n u + y_n v)).
 * With w_n = exp(−j k0 (x_n u0 + y_n v0)) the beam points at (u0, v0).
 */

/** AF at arbitrary direction-cosine points (row-wise Horner recurrence). */
export function afPoints(g: Geometry, w: Complex, k: number, us: ArrayLike<number>, vs: ArrayLike<number>): Complex {
  const np = us.length;
  const outRe = new Float64Array(np);
  const outIm = new Float64Array(np);
  const wr = w.re;
  const wi = w.im;
  const kdx = k * g.dx;
  for (let p = 0; p < np; p++) {
    const u = us[p];
    const v = vs[p];
    const zr = Math.cos(kdx * u);
    const zi = Math.sin(kdx * u);
    let sr = 0;
    let si = 0;
    for (const row of g.rows) {
      let ar = 0;
      let ai = 0;
      for (let c = row.start + row.count - 1; c >= row.start; c--) {
        const tr = ar * zr - ai * zi + wr[c];
        ai = ar * zi + ai * zr + wi[c];
        ar = tr;
      }
      const ph = k * (row.x0 * u + row.y * v);
      const cr = Math.cos(ph);
      const ci = Math.sin(ph);
      sr += ar * cr - ai * ci;
      si += ar * ci + ai * cr;
    }
    outRe[p] = sr;
    outIm[p] = si;
  }
  return { re: outRe, im: outIm };
}

/** AF on a rectangular (u, v) grid; result index = iv * Nu + iu. Cost O(N·Nu + Nrows·Nu·Nv). */
export function afGrid(g: Geometry, w: Complex, k: number, us: ArrayLike<number>, vs: ArrayLike<number>): Complex {
  const Nu = us.length;
  const Nv = vs.length;
  const R = g.rows.length;
  // Row factors R[r][iu]
  const rr = new Float64Array(R * Nu);
  const ri = new Float64Array(R * Nu);
  const kdx = k * g.dx;
  for (let iu = 0; iu < Nu; iu++) {
    const u = us[iu];
    const zr = Math.cos(kdx * u);
    const zi = Math.sin(kdx * u);
    for (let r = 0; r < R; r++) {
      const row = g.rows[r];
      let ar = 0;
      let ai = 0;
      for (let c = row.start + row.count - 1; c >= row.start; c--) {
        const tr = ar * zr - ai * zi + w.re[c];
        ai = ar * zi + ai * zr + w.im[c];
        ar = tr;
      }
      const ph = k * row.x0 * u;
      const cr = Math.cos(ph);
      const ci = Math.sin(ph);
      rr[r * Nu + iu] = ar * cr - ai * ci;
      ri[r * Nu + iu] = ar * ci + ai * cr;
    }
  }
  const outRe = new Float64Array(Nu * Nv);
  const outIm = new Float64Array(Nu * Nv);
  for (let iv = 0; iv < Nv; iv++) {
    const base = iv * Nu;
    for (let r = 0; r < R; r++) {
      const ph = k * g.rows[r].y * vs[iv];
      const er = Math.cos(ph);
      const ei = Math.sin(ph);
      const off = r * Nu;
      for (let iu = 0; iu < Nu; iu++) {
        const a = rr[off + iu];
        const b = ri[off + iu];
        outRe[base + iu] += a * er - b * ei;
        outIm[base + iu] += a * ei + b * er;
      }
    }
  }
  return { re: outRe, im: outIm };
}

export const linspace = (a: number, b: number, n: number) =>
  Float64Array.from({ length: n }, (_, i) => (n === 1 ? a : a + ((b - a) * i) / (n - 1)));

/* ---------- radiated power (for absolute directivity) ---------- */

const weightCache = new Map<number, Float64Array>();

/**
 * Solid-angle weight of each u-v grid cell: ∫∫ du dv / cos θ over the cell ∩ unit disk.
 * Each cell is split into S×S sub-cells; the integrable 1/√(1−r²) rim singularity
 * is handled by averaging it analytically over each sub-cell's radial extent.
 */
export function cellWeights(M: number): Float64Array {
  const hit = weightCache.get(M);
  if (hit) return hit;
  const S = 4;
  const h = 2 / (M - 1);
  const d = h / S;
  const w = new Float64Array(M * M);
  for (let iv = 0; iv < M; iv++) {
    const v = -1 + iv * h;
    for (let iu = 0; iu < M; iu++) {
      const u = -1 + iu * h;
      if (Math.hypot(u, v) > 1 + h) continue;
      let acc = 0;
      for (let a = 0; a < S; a++) {
        for (let b = 0; b < S; b++) {
          const su = u - h / 2 + (a + 0.5) * d;
          const sv = v - h / 2 + (b + 0.5) * d;
          const r = Math.hypot(su, sv);
          const ra = Math.max(0, r - d / 2);
          const rb = r + d / 2;
          if (ra >= 1) continue;
          const rbc = Math.min(1, rb);
          const avg = (Math.sqrt(1 - ra * ra) - Math.sqrt(1 - rbc * rbc)) / ((rb * rb - ra * ra) / 2);
          acc += avg * d * d;
        }
      }
      w[iv * M + iu] = acc;
    }
  }
  weightCache.set(M, w);
  return w;
}

/** Grid size that resolves the beam for power integration. */
export function powerGridSize(g: Geometry, k: number) {
  const L = 2 * Math.max(g.halfX, g.halfY);
  const lambda = (2 * Math.PI) / k;
  let M = Math.ceil((8 * L) / lambda) + 1;
  M = Math.min(601, Math.max(121, M));
  return M % 2 ? M : M + 1;
}

const elemCache = new Map<string, Float64Array>();

/** |element|² (co + cross) on the power grid; cached per element function identity. */
function elementPowerGrid(el: ElementFn, M: number, key: string) {
  const ck = `${key}|${M}`;
  const hit = elemCache.get(ck);
  if (hit) return hit;
  const out = new Float64Array(M * M);
  const h = 2 / (M - 1);
  for (let iv = 0; iv < M; iv++) {
    const v = -1 + iv * h;
    for (let iu = 0; iu < M; iu++) {
      const u = -1 + iu * h;
      const r = Math.min(1 - 1e-9, Math.hypot(u, v));
      const e = el(Math.asin(r), Math.atan2(v, u));
      out[iv * M + iu] = e.co * e.co + e.cross * e.cross;
    }
  }
  if (elemCache.size > 16) elemCache.clear();
  elemCache.set(ck, out);
  return out;
}

/** Total radiated power ∫|E|² dΩ over the forward hemisphere (arbitrary units). */
export function radiatedPower(g: Geometry, w: Complex, el: ElementFn, elKey: string, k: number, M = powerGridSize(g, k)) {
  const us = linspace(-1, 1, M);
  const af = afGrid(g, w, k, us, us);
  const cw = cellWeights(M);
  const ep = elementPowerGrid(el, M, elKey);
  let P = 0;
  for (let i = 0; i < M * M; i++) {
    if (cw[i] === 0) continue;
    P += (af.re[i] * af.re[i] + af.im[i] * af.im[i]) * ep[i] * cw[i];
  }
  return P;
}

/** Co/cross |E|² along a φ-cut for signed θ (negative θ ⇒ φ+180°). */
export function cutPattern(g: Geometry, w: Complex, el: ElementFn, k: number, phiDeg: number, thetaDeg: ArrayLike<number>) {
  const n = thetaDeg.length;
  const us = new Float64Array(n);
  const vs = new Float64Array(n);
  const cp = Math.cos(phiDeg * DEG);
  const sp = Math.sin(phiDeg * DEG);
  for (let i = 0; i < n; i++) {
    const s = Math.sin(thetaDeg[i] * DEG);
    us[i] = s * cp;
    vs[i] = s * sp;
  }
  const af = afPoints(g, w, k, us, vs);
  const co = new Float64Array(n);
  const cx = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = thetaDeg[i];
    const e = el(Math.abs(t) * DEG, (phiDeg + (t < 0 ? 180 : 0)) * DEG);
    const a2 = af.re[i] * af.re[i] + af.im[i] * af.im[i];
    co[i] = a2 * e.co * e.co;
    cx[i] = a2 * e.cross * e.cross;
  }
  return { co, cx };
}

/** |E|² (co + cross) at a single direction. */
export function powerAt(g: Geometry, w: Complex, el: ElementFn, k: number, thetaDeg: number, phiDeg: number) {
  const s = Math.sin(thetaDeg * DEG);
  const af = afPoints(g, w, k, [s * Math.cos(phiDeg * DEG)], [s * Math.sin(phiDeg * DEG)]);
  const e = el(thetaDeg * DEG, phiDeg * DEG);
  return (af.re[0] ** 2 + af.im[0] ** 2) * (e.co ** 2 + e.cross ** 2);
}

/** Co-pol |E|² only at a single direction. */
export function coPowerAt(g: Geometry, w: Complex, el: ElementFn, k: number, thetaDeg: number, phiDeg: number) {
  const s = Math.sin(thetaDeg * DEG);
  const af = afPoints(g, w, k, [s * Math.cos(phiDeg * DEG)], [s * Math.sin(phiDeg * DEG)]);
  const e = el(thetaDeg * DEG, phiDeg * DEG);
  return (af.re[0] ** 2 + af.im[0] ** 2) * e.co ** 2;
}
