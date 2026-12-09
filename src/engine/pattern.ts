import type { Geometry } from './geometry';
import type { ElementFn } from './element';
import type { Complex } from './types';
import { fft, fft2, nextPow2 } from './fft';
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

/**
 * Reference implementation: total radiated power ∫|E|² dΩ by evaluating |AF|² on the
 * full u-v quadrature grid. O(rows·M²) per weight set. Kept for testing the fast path.
 */
export function radiatedPowerGrid(g: Geometry, w: Complex, el: ElementFn, elKey: string, k: number, M = powerGridSize(g, k)) {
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

/* ---------- fast radiated power ---------- */

/**
 * Elements mapped onto an integer (h, r) lattice grid: x = xMin + h·sx, y = yMin + r·dy.
 * A triangular lattice uses sx = dx/2 so both row offsets land on the grid.
 */
export interface LatticeGrid {
  W: number;
  H: number;
  sx: number;
  sy: number;
  h: Int32Array;
  r: Int32Array;
}

const gridCache = new WeakMap<Geometry, LatticeGrid>();

export function latticeGrid(g: Geometry): LatticeGrid {
  const hit = gridCache.get(g);
  if (hit) return hit;
  const sx = g.lattice === 'tri' ? g.dx / 2 : g.dx;
  const sy = g.dy;
  let xMin = Infinity;
  let yMin = Infinity;
  for (let i = 0; i < g.n; i++) {
    xMin = Math.min(xMin, g.x[i]);
    yMin = Math.min(yMin, g.y[i]);
  }
  const h = new Int32Array(g.n);
  const r = new Int32Array(g.n);
  let W = 1;
  let H = 1;
  for (let i = 0; i < g.n; i++) {
    h[i] = Math.round((g.x[i] - xMin) / sx);
    r[i] = Math.round((g.y[i] - yMin) / sy);
    W = Math.max(W, h[i] + 1);
    H = Math.max(H, r[i] + 1);
  }
  const lg = { W, H, sx, sy, h, r };
  gridCache.set(g, lg);
  return lg;
}

interface Coupling {
  C: Float64Array; // C[Δr·W + Δh], Δh ∈ [0, W), Δr ∈ [0, H)
  Px: number;
  Py: number;
  spectrum: Float64Array; // real FFT of C circularly extended to Px × Py
}

const tableCache = new Map<string, Coupling>();

/**
 * Coupling table C(Δh, Δr) = Σ_grid |element|²·w_cell·cos(kΔx u)·cos(kΔy v): the same u-v
 * quadrature as radiatedPowerGrid, applied to a pair of elements at offset (Δx, Δy).
 * The element power pattern and cell weights are even in u and in v, so C is real and
 * even and only the u ≥ 0, v ≥ 0 quadrant of the grid needs summing.
 * Depends on geometry spacing, frequency and element only — not on the weights.
 */
export function couplingTable(lg: LatticeGrid, el: ElementFn, elKey: string, k: number, M: number): Coupling {
  const { W, H } = lg;
  const Px = nextPow2(2 * W - 1);
  const Py = nextPow2(2 * H - 1);
  const key = `${elKey}|${M}|${k}|${W}|${H}|${lg.sx}|${lg.sy}`;
  const hit = tableCache.get(key);
  if (hit) return hit;
  const cw = cellWeights(M);
  const ep = elementPowerGrid(el, M, elKey);
  const us = linspace(-1, 1, M);
  const c = (M - 1) >> 1; // index of u = 0 (M is odd)
  const odd = M % 2 === 1;
  // quadrature weights folded onto the quadrant: centre once, mirrored points twice
  const fold = (i: number) => (!odd ? 1 : i === c ? 1 : 2);
  const i0 = odd ? c : 0;
  const nq = M - i0;
  const cu = new Float64Array(W * nq);
  for (let a = 0; a < W; a++) for (let i = i0; i < M; i++) cu[a * nq + i - i0] = Math.cos(k * a * lg.sx * us[i]);
  const S = new Float64Array(M * W);
  const row = new Float64Array(nq);
  const jStart = odd ? c : 0;
  for (let j = jStart; j < M; j++) {
    let last = -1;
    for (let i = i0; i < M; i++) {
      const v = ep[j * M + i] * cw[j * M + i] * fold(i);
      row[i - i0] = v;
      if (v !== 0) last = i - i0;
    }
    if (last < 0) continue;
    for (let a = 0; a < W; a++) {
      let s = 0;
      const off = a * nq;
      for (let i = 0; i <= last; i++) s += row[i] * cu[off + i];
      S[j * W + a] = s * fold(j);
    }
  }
  const C = new Float64Array(W * H);
  for (let b = 0; b < H; b++) {
    for (let j = jStart; j < M; j++) {
      const cv = Math.cos(k * b * lg.sy * us[j]);
      const off = j * W;
      for (let a = 0; a < W; a++) C[b * W + a] += cv * S[off + a];
    }
  }
  if (!odd) {
    // even M: the quadrant fold above is not exact; sum the full grid instead (rare)
    C.fill(0);
    for (let j = 0; j < M; j++)
      for (let i = 0; i < M; i++) {
        const gv = ep[j * M + i] * cw[j * M + i];
        if (!gv) continue;
        for (let b = 0; b < H; b++) {
          const cv = Math.cos(k * b * lg.sy * us[j]) * gv;
          for (let a = 0; a < W; a++) C[b * W + a] += cv * Math.cos(k * a * lg.sx * us[i]);
        }
      }
  }
  // Circularly extend (even in both axes) and transform once: P = (1/N) Σ |F_w|²·Ĉ
  const re = new Float64Array(Px * Py);
  const im = new Float64Array(Px * Py);
  for (let db = -(H - 1); db < H; db++) {
    const rowOff = ((db + Py) % Py) * Px;
    for (let da = -(W - 1); da < W; da++) re[rowOff + ((da + Px) % Px)] = C[Math.abs(db) * W + Math.abs(da)];
  }
  fft2(re, im, Px, Py);
  const out: Coupling = { C, Px, Py, spectrum: re };
  if (tableCache.size > 48) tableCache.clear();
  tableCache.set(key, out);
  return out;
}

/**
 * Total radiated power ∫|E|² dΩ over the forward hemisphere (arbitrary units).
 * P = Σ_Δ A(Δ)·C(Δ) with A the weight autocorrelation; by Parseval this is
 * (1/N) Σ_ν |FFT(w)(ν)|²·FFT(C)(ν), so each weight set costs one forward 2-D FFT.
 * Same quadrature as radiatedPowerGrid.
 */
export function radiatedPower(g: Geometry, w: Complex, el: ElementFn, elKey: string, k: number, M = powerGridSize(g, k)) {
  const lg = latticeGrid(g);
  const { Px, Py, spectrum } = couplingTable(lg, el, elKey, k, M);
  const re = new Float64Array(Px * Py);
  const im = new Float64Array(Px * Py);
  for (let n = 0; n < g.n; n++) {
    const idx = lg.r[n] * Px + lg.h[n];
    re[idx] += w.re[n];
    im[idx] += w.im[n];
  }
  // rows above H are zero: transform only the occupied rows, then all columns
  for (let r = 0; r < lg.H; r++) fft(re, im, false, r * Px, 1, Px);
  for (let col = 0; col < Px; col++) fft(re, im, false, col, Px, Py);
  let P = 0;
  for (let i = 0; i < re.length; i++) P += (re[i] * re[i] + im[i] * im[i]) * spectrum[i];
  return P / (Px * Py);
}

/* ---------- fast pattern along a straight line in u-v ---------- */

/**
 * AF at points (u0 + t·du, v0 + t·dv). Elements whose positions project to the same
 * coordinate along (du, dv) are merged first (exact), so a principal-plane cut costs
 * O(columns) per point instead of O(N). Falls back to afPoints when little merges.
 */
export function afLine(g: Geometry, w: Complex, k: number, u0: number, v0: number, du: number, dv: number, ts: ArrayLike<number>): Complex {
  const n = ts.length;
  const L = Math.max(g.halfX, g.halfY, 1e-9);
  const tol = 1e-9 * L;
  const map = new Map<number, number>();
  const pos: number[] = [];
  const gr: number[] = [];
  const gi: number[] = [];
  for (let i = 0; i < g.n; i++) {
    if (w.re[i] === 0 && w.im[i] === 0) continue;
    const p = g.x[i] * du + g.y[i] * dv;
    const key = Math.round(p / tol);
    let j = map.get(key);
    if (j === undefined) {
      j = pos.length;
      map.set(key, j);
      pos.push(p);
      gr.push(0);
      gi.push(0);
    }
    const ph = k * (g.x[i] * u0 + g.y[i] * v0);
    const c = Math.cos(ph);
    const s = Math.sin(ph);
    gr[j] += w.re[i] * c - w.im[i] * s;
    gi[j] += w.re[i] * s + w.im[i] * c;
  }
  const G = pos.length;
  if (G > g.n / 4 && G > 64) {
    const us = new Float64Array(n);
    const vs = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      us[i] = u0 + ts[i] * du;
      vs[i] = v0 + ts[i] * dv;
    }
    return afPoints(g, w, k, us, vs);
  }
  const outRe = new Float64Array(n);
  const outIm = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const kt = k * ts[i];
    let sr = 0;
    let si = 0;
    for (let j = 0; j < G; j++) {
      const ph = kt * pos[j];
      const c = Math.cos(ph);
      const s = Math.sin(ph);
      sr += gr[j] * c - gi[j] * s;
      si += gr[j] * s + gi[j] * c;
    }
    outRe[i] = sr;
    outIm[i] = si;
  }
  return { re: outRe, im: outIm };
}
