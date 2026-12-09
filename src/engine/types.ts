/** The full, serializable description of an array and its system. */

export type Lattice = 'rect' | 'tri';
export type ApertureShape = 'rect' | 'ellipse';
export type TaperType = 'uniform' | 'taylor' | 'chebyshev' | 'cosine' | 'hamming';
export type Polarization = 'V' | 'H' | 'dualLin' | 'RHCP' | 'LHCP' | 'dualCP';
export type Architecture = 'analog' | 'subarray' | 'digital';
export type SteerMode = 'phase' | 'ttd';

export interface ArrayConfig {
  name: string;

  // Operating point
  f0GHz: number; // design (steering) frequency
  fGHz: number; // analysis frequency
  theta0: number; // scan angle, deg
  phi0: number; // scan plane, deg

  // Geometry
  lattice: Lattice;
  dxMm: number;
  dyMm: number;
  sizeMode: 'count' | 'aperture';
  nx: number;
  ny: number;
  apXmm: number;
  apYmm: number;
  shape: ApertureShape;

  // Element & polarization
  qE: number; // element power pattern cos^q exponent in the E-plane
  qH: number; // ... and in the H-plane
  polarization: Polarization;
  port: 'A' | 'B'; // which port of a dual-polarized element to analyse
  xpdDb: number; // element cross-pol discrimination at boresight
  elementLossDb: number; // ohmic + mismatch

  // Mutual coupling
  couplingOn: boolean;
  selfMatchDb: number; // isolated element |S11| (dB, negative)
  couplingEdB: number; // |S21| to a neighbour λ/2 away along the E-field (E-plane)
  couplingHdB: number; // ... across the E-field (H-plane)
  decayE: number; // |S21| ∝ r^-p beyond λ/2
  decayH: number;
  couplingPhaseDeg: number; // extra phase of S21 at λ/2
  couplingRadiusLam: number; // truncation radius in λ0
  couplingComp: boolean; // digitally pre-compensate drive weights

  // Excitation / taper
  taperMode: 'separable' | 'radial';
  taperX: TaperType;
  taperY: TaperType;
  sllDb: number; // design sidelobe level (positive dB below peak)
  nbar: number; // Taylor n-bar
  cosN: number; // cosine taper power
  pedestalDb: number; // cosine taper edge pedestal (dB below centre)
  txTaper: boolean; // apply the amplitude taper on transmit too

  // Beamforming & digitization
  architecture: Architecture;
  elemSteer: SteerMode; // analog control at the element: phase shifter or true time delay
  psBits: number; // phase shifter bits (0 = ideal)
  ttdLsbPs: number; // TTD resolution (0 = ideal)
  attLsbDb: number; // attenuator step (0 = ideal)
  subX: number; // subarray size in columns
  subY: number; // subarray size in rows
  subSteer: SteerMode; // steering applied across subarrays (digital)
  digSteer: SteerMode; // element-level digital: narrowband phase or wideband TTD
  nBeams: number; // simultaneous beams (digital / subarray)
  beamSpacingDeg: number;

  // Errors
  ampErrDb: number;
  phaseErrDeg: number;
  failPct: number;
  seed: number;

  // Receive chain
  tAntK: number;
  preLnaLossDb: number;
  lnaNfDb: number;
  lnaGainDb: number;
  psLossDb: number; // phase shifter + attenuator insertion loss
  combExcessDb: number; // RF combiner excess loss
  rxNfDb: number; // downconverter / receiver NF
  rxGainDb: number;
  adcBits: number;
  adcEnob: number;
  adcFsMsps: number; // complex sample rate per channel
  adcFsDbm: number; // ADC full-scale input power
  adcSfdrDb: number;
  adcFomFj: number; // Walden figure of merit, fJ / conversion-step

  // Transmit
  paPsatDbm: number;
  paBackoffDb: number;
  paPaePct: number;
  txPostLossDb: number;

  // DC power
  lnaMw: number;
  psMw: number;
  rxChainMw: number;
  macPj: number; // energy per complex multiply-accumulate in the digital beamformer

  // Link / radar
  linkMode: 'comm' | 'radar';
  rangeKm: number;
  bwMHz: number;
  atmLossDb: number;
  remoteEirpDbw: number;
  remoteGtDbK: number;
  dataRateMbps: number;
  reqEbN0Db: number;
  rcsM2: number;
  pulseUs: number;
  nPulses: number;
  dutyPct: number;
  reqSnrDb: number;
  radarLossDb: number;

  // Analysis / view
  sweepPct: number; // total fractional bandwidth for frequency sweeps, %
  cutPlane: 'scan' | 'ortho' | 'custom';
  cutPhiCustom: number;
  showBandEdges: boolean;
  showCrossPol: boolean;
  showElement: boolean;
  showSubarray: boolean;
  uvRes: number;
  extendedUV: boolean;
  floorDb: number; // plot dynamic range
}

export const DEFAULT_CONFIG: ArrayConfig = {
  name: 'X-band 16×16 (analog)',
  f0GHz: 10,
  fGHz: 10,
  theta0: 30,
  phi0: 0,

  lattice: 'rect',
  dxMm: 15,
  dyMm: 15,
  sizeMode: 'count',
  nx: 16,
  ny: 16,
  apXmm: 240,
  apYmm: 240,
  shape: 'rect',

  qE: 1.2,
  qH: 1.0,
  polarization: 'V',
  port: 'A',
  xpdDb: 25,
  elementLossDb: 0.5,

  couplingOn: true,
  selfMatchDb: -20,
  couplingEdB: -22,
  couplingHdB: -20,
  decayE: 2,
  decayH: 1,
  couplingPhaseDeg: 0,
  couplingRadiusLam: 3,
  couplingComp: false,

  taperMode: 'separable',
  taperX: 'taylor',
  taperY: 'taylor',
  sllDb: 30,
  nbar: 5,
  cosN: 2,
  pedestalDb: 20,
  txTaper: false,

  architecture: 'analog',
  elemSteer: 'phase',
  psBits: 6,
  ttdLsbPs: 1,
  attLsbDb: 0.5,
  subX: 4,
  subY: 4,
  subSteer: 'ttd',
  digSteer: 'ttd',
  nBeams: 1,
  beamSpacingDeg: 5,

  ampErrDb: 0.3,
  phaseErrDeg: 3,
  failPct: 0,
  seed: 1,

  tAntK: 150,
  preLnaLossDb: 0.8,
  lnaNfDb: 1.5,
  lnaGainDb: 25,
  psLossDb: 8,
  combExcessDb: 1.5,
  rxNfDb: 10,
  rxGainDb: 30,
  adcBits: 12,
  adcEnob: 10,
  adcFsMsps: 500,
  adcFsDbm: 4,
  adcSfdrDb: 70,
  adcFomFj: 50,

  paPsatDbm: 33,
  paBackoffDb: 1,
  paPaePct: 30,
  txPostLossDb: 1,

  lnaMw: 60,
  psMw: 40,
  rxChainMw: 400,
  macPj: 2,

  linkMode: 'radar',
  rangeKm: 15,
  bwMHz: 20,
  atmLossDb: 0.5,
  remoteEirpDbw: 50,
  remoteGtDbK: 5,
  dataRateMbps: 10,
  reqEbN0Db: 6,
  rcsM2: 1,
  pulseUs: 10,
  nPulses: 16,
  dutyPct: 10,
  reqSnrDb: 13,
  radarLossDb: 4,

  sweepPct: 20,
  cutPlane: 'scan',
  cutPhiCustom: 45,
  showBandEdges: true,
  showCrossPol: false,
  showElement: false,
  showSubarray: true,
  uvRes: 181,
  extendedUV: false,
  floorDb: 50,
};

export interface Complex {
  re: Float64Array;
  im: Float64Array;
}
