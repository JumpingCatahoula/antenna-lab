/**
 * Definitions shown at the bottom of an input card for the selected parameter.
 * Keep each to two or three sentences: what it is, how the model uses it, typical values.
 */
export const DESCRIPTIONS: Record<string, string> = {
  // Geometry
  lattice:
    'Arrangement of element centres. Rectangular puts elements on a dx × dy grid. Triangular offsets alternate rows by dx/2, which pushes grating lobes further out and allows about 13% fewer elements for the same grating-lobe-free scan.',
  dxMm:
    'Centre-to-centre spacing between columns (along x). To avoid grating lobes when scanning to θ_max, keep dx ≤ λ/(1 + sin θ_max) at the highest frequency. λ/2 is the usual choice for wide scan.',
  dyMm:
    'Centre-to-centre spacing between rows (along y). It follows the same grating-lobe rule as dx. With a triangular lattice the effective row-to-row period is set by both dx and dy.',
  sizeMode:
    'Choose whether you specify the array by its number of columns and rows, or by its physical aperture. With aperture size, the element count is whatever fits at the chosen spacing.',
  nx: 'Number of element columns. With uniform excitation, beamwidth in the x-plane is about 0.886λ/(nx·dx) radians at broadside. Doubling nx halves the beamwidth and adds 3 dB of directivity.',
  ny: 'Number of element rows. Sets the beamwidth and the directivity contribution in the y-plane, in the same way as columns do in x.',
  apXmm: 'Physical aperture width along x. The tool fits as many columns as possible at the chosen dx.',
  apYmm: 'Physical aperture height along y. The tool fits as many rows as possible at the chosen dy.',
  shape:
    'Outline of the populated aperture. An ellipse or circle drops the corner elements of the rectangular grid. That lowers sidelobes in the diagonal planes and gives a more symmetric beam, at the cost of about 21% fewer elements.',

  // Element & polarization
  polarization:
    'Polarization of each element. Dual-linear elements have separate V and H ports. Circular polarization is formed by combining V and H feeds through a 90° hybrid. Dual polarization doubles the number of channels behind the aperture.',
  port: 'Which polarization port the patterns and budgets are computed for. Port A is V or RHCP; port B is H or LHCP.',
  qE: 'Exponent q of the element power pattern cos^q θ in the E-plane. q ≈ 1.2–1.5 is typical of a patch on a ground plane; q = 0 is isotropic over the forward hemisphere. Larger q makes the element more directive and increases scan loss.',
  qH: 'Exponent q of the element power pattern in the H-plane. Patches are usually broader in the E-plane than the H-plane. Planes between the two are blended smoothly.',
  xpdDb:
    'Cross-polar discrimination of a single element: how far its unwanted polarization sits below its co-polar response. Patches typically give 15–25 dB. This sets the floor of the array cross-polar pattern.',
  elementLossDb:
    'Ohmic and dielectric loss of the radiator and its feed line, before the first active device. It reduces gain one-for-one, and on receive it also adds noise.',

  // Mutual coupling
  couplingOn:
    'Include element-to-element coupling. Each port drive a excites neighbouring elements through the scattering matrix S. The aperture then radiates C·a with C = I + S, and each port sees an active reflection Γ = (S·a)/a that changes with scan.',
  selfMatchDb: 'Reflection coefficient of one element on its own, in isolation. −20 dB means VSWR 1.22:1. In the model this is the S11 term on the diagonal of S.',
  couplingEdB:
    'Coupling |S21| between two elements λ/2 apart along the E-field direction (collinear for dipoles, E-plane neighbours for patches). Typical values are −15 to −25 dB.',
  couplingHdB:
    'Coupling |S21| between two elements λ/2 apart across the E-field direction (side-by-side for dipoles, H-plane neighbours for patches). It is often slightly stronger than E-plane coupling for patches.',
  decayE: 'How quickly E-plane coupling falls with distance r: |S21| ∝ (λ/2r)^p. Space-wave coupling between collinear dipoles decays as about 1/r² (p = 2).',
  decayH: 'How quickly H-plane coupling falls with distance r. Side-by-side dipoles couple through the 1/r radiating field (p = 1), so this coupling reaches further than in the E-plane.',
  couplingPhaseDeg:
    'Phase of S21 between nearest neighbours, on top of the free-space propagation phase −k(r − λ/2). Shifting it moves the scan angles where the active match is worst.',
  couplingRadiusLam: 'Coupling to elements beyond this distance (in free-space wavelengths at f₀) is ignored. 2–3 λ captures nearly all of the effect for typical decay rates.',
  couplingComp:
    'Pre-distort the drive as a ≈ C⁻¹w (a 3-term series), so the aperture radiates the intended weights w. This needs full amplitude and phase control per element, for example element-level digital beamforming. It corrects the pattern, but not the active mismatch.',

  // Taper
  taperMode:
    'Separable applies independent x and y tapers multiplied together (a rectangular footprint). Radial applies one taper versus distance from the centre, which suits circular or elliptical apertures.',
  taperX: 'Amplitude taper along x, or radially in radial mode. Taylor gives controlled near-in sidelobes with good efficiency. Chebyshev gives equal-level sidelobes. Cosine and Hamming are simple fixed windows.',
  taperY: 'Amplitude taper along y (separable mode only).',
  sllDb: 'Target peak sidelobe level for Taylor and Chebyshev tapers. Lower sidelobes widen the beam and cost taper efficiency: about 0.6 dB at −30 dB Taylor and 1.2 dB at −40 dB.',
  nbar: 'Taylor n̄: the number of sidelobes held near the design level before they decay naturally. Use n̄ ≥ 3, and higher for lower sidelobe targets. Too large a value makes the edge elements rise.',
  cosN: 'Power n in the cosine-on-pedestal taper cosⁿ. Higher n gives a stronger taper, lower sidelobes and a wider beam.',
  pedestalDb: 'Amplitude of the edge elements relative to the centre for the cosine taper. A higher pedestal improves efficiency but raises the far sidelobes.',
  txTaper:
    'Whether the amplitude taper is also applied on transmit. PAs are usually run at equal drive for maximum efficiency and EIRP, so transmit is often left uniform. The taper is then used only on receive.',

  // Beamforming & digitization
  architecture:
    'Where the signal is digitized. Analog RF beamforming has one ADC behind an RF combiner. Hybrid uses analog subarrays with an ADC per subarray. Element-level digital has an ADC on every element. Later digitization saves power and data rate; earlier digitization gives multiple beams, true-time-delay steering and adaptive nulling.',
  elemSteer:
    'How each analog element is steered. Phase shifters are set for the design frequency f₀, so the beam squints at other frequencies. True-time delay (TTD) steers correctly at every frequency, at the cost of size and loss.',
  psBits: 'Phase shifter resolution. The LSB is 360°/2^B. Periodic quantization lobes appear about 6B dB below the beam, and the RMS phase error is LSB/√12. 0 means ideal, unquantized phase.',
  ttdLsbPs: 'Smallest delay step of the true-time-delay units. The resulting phase error at frequency f is 360°·f·LSB.',
  attLsbDb: 'Step size of the per-element attenuator that sets the taper. 0 means ideal, continuous amplitude control.',
  subX: 'Subarray width in elements. Each subarray is combined in analog and then digitized or time-delayed. Larger subarrays mean fewer ADCs, but more squint and narrower digital scan.',
  subY: 'Subarray height in elements.',
  subSteer: 'Steering applied between subarrays in hybrid mode. Digital TTD across subarrays removes most of the beam squint, leaving only the within-subarray phase error (seen as subarray grating lobes).',
  digSteer: 'Steering for element-level digital beamforming: a true time delay, or a phase rotation at f₀. A true time delay needs a fractional-delay filter or channelization in the digital back end.',
  nBeams: 'Number of simultaneous receive beams formed digitally. Analog beamforming supports one. It drives the digital beamformer compute and power.',
  beamSpacingDeg: 'Angular separation between simultaneous digital beams in the scan plane.',

  // Errors & failures
  ampErrDb: 'Random amplitude error per element (Gaussian, RMS in dB). Together with phase error it raises the average sidelobe floor by about σ²/(N·η).',
  phaseErrDeg: 'Random phase error per element (Gaussian, RMS in degrees). 5° RMS costs about 0.03 dB of gain but fills in deep sidelobes.',
  failPct: 'Percentage of elements turned off at random. Each failed element removes its contribution and raises the sidelobe floor.',
  seed: 'Seed of the random-number generator for errors and failures. Change it to see another statistically equivalent array.',

  // Receive chain
  tAntK: 'Noise temperature seen by the antenna: about 290 K looking at the ground, 30–60 K for a satellite terminal looking at clear sky, plus galactic and atmospheric contributions.',
  preLnaLossDb: 'Loss of the T/R switch, limiter and feed ahead of the LNA. Every dB adds directly to the system noise figure.',
  lnaNfDb: 'Noise figure of the low-noise amplifier. Together with the loss ahead of it, this dominates the system noise figure when the LNA gain is high enough.',
  lnaGainDb: 'LNA gain. It needs to be large enough that later losses (phase shifters, combiner) and the receiver noise figure add little to the cascade.',
  psLossDb: 'Insertion loss of the phase shifter and attenuator in each channel (analog and hybrid architectures).',
  combExcessDb:
    'Combiner loss beyond the ideal 10 log N split. The ideal split is not a noise penalty for coherent signals, so only the excess counts.',
  rxNfDb: 'Noise figure of the down-converting receiver behind the beamformer (or behind each element, for digital).',
  rxGainDb: 'Receiver gain before the ADC. It sets where the noise floor sits relative to the ADC full scale, and so how much the ADC degrades the noise figure.',
  adcBits: 'Nominal ADC resolution. It sets the data rate (bits × sample rate × 2 for I/Q) and the ADC power through the Walden figure of merit.',
  adcEnob: 'Effective number of bits after noise and distortion. ADC SNR = 6.02·ENOB + 1.76 dB. It sets the ADC noise contribution.',
  adcFsMsps: 'Complex (I/Q) sample rate per ADC channel. It must exceed the signal bandwidth. Data rate and ADC power scale with it.',
  adcFsDbm: 'Full-scale input power of the ADC. Combined with ENOB and sample rate, it gives the ADC equivalent noise figure: P_FS − SNR − 10 log fs + 174 dB.',
  adcSfdrDb: 'Spurious-free dynamic range of a single ADC. Combining N digital channels improves SNR by up to 10 log N, while uncorrelated spurs also average down.',
  adcFomFj: 'Walden figure of merit, in energy per conversion step. ADC power = FOM · 2^ENOB · fs. Modern converters reach about 10–50 fJ/step.',

  // Transmit
  paPsatDbm: 'Saturated output power of each element PA.',
  paBackoffDb: 'Operating point below saturation. 0 dB suits constant-envelope radar pulses. Modulated communication signals need several dB of back-off for linearity, which costs efficiency.',
  paPaePct: 'Power-added efficiency of the PA at the operating point. It dominates the transmit DC power and the heat that has to be removed.',
  txPostLossDb: 'Loss between the PA output and the radiator (T/R switch, circulator, lines).',

  // DC power
  lnaMw: 'DC power of each LNA.',
  psMw: 'DC power of the per-element beamformer core chip (phase shifter, attenuator, control logic).',
  rxChainMw: 'DC power of each receiver channel (mixer, LO distribution, IF amplifiers), excluding the ADC.',
  macPj: 'Energy per complex multiply-accumulate in the digital beamformer. Beamforming power = channels × beams × sample rate × energy.',

  // Link
  linkMode: 'Budget type. Communication is a one-way link to a remote terminal, with C/N and Eb/N₀ margin. Radar is a two-way detection budget against a target with a given RCS.',
  rangeKm: 'Distance to the remote terminal or target. Free-space loss grows as 20 log R for a one-way link; radar return falls as 40 log R.',
  bwMHz: 'Receiver noise bandwidth. Noise power = kT_sys·B.',
  atmLossDb: 'Extra propagation loss from the atmosphere, rain, polarization mismatch and pointing.',
  remoteEirpDbw: 'EIRP of the far-end terminal, used for the receive (downlink) budget.',
  remoteGtDbK: 'G/T of the far-end terminal, used for the transmit (uplink) budget.',
  dataRateMbps: 'Information rate. Eb/N₀ = C/N₀ − 10 log R_b.',
  reqEbN0Db: 'Eb/N₀ needed for the target error rate with the chosen modulation and coding. The link margin is achieved minus required.',
  rcsM2: 'Radar cross-section of the target. A small drone is about 0.01 m², a person about 1 m², a car about 10–100 m².',
  pulseUs: 'Transmit pulse width. The energy on target scales with pulse width, so longer pulses or pulse compression increase SNR.',
  nPulses: 'Number of pulses integrated coherently. SNR improves by 10 log N.',
  dutyPct: 'Fraction of time spent transmitting. It sets the average RF power and the PA DC power.',
  reqSnrDb: 'SNR required for detection at the desired probability of detection and false-alarm rate (about 13 dB for Pd = 0.9, Pfa = 10⁻⁶ on a single pulse).',
  radarLossDb: 'Combined radar losses: processing, straddle, beam-shape and other system losses.',

  // View controls inside the tabs
  cutPlane: 'Which cut through the pattern to plot: the scan plane through the beam, the orthogonal plane through the beam, the principal xz (φ = 0°) or yz (φ = 90°) planes, the diagonal, or a custom φ.',
  cutPhiCustom: 'Azimuth φ of the custom cut plane; the cut runs from θ = −90° to +90° through broadside.',
  showBandEdges: 'Overlay the pattern at the lowest and highest frequency of the swept band (± half the band around f). With phase shifters this shows the beam squinting.',
  showCrossPol: 'Overlay the cross-polarized pattern (Ludwig-3), set by the element XPD and by the circular-polarization hybrid.',
  showElement: 'Overlay the element pattern, normalized to the beam peak. The array pattern can never exceed this envelope, which is why gain falls as you scan.',
  showSubarray: 'Overlay the subarray pattern (hybrid architecture). Subarray grating lobes and squint are bounded by this envelope.',
  floorDb: 'Dynamic range shown below the peak. A larger range reveals the far sidelobes and quantization lobes.',
  uvRes: 'Number of grid points per axis in the u-v map. Finer grids resolve narrow beams and sidelobes, but take longer.',
  extendedUV: 'Extend the u-v map beyond the unit circle into invisible space. Grating lobes sit there until scanning moves them into the visible region.',
  sweepPct: 'Total width of the frequency sweep, as a percentage of f₀, used for band-edge overlays and the wideband analysis.',
};
