import type { ArrayConfig } from '../engine/types';
import { gridCounts } from '../engine/geometry';
import { neighbourCouplingDb } from '../engine/coupling';

type Key = keyof ArrayConfig;

export interface Field {
  key: Key;
  label: string;
  type: 'number' | 'select' | 'bool' | 'text';
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: [string, string][];
  show?: (c: ArrayConfig) => boolean;
  hint?: (c: ArrayConfig) => string;
  help?: string;
}

export interface Group {
  id: string;
  title: string;
  fields: Field[];
  open?: boolean;
}

const lam0 = (c: ArrayConfig) => 299.792458 / c.f0GHz; // mm
const lamHi = (c: ArrayConfig) => 299.792458 / (c.f0GHz * (1 + c.sweepPct / 200));
const notDigital = (c: ArrayConfig) => c.architecture !== 'digital';
const usesTaper = (t: string) => (c: ArrayConfig) => c.taperX === t || (c.taperMode === 'separable' && c.taperY === t);

const TAPERS: [string, string][] = [
  ['uniform', 'Uniform'],
  ['taylor', 'Taylor n̄'],
  ['chebyshev', 'Dolph-Chebyshev'],
  ['cosine', 'Cosineⁿ on pedestal'],
  ['hamming', 'Hamming'],
];
const STEER: [string, string][] = [
  ['phase', 'Phase shifter'],
  ['ttd', 'True time delay'],
];

export const GROUPS: Group[] = [
  {
    id: 'geometry',
    title: 'Geometry',
    open: true,
    fields: [
      { key: 'lattice', label: 'Lattice', type: 'select', options: [['rect', 'Rectangular'], ['tri', 'Triangular (offset rows)']] },
      {
        key: 'dxMm', label: 'Column spacing dx', type: 'number', unit: 'mm', min: 0.1, step: 0.1,
        hint: (c) => `${(c.dxMm / lam0(c)).toFixed(3)} λ₀ · ${(c.dxMm / lamHi(c)).toFixed(3)} λ at top of band`,
      },
      {
        key: 'dyMm', label: 'Row spacing dy', type: 'number', unit: 'mm', min: 0.1, step: 0.1,
        hint: (c) => `${(c.dyMm / lam0(c)).toFixed(3)} λ₀${c.lattice === 'tri' ? ` · equilateral needs ${(c.dxMm * Math.sqrt(3) / 2).toFixed(2)} mm` : ''}`,
      },
      { key: 'sizeMode', label: 'Size by', type: 'select', options: [['count', 'Element count'], ['aperture', 'Aperture size']] },
      { key: 'nx', label: 'Columns', type: 'number', min: 1, max: 256, step: 1, show: (c) => c.sizeMode === 'count' },
      { key: 'ny', label: 'Rows', type: 'number', min: 1, max: 256, step: 1, show: (c) => c.sizeMode === 'count' },
      { key: 'apXmm', label: 'Aperture width', type: 'number', unit: 'mm', min: 1, step: 1, show: (c) => c.sizeMode === 'aperture' },
      { key: 'apYmm', label: 'Aperture height', type: 'number', unit: 'mm', min: 1, step: 1, show: (c) => c.sizeMode === 'aperture' },
      {
        key: 'shape', label: 'Aperture outline', type: 'select', options: [['rect', 'Rectangle'], ['ellipse', 'Ellipse / circle']],
        hint: (c) => {
          const { nx, ny } = gridCounts(c);
          return `${nx} × ${ny} lattice, ${(nx * c.dxMm).toFixed(0)} × ${(ny * c.dyMm).toFixed(0)} mm`;
        },
      },
    ],
  },
  {
    id: 'element',
    title: 'Element & polarization',
    fields: [
      {
        key: 'polarization', label: 'Polarization', type: 'select',
        options: [['V', 'Single linear V'], ['H', 'Single linear H'], ['dualLin', 'Dual linear (V/H)'], ['RHCP', 'Single RHCP'], ['LHCP', 'Single LHCP'], ['dualCP', 'Dual circular (R/L)']],
      },
      {
        key: 'port', label: 'Port analysed', type: 'select',
        options: [['A', 'A (V / RHCP)'], ['B', 'B (H / LHCP)']],
        show: (c) => c.polarization === 'dualLin' || c.polarization === 'dualCP',
      },
      { key: 'qE', label: 'E-plane cosᵠ exponent', type: 'number', min: 0, max: 10, step: 0.1, help: 'Element power pattern cos^q θ; 0 = isotropic over the hemisphere', hint: (c) => `element gain ≈ ${(10 * Math.log10(2 * (1 + (c.qE + c.qH) / 2))).toFixed(1)} dBi` },
      { key: 'qH', label: 'H-plane cosᵠ exponent', type: 'number', min: 0, max: 10, step: 0.1 },
      { key: 'xpdDb', label: 'Element XPD', type: 'number', unit: 'dB', min: 0, max: 60, step: 1 },
      { key: 'elementLossDb', label: 'Radiator loss', type: 'number', unit: 'dB', min: 0, max: 10, step: 0.1 },
    ],
  },
  {
    id: 'coupling',
    title: 'Mutual coupling',
    fields: [
      {
        key: 'couplingOn', label: 'Model mutual coupling', type: 'bool',
        help: 'First-order scattering-matrix model: radiating weights C·a with C = I + S, active reflection Γ = (S·a)/a',
        hint: (c) => {
          if (!c.couplingOn) return 'off: elements radiate their isolated patterns';
          const n = neighbourCouplingDb(c, c.f0GHz * 1e9);
          return `nearest neighbours at f₀: ${n.xDb.toFixed(1)} dB along x, ${n.yDb.toFixed(1)} dB along y`;
        },
      },
      { key: 'selfMatchDb', label: 'Isolated element |S11|', type: 'number', unit: 'dB', max: 0, step: 1, show: (c) => c.couplingOn },
      { key: 'couplingEdB', label: 'E-plane |S21| at λ/2', type: 'number', unit: 'dB', max: 0, step: 1, show: (c) => c.couplingOn, help: 'Neighbour separated along the E-field' },
      { key: 'couplingHdB', label: 'H-plane |S21| at λ/2', type: 'number', unit: 'dB', max: 0, step: 1, show: (c) => c.couplingOn, help: 'Neighbour separated across the E-field' },
      { key: 'decayE', label: 'E-plane decay exponent', type: 'number', min: 0, max: 4, step: 0.1, show: (c) => c.couplingOn, help: '|S21| ∝ (λ/2r)^p; dipoles ≈ 2 collinear' },
      { key: 'decayH', label: 'H-plane decay exponent', type: 'number', min: 0, max: 4, step: 0.1, show: (c) => c.couplingOn, help: 'dipoles ≈ 1 side by side' },
      { key: 'couplingPhaseDeg', label: 'S21 phase at λ/2', type: 'number', unit: '°', min: -180, max: 180, step: 5, show: (c) => c.couplingOn, help: 'Added to the propagation phase −k(r − λ/2)' },
      { key: 'couplingRadiusLam', label: 'Coupling radius', type: 'number', unit: 'λ₀', min: 0.3, max: 10, step: 0.5, show: (c) => c.couplingOn },
      { key: 'couplingComp', label: 'Pre-compensate drive (C⁻¹)', type: 'bool', show: (c) => c.couplingOn, help: 'Needs full amplitude and phase control per element, e.g. element-level digital beamforming' },
    ],
  },
  {
    id: 'taper',
    title: 'Amplitude taper',
    fields: [
      { key: 'taperMode', label: 'Taper form', type: 'select', options: [['separable', 'Separable x·y'], ['radial', 'Radial (profile vs radius)']] },
      { key: 'taperX', label: 'Taper (x / radial)', type: 'select', options: TAPERS },
      { key: 'taperY', label: 'Taper (y)', type: 'select', options: TAPERS, show: (c) => c.taperMode === 'separable' },
      { key: 'sllDb', label: 'Design sidelobe level', type: 'number', unit: 'dB', min: 13, max: 80, step: 1, show: (c) => usesTaper('taylor')(c) || usesTaper('chebyshev')(c) },
      { key: 'nbar', label: 'Taylor n̄', type: 'number', min: 2, max: 20, step: 1, show: usesTaper('taylor') },
      { key: 'cosN', label: 'Cosine power n', type: 'number', min: 0, max: 8, step: 0.5, show: usesTaper('cosine') },
      { key: 'pedestalDb', label: 'Edge pedestal', type: 'number', unit: 'dB', min: 0, max: 60, step: 1, show: usesTaper('cosine') },
      { key: 'txTaper', label: 'Apply taper on transmit', type: 'bool', help: 'Off: PAs run uniformly at full power on transmit (max EIRP)' },
    ],
  },
  {
    id: 'beamforming',
    title: 'Beamforming & digitization',
    open: true,
    fields: [
      {
        key: 'architecture', label: 'Digitization point', type: 'select',
        options: [['analog', 'Analog RF beamformer (1 ADC)'], ['subarray', 'Hybrid: analog subarrays + digital'], ['digital', 'Element-level digital']],
      },
      { key: 'elemSteer', label: 'Element control', type: 'select', options: STEER, show: notDigital },
      { key: 'psBits', label: 'Phase shifter bits', type: 'number', min: 0, max: 12, step: 1, show: (c) => notDigital(c) && c.elemSteer === 'phase', help: '0 = ideal (continuous)', hint: (c) => (c.psBits > 0 ? `LSB ${(360 / 2 ** c.psBits).toFixed(2)}°, quantization lobes ≈ ${(-6.02 * c.psBits).toFixed(0)} dB` : 'ideal') },
      { key: 'ttdLsbPs', label: 'TTD resolution', type: 'number', unit: 'ps', min: 0, step: 0.1, show: (c) => notDigital(c) && c.elemSteer === 'ttd', help: '0 = ideal' },
      { key: 'attLsbDb', label: 'Attenuator step', type: 'number', unit: 'dB', min: 0, max: 6, step: 0.05, show: notDigital, help: '0 = ideal' },
      { key: 'subX', label: 'Subarray columns', type: 'number', min: 1, max: 64, step: 1, show: (c) => c.architecture === 'subarray' },
      {
        key: 'subY', label: 'Subarray rows', type: 'number', min: 1, max: 64, step: 1, show: (c) => c.architecture === 'subarray',
        hint: (c) => `subarray ${(c.subX * c.dxMm / lam0(c)).toFixed(2)} × ${(c.subY * c.dyMm / lam0(c)).toFixed(2)} λ₀`,
      },
      { key: 'subSteer', label: 'Steering across subarrays', type: 'select', options: [['ttd', 'Digital true time delay'], ['phase', 'Digital phase (narrowband)']], show: (c) => c.architecture === 'subarray' },
      { key: 'digSteer', label: 'Digital steering', type: 'select', options: [['ttd', 'True time delay (wideband)'], ['phase', 'Phase only (narrowband)']], show: (c) => c.architecture === 'digital' },
      { key: 'nBeams', label: 'Simultaneous beams', type: 'number', min: 1, max: 9, step: 1, show: (c) => c.architecture !== 'analog' },
      { key: 'beamSpacingDeg', label: 'Beam spacing', type: 'number', unit: '°', min: 0.1, max: 45, step: 0.5, show: (c) => c.architecture !== 'analog' && c.nBeams > 1 },
    ],
  },
  {
    id: 'errors',
    title: 'Errors & failures',
    fields: [
      { key: 'ampErrDb', label: 'Amplitude error (RMS)', type: 'number', unit: 'dB', min: 0, max: 6, step: 0.1 },
      { key: 'phaseErrDeg', label: 'Phase error (RMS)', type: 'number', unit: '°', min: 0, max: 45, step: 0.5 },
      { key: 'failPct', label: 'Failed elements', type: 'number', unit: '%', min: 0, max: 50, step: 0.5 },
      { key: 'seed', label: 'Random seed', type: 'number', min: 1, step: 1 },
    ],
  },
  {
    id: 'rx',
    title: 'Receive chain',
    fields: [
      { key: 'tAntK', label: 'Antenna temperature', type: 'number', unit: 'K', min: 0, step: 5 },
      { key: 'preLnaLossDb', label: 'T/R switch / limiter loss', type: 'number', unit: 'dB', min: 0, step: 0.1 },
      { key: 'lnaNfDb', label: 'LNA noise figure', type: 'number', unit: 'dB', min: 0, step: 0.1 },
      { key: 'lnaGainDb', label: 'LNA gain', type: 'number', unit: 'dB', step: 0.5 },
      { key: 'psLossDb', label: 'Phase shifter + atten. loss', type: 'number', unit: 'dB', min: 0, step: 0.5, show: notDigital },
      { key: 'combExcessDb', label: 'Combiner excess loss', type: 'number', unit: 'dB', min: 0, step: 0.1, show: notDigital },
      { key: 'rxNfDb', label: 'Receiver NF', type: 'number', unit: 'dB', min: 0, step: 0.5 },
      { key: 'rxGainDb', label: 'Receiver gain', type: 'number', unit: 'dB', step: 1 },
      { key: 'adcBits', label: 'ADC bits', type: 'number', min: 1, max: 24, step: 1 },
      { key: 'adcEnob', label: 'ADC ENOB', type: 'number', min: 1, max: 24, step: 0.1 },
      { key: 'adcFsMsps', label: 'ADC sample rate (complex)', type: 'number', unit: 'MS/s', min: 1, step: 10 },
      { key: 'adcFsDbm', label: 'ADC full scale', type: 'number', unit: 'dBm', step: 0.5 },
      { key: 'adcSfdrDb', label: 'ADC SFDR', type: 'number', unit: 'dBc', step: 1 },
      { key: 'adcFomFj', label: 'ADC Walden FOM', type: 'number', unit: 'fJ/step', min: 0.1, step: 5 },
    ],
  },
  {
    id: 'tx',
    title: 'Transmit',
    fields: [
      { key: 'paPsatDbm', label: 'PA saturated power', type: 'number', unit: 'dBm', step: 0.5, hint: (c) => `${(10 ** ((c.paPsatDbm - 30) / 10)).toFixed(2)} W per element` },
      { key: 'paBackoffDb', label: 'PA back-off', type: 'number', unit: 'dB', min: 0, step: 0.5 },
      { key: 'paPaePct', label: 'PA efficiency (PAE)', type: 'number', unit: '%', min: 1, max: 90, step: 1 },
      { key: 'txPostLossDb', label: 'Post-PA loss', type: 'number', unit: 'dB', min: 0, step: 0.1 },
    ],
  },
  {
    id: 'dc',
    title: 'DC power & processing',
    fields: [
      { key: 'lnaMw', label: 'LNA', type: 'number', unit: 'mW', min: 0, step: 5 },
      { key: 'psMw', label: 'Phase shifter / core chip', type: 'number', unit: 'mW', min: 0, step: 5, show: notDigital },
      { key: 'rxChainMw', label: 'Receiver per channel', type: 'number', unit: 'mW', min: 0, step: 10 },
      { key: 'macPj', label: 'Digital BF energy / CMAC', type: 'number', unit: 'pJ', min: 0, step: 0.1 },
    ],
  },
  {
    id: 'link',
    title: 'Link / radar budget',
    fields: [
      { key: 'linkMode', label: 'Mode', type: 'select', options: [['radar', 'Monostatic radar'], ['comm', 'Communication link']] },
      { key: 'rangeKm', label: 'Range', type: 'number', unit: 'km', min: 0.001, step: 1 },
      { key: 'bwMHz', label: 'Signal bandwidth', type: 'number', unit: 'MHz', min: 0.001, step: 1 },
      { key: 'atmLossDb', label: 'Atmospheric / misc. loss', type: 'number', unit: 'dB', min: 0, step: 0.1, show: (c) => c.linkMode === 'comm' },
      { key: 'remoteEirpDbw', label: 'Remote EIRP', type: 'number', unit: 'dBW', step: 1, show: (c) => c.linkMode === 'comm' },
      { key: 'remoteGtDbK', label: 'Remote G/T', type: 'number', unit: 'dB/K', step: 1, show: (c) => c.linkMode === 'comm' },
      { key: 'dataRateMbps', label: 'Data rate', type: 'number', unit: 'Mb/s', min: 0.001, step: 1, show: (c) => c.linkMode === 'comm' },
      { key: 'reqEbN0Db', label: 'Required Eb/N₀', type: 'number', unit: 'dB', step: 0.5, show: (c) => c.linkMode === 'comm' },
      { key: 'rcsM2', label: 'Target RCS', type: 'number', unit: 'm²', min: 0.0001, step: 0.1, show: (c) => c.linkMode === 'radar' },
      { key: 'pulseUs', label: 'Pulse width', type: 'number', unit: 'µs', min: 0.001, step: 1, show: (c) => c.linkMode === 'radar' },
      { key: 'nPulses', label: 'Pulses integrated', type: 'number', min: 1, step: 1, show: (c) => c.linkMode === 'radar' },
      { key: 'dutyPct', label: 'Transmit duty cycle', type: 'number', unit: '%', min: 0.01, max: 100, step: 1, show: (c) => c.linkMode === 'radar' },
      { key: 'reqSnrDb', label: 'Required SNR', type: 'number', unit: 'dB', step: 0.5, show: (c) => c.linkMode === 'radar' },
      { key: 'radarLossDb', label: 'Radar losses', type: 'number', unit: 'dB', min: 0, step: 0.5, show: (c) => c.linkMode === 'radar' },
    ],
  },
];

/** View controls shown inside tabs (same renderer as the input cards). */
export const VIEW_FIELDS: Record<string, Field> = {
  cutPlane: { key: 'cutPlane', label: 'Cut', type: 'select', options: [['scan', 'Scan plane (φ = φ₀)'], ['ortho', 'Orthogonal through beam'], ['custom', 'Custom φ']] },
  cutPhiCustom: { key: 'cutPhiCustom', label: 'φ', type: 'number', unit: '°', min: -180, max: 180, step: 5, show: (c) => c.cutPlane === 'custom' },
  showBandEdges: { key: 'showBandEdges', label: 'Band edges', type: 'bool' },
  showCrossPol: { key: 'showCrossPol', label: 'Cross-pol', type: 'bool' },
  showElement: { key: 'showElement', label: 'Element', type: 'bool' },
  showSubarray: { key: 'showSubarray', label: 'Subarray', type: 'bool', show: (c) => c.architecture === 'subarray' },
  floorDb: { key: 'floorDb', label: 'Range', type: 'number', unit: 'dB', min: 10, max: 120, step: 5 },
  uvRes: { key: 'uvRes', label: 'Grid', type: 'number', unit: 'pts', min: 41, max: 401, step: 20 },
  extendedUV: { key: 'extendedUV', label: 'Show invisible space (|u|,|v| ≤ 2)', type: 'bool' },
  sweepPct: { key: 'sweepPct', label: 'Band', type: 'number', unit: '% of f₀', min: 1, max: 150, step: 1 },
};
