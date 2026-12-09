import type { ArrayConfig, Lattice } from './types';

/**
 * Elements are stored row by row. Inside a row the active elements are contiguous
 * and evenly spaced by dx (x = x0 + c·dx), which lets pattern sums use a Horner
 * recurrence instead of one complex exponential per element.
 */
export interface Row {
  y: number;
  x0: number;
  count: number;
  start: number; // index of the first element of this row
}

export interface Geometry {
  n: number;
  x: Float64Array; // metres, centred on the array origin
  y: Float64Array;
  col: Int32Array; // lattice column index (0..nx-1)
  row: Int32Array; // lattice row index (0..ny-1)
  sub: Int32Array; // subarray id (0..nSub-1)
  rows: Row[];
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  lattice: Lattice;
  nSub: number;
  subX: Float64Array; // subarray phase centres
  subY: Float64Array;
  subSize: Int32Array; // elements per subarray
  halfX: number; // half-extent of the aperture incl. half a cell (for taper normalisation)
  halfY: number;
}

export function gridCounts(cfg: ArrayConfig) {
  if (cfg.sizeMode === 'aperture') {
    return {
      nx: Math.max(1, Math.floor(cfg.apXmm / cfg.dxMm + 1e-9)),
      ny: Math.max(1, Math.floor(cfg.apYmm / cfg.dyMm + 1e-9)),
    };
  }
  return { nx: Math.max(1, Math.round(cfg.nx)), ny: Math.max(1, Math.round(cfg.ny)) };
}

export function buildGeometry(cfg: ArrayConfig): Geometry {
  const { nx, ny } = gridCounts(cfg);
  const dx = cfg.dxMm / 1000;
  const dy = cfg.dyMm / 1000;
  const tri = cfg.lattice === 'tri' && ny > 1;
  const Hx = (nx * dx) / 2;
  const Hy = (ny * dy) / 2;

  const xs: number[] = [];
  const ys: number[] = [];
  const cols: number[] = [];
  const rowsIdx: number[] = [];
  const rows: Row[] = [];

  for (let r = 0; r < ny; r++) {
    const y = (r - (ny - 1) / 2) * dy;
    const shift = tri ? (r % 2 ? 0.25 : -0.25) : 0;
    const start = xs.length;
    let x0 = NaN;
    for (let c = 0; c < nx; c++) {
      const x = (c - (nx - 1) / 2 + shift) * dx;
      if (cfg.shape === 'ellipse' && (x / Hx) ** 2 + (y / Hy) ** 2 > 1 + 1e-9) continue;
      if (Number.isNaN(x0)) x0 = x;
      xs.push(x);
      ys.push(y);
      cols.push(c);
      rowsIdx.push(r);
    }
    const count = xs.length - start;
    if (count > 0) rows.push({ y, x0, count, start });
  }

  const n = xs.length;
  const geom: Geometry = {
    n,
    x: Float64Array.from(xs),
    y: Float64Array.from(ys),
    col: Int32Array.from(cols),
    row: Int32Array.from(rowsIdx),
    sub: new Int32Array(n),
    rows,
    nx,
    ny,
    dx,
    dy,
    lattice: tri ? 'tri' : 'rect',
    nSub: 0,
    subX: new Float64Array(0),
    subY: new Float64Array(0),
    subSize: new Int32Array(0),
    halfX: 0,
    halfY: 0,
  };
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx = Math.max(mx, Math.abs(geom.x[i]));
    my = Math.max(my, Math.abs(geom.y[i]));
  }
  geom.halfX = mx + dx / 2;
  geom.halfY = my + dy / 2;
  assignSubarrays(geom, Math.max(1, Math.round(cfg.subX)), Math.max(1, Math.round(cfg.subY)));
  return geom;
}

/** Partition the lattice into rectangular blocks of sx columns × sy rows. */
export function assignSubarrays(g: Geometry, sx: number, sy: number) {
  const perRow = Math.ceil(g.nx / sx);
  const raw = new Int32Array(g.n);
  const map = new Map<number, number>();
  for (let i = 0; i < g.n; i++) {
    const key = Math.floor(g.col[i] / sx) + Math.floor(g.row[i] / sy) * perRow;
    if (!map.has(key)) map.set(key, map.size);
    raw[i] = map.get(key)!;
  }
  const m = map.size;
  const sxs = new Float64Array(m);
  const sys = new Float64Array(m);
  const cnt = new Int32Array(m);
  for (let i = 0; i < g.n; i++) {
    sxs[raw[i]] += g.x[i];
    sys[raw[i]] += g.y[i];
    cnt[raw[i]]++;
  }
  for (let s = 0; s < m; s++) {
    sxs[s] /= cnt[s];
    sys[s] /= cnt[s];
  }
  g.sub = raw;
  g.nSub = m;
  g.subX = sxs;
  g.subY = sys;
  g.subSize = cnt;
}

/** Lattice basis vectors (metres): a1 along a row, a2 to the next row. */
export function latticeVectors(g: Pick<Geometry, 'dx' | 'dy' | 'lattice'>) {
  return {
    a1: [g.dx, 0] as [number, number],
    a2: [g.lattice === 'tri' ? g.dx / 2 : 0, g.dy] as [number, number],
  };
}

/**
 * Reciprocal lattice in direction-cosine space: b_i · a_j = λ δ_ij.
 * Grating lobes sit at (u0, v0) + p·b1 + q·b2.
 */
export function reciprocalVectors(g: Pick<Geometry, 'dx' | 'dy' | 'lattice'>, lambda: number) {
  const { a1, a2 } = latticeVectors(g);
  const det = a1[0] * a2[1] - a1[1] * a2[0];
  return {
    b1: [(lambda * a2[1]) / det, (-lambda * a2[0]) / det] as [number, number],
    b2: [(-lambda * a1[1]) / det, (lambda * a1[0]) / det] as [number, number],
  };
}
