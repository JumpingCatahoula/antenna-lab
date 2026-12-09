/**
 * Definitions for read-only labels: metric cards, stat lists, table rows and headers,
 * chart and section titles, and inline view controls. A string matches the label text
 * exactly; a RegExp is tested against it. The first match wins.
 */
export const GLOSSARY: [string | RegExp, string][] = [
  // ---------- operating point ----------
  ['Design f₀', 'Frequency at which the phase shifters are set and the array is designed. Lengths shown in λ₀ use this frequency. Phase-shifter steering is exact only here; away from f₀ the beam squints.'],
  [/^Frequency f/, 'Frequency being analysed. Changing f with f₀ fixed shows wideband effects: beam squint with phase shifters, beamwidth scaling and grating lobes appearing at the top of the band. "= f₀" sets f back to the design frequency.'],
  ['Scan θ₀', 'Commanded beam direction, measured from broadside (the array normal). Gain drops roughly as the element pattern, cos^q θ₀, and the beam broadens as 1/cos θ₀.'],
  ['Scan plane φ₀', 'Azimuth of the plane in which the beam is scanned: 0° scans along x and 90° along y. Together with θ₀ this gives the steering direction u₀ = sin θ₀ cos φ₀, v₀ = sin θ₀ sin φ₀.'],
  [/Sweep θ₀/, 'Animate the scan angle from broadside to 60° and back so you can watch the pattern, sidelobes and grating lobes evolve.'],
  ['= f₀', 'Set the analysis frequency equal to the design frequency.'],

  ['Compute time', 'Time the background worker took for the latest analysis. Large arrays, fine u-v grids and the scan and wideband sweeps take longest; the controls stay live meanwhile.'],

  // ---------- tabs ----------
  ['Tab: Layout', 'Where every element sits on the aperture and how it is driven. Colour shows amplitude, commanded phase, subarray or active |Γ|, alongside the key geometry figures. Start here to check the lattice, taper and subarray partition.'],
  ['Tab: Hardware 3-D', 'An exploded 3-D model of the physical stack: radiating patches, feeds, beamformer chips, ADCs and the digital beamformer, with the beam direction. It shows where the signal is digitized for the chosen architecture.'],
  ['Tab: Pattern cuts', 'Directivity versus angle along one plane through the pattern. Overlay band edges (squint), cross-pol, the element and subarray patterns, and simultaneous beams; read off peak, beamwidth and sidelobes.'],
  ['Tab: u-v map', 'The whole forward hemisphere in direction-cosine space (u, v) as a heat map. Grating lobes, quantization lobes and the visible-region circle are easy to see here. Click anywhere to steer the beam there.'],
  ['Tab: 3-D pattern', 'The full radiation pattern as a 3-D surface. Its radius is directivity in dB above the display floor. Good for an intuitive view of the beam and its sidelobe structure.'],
  ['Tab: Scan performance', 'How the array behaves as it steers: directivity and realized gain, beamwidth and peak sidelobe versus scan angle in the φ₀ plane, with grating-lobe regions shaded.'],
  ['Tab: Active element', 'Effects of mutual coupling: embedded patterns of centre, edge and corner elements against the isolated element, plus active reflection and mismatch loss versus scan.'],
  ['Tab: Wideband / squint', 'Behaviour across frequency at a fixed scan: beam pointing and loss in the intended direction for phase-shifter, true-time-delay, hybrid and element-digital steering, and the resulting instantaneous bandwidth.'],
  ['Tab: System & link', 'System-level figures: the architecture comparison (noise, dynamic range, data rate, beams, DC power), transmit and receive budgets, the noise cascade, and the communication or radar link budget.'],

  // ---------- headline metrics ----------
  ['Directivity @ θ₀', 'Directivity in the commanded direction, from numerical integration of the full pattern, including element pattern, taper, quantization and errors. Realized gain also subtracts radiator loss and, with coupling on, the active mismatch loss.'],
  ['Beamwidth', 'Half-power (−3 dB) beamwidth of the main beam: first in the scan plane, then in the orthogonal plane through the beam. Scanning broadens the scan-plane beamwidth by about 1/cos θ₀.'],
  ['Peak sidelobe', 'Highest sidelobe relative to the main-beam peak, outside the main lobe (beyond the first nulls). Taper, quantization, errors and grating lobes all show up here.'],
  ['Pointing', 'Actual angle of the beam peak in the scan plane. The error against θ₀ comes from phase-shifter squint when f ≠ f₀, from quantization, and from the element pattern pulling the peak toward broadside.'],
  ['Active match', 'Worst active VSWR over all elements at this scan, with the array mismatch loss 10 log(1 − Σ|b|²/Σ|a|²). Coupled power from neighbours makes each port\'s match depend on the scan angle.'],
  ['G/T', 'Receive figure of merit: antenna gain over system noise temperature, G/T = G − 10 log(T_ant + T_e). Higher is better. It sets the C/N₀ of any received signal.'],
  ['EIRP', 'Effective isotropic radiated power: total radiated power × transmit directivity. Because N PAs combine coherently, EIRP grows as N² (power × gain).'],
  ['Elements', 'Number of radiating elements (one per lattice site inside the aperture outline), with the element spacing in wavelengths at the analysis frequency.'],

  // ---------- layout / hardware stats ----------
  ['Array summary', 'Key geometry figures for the current array at the analysis frequency.'],
  ['Hardware summary', 'What the 3-D model shows: architecture, element count, aperture, ports per element and the number of ADC channels.'],
  ['Lattice', 'Number of columns × rows and the lattice type.'],
  ['Aperture (λ at f)', 'Aperture size in wavelengths at the analysis frequency. Beamwidth ≈ 51°/L(λ) for a uniform aperture, so this sets the resolution.'],
  ['Aperture', 'Physical extent of the populated aperture (outermost element centres plus half a spacing on each side).'],
  ['Spacing at f', 'Element spacing in wavelengths at the analysis frequency. Above λ/(1 + sin θ₀) a grating lobe enters visible space.'],
  ['Subarrays', 'Number and size of the analog subarrays in hybrid architectures; each one gets its own ADC or TTD channel.'],
  ['Taper efficiency', 'Gain lost to the amplitude taper relative to uniform illumination: η = |Σa|²/(N Σa²). It is the price paid for low sidelobes.'],
  ['Grating-lobe-free scan', 'Largest scan angle before a grating lobe enters visible space, in the scan plane φ₀ and the orthogonal plane. It is computed from the reciprocal lattice at the analysis frequency.'],
  ['Architecture', 'Where the signal is digitized: analog RF beamformer, hybrid analog subarrays with digital combining, or element-level digital.'],
  ['Patch (drawn)', 'Size of the patch drawn in the 3-D view (a fixed fraction of the pitch). It is for illustration only; the radiation model uses the cos^q element pattern.'],
  ['Ports per element', 'RF ports behind each radiator. Dual polarization doubles the channel count. Circular polarization uses two feeds combined in a 90° hybrid.'],
  ['ADC channels', 'Number of analog-to-digital converter channels (I/Q pairs): 1 for analog, one per subarray for hybrid, one per element for digital, per polarization port.'],
  ['Colour elements by', 'Choose what the element colours show: commanded amplitude, commanded phase, subarray membership, or active reflection |Γ| with mutual coupling on.'],
  ['Colour patches by', 'Colour the drawn patches by plain copper, by excitation amplitude, or by subarray membership.'],
  ['Explode layers', 'Pull the radiator, feed, beamformer chip and digitization layers apart vertically, so you can see where the signal path is digitized.'],
  ['Reset view', 'Return the 3-D camera to its default viewpoint.'],

  // ---------- pattern-cut readouts ----------
  ['Peak', 'Maximum directivity in this cut and the angle where it occurs.'],
  ['HPBW', 'Half-power beamwidth: angular width between the −3 dB points of the main beam in this cut.'],
  ['Main lobe (first minima)', 'Angular extent of the main lobe between the first nulls (or minima) on either side. Sidelobe levels are measured outside this range.'],

  // ---------- architecture comparison ----------
  [/^Analog RF/, 'One analog RF beamformer combines all elements before a single receiver and ADC. It is lowest in power and data rate, but gives one beam at a time and squint with phase shifters.'],
  [/^Hybrid subarray/, 'Elements are combined in analog within each subarray, then each subarray is digitized and combined digitally. It balances power against multi-beam and wideband capability.'],
  [/^Element digital/, 'Every element has its own receiver and ADC, and beams are formed in software. It is the most flexible (many beams, TTD steering, nulling) and the highest in power and data rate.'],
  ['System noise figure', 'Noise figure of the full receive cascade from the radiator to the ADC, using Friis\' formula. Losses ahead of the LNA add directly.'],
  ['T_sys (T_ant + T_e)', 'System noise temperature: antenna temperature plus the receiver\'s equivalent noise temperature T_e = 290(F − 1).'],
  ['ADC channels (I/Q pairs)', 'Number of complex ADC channels needed by each architecture, including both polarization ports when dual-polarized.'],
  ['Raw ADC data rate', 'Total digitized data rate: channels × complex sample rate × bits × 2 (I and Q). It drives the digital back-end and interconnect.'],
  ['Simultaneous beams', 'How many independent beams can be formed at once. Analog gives one per RF port. Digital gives as many as the beamformer compute allows; hybrid beams must stay within the subarray beamwidth.'],
  ['Channel dynamic range', 'Dynamic range of a single receive channel, from its noise floor to ADC full scale.'],
  ['Beamformed DR / SFDR gain', 'Improvement in dynamic range from coherently combining channels whose ADC noise and spurs are uncorrelated: up to 10 log N_ADC.'],
  ['Receive DC power', 'DC power of the receive electronics: LNAs, core chips, receivers, ADCs and the digital beamformer.'],
  ['Transmit DC power (PAs)', 'DC power drawn by the power amplifiers at the set output, PAE and duty cycle.'],

  // ---------- transmit budget ----------
  ['PA output per element', 'RF power from each element PA: saturated power minus back-off.'],
  ['Total PA output', 'Sum of all PA outputs, weighted by the transmit amplitude taper.'],
  ['Radiated power (after losses)', 'Total PA output minus post-PA and radiator losses, and minus active mismatch when coupling is on.'],
  [/^Transmit directivity/, 'Directivity of the transmit beam in the scan direction. It is uniform unless the taper is applied on transmit.'],
  ['Active mismatch (coupling)', 'Power reflected back toward the PAs because of mutual coupling at this scan angle (a loss, in dB).'],

  // ---------- receive cascade ----------
  ['Stage', 'Block in the receive chain, in signal order from the radiator to the ADC.'],
  ['Gain', 'Gain of this stage alone (negative for a lossy stage).'],
  ['NF', 'Noise figure of this stage alone. A passive loss of L dB has NF = L dB.'],
  ['Cum. gain', 'Total gain from the antenna port to the output of this stage.'],
  ['Cum. NF', 'Cascaded noise figure up to and including this stage (Friis). It shows where the noise budget is spent.'],
  ['Radiator loss', 'Ohmic and dielectric loss of the radiating element and its feed.'],
  ['T/R switch / limiter', 'Loss of the transmit/receive switch and receiver-protection limiter ahead of the LNA.'],
  ['LNA', 'Low-noise amplifier: the first gain stage, which sets most of the system noise figure.'],
  [/^(TTD|Phase shifter) \+ attenuator$/, 'Per-element steering and amplitude control, after the LNA. Its loss matters less when the LNA gain is high.'],
  [/combiner \(excess\)$/, 'Analog combiner loss beyond the ideal 10 log N split. The ideal split costs no signal-to-noise for coherent signals, so only the excess appears in the cascade.'],
  ['Receiver / downconverter', 'Mixer, LO and IF amplification that bring the signal to the ADC input level.'],
  ['ADC', 'Analog-to-digital converter, treated as a noise stage. Its equivalent noise figure comes from its full scale, ENOB and sample rate.'],

  // ---------- link budgets ----------
  [/: transmit EIRP$/, 'EIRP of the transmitting end of this link direction.'],
  ['Transmit EIRP', 'EIRP of the array\'s transmit beam.'],
  ['Free-space path loss', 'Spreading loss (4πR/λ)². It grows by 6 dB for every doubling of range or frequency.'],
  ['Atmospheric / misc. loss', 'Atmospheric absorption, rain, polarization mismatch and pointing losses, lumped together.'],
  ['Receive G/T', 'G/T of the receiving end of this link direction.'],
  ['Boltzmann (−k)', 'Boltzmann\'s constant in dB: −228.6 dBW/K/Hz. It converts G/T into C/N₀.'],
  ['C/N₀', 'Carrier-to-noise density ratio: EIRP − path loss + G/T − k. Bandwidth-independent.'],
  ['C/N in bandwidth', 'Carrier-to-noise ratio in the signal bandwidth: C/N₀ − 10 log B.'],
  ['Eb/N₀', 'Energy per bit over noise density: C/N₀ − 10 log R_b. Compare it with the modulation and coding requirement.'],
  ['Margin over required Eb/N₀', 'Achieved Eb/N₀ minus required. Positive means the link closes; 3 dB or more is a common design margin.'],
  ['Receive directivity', 'Directivity of the receive beam, including active mismatch when coupling is on.'],
  ['λ²σ/(4π)³', 'Radar equation constant term: wavelength squared times target RCS over (4π)³.'],
  ['1/R⁴', 'Two-way spreading loss of a radar return: 40 log R.'],
  ['−kT_sys', 'Receiver noise spectral density, from the system noise temperature.'],
  ['Pulse width τ', 'Energy per pulse scales with pulse width (or with the compressed-pulse energy).'],
  [/^Coherent integration/, 'SNR gain from coherently integrating N pulses: 10 log N.'],
  ['Radar losses', 'Processing, straddle, beam-shape and system losses.'],
  ['Single-target SNR', 'Signal-to-noise ratio of the target after integration.'],
  ['Margin over required SNR', 'Achieved SNR minus the SNR required for the specified detection performance.'],
  ['Detection range at required SNR', 'Range at which the SNR falls to the required value (it scales as R⁴).'],

  // ---------- wideband table ----------
  ['IBW', 'Instantaneous bandwidth: the fraction of the swept band over which loss in the intended direction stays within 1 dB of an ideal TTD array. "≥" means the whole sweep qualifies.'],
  ['IBW (MHz)', 'Instantaneous bandwidth in MHz at f₀.'],
  ['Pointing at band edges', 'Beam peak angle at the lowest and highest swept frequency. A spread means squint.'],
  [/^Analog · phase shifters/, 'Analog beamformer with phase shifters set at f₀. The beam squints as sin θ = (f₀/f) sin θ₀.'],
  [/^Analog · true time delay/, 'Analog beamformer with true-time-delay units: no squint, limited only by delay quantization.'],
  [/^Hybrid \d+×\d+ subarrays/, 'Phase shifters inside each subarray, with time delay applied between subarrays. Squint is limited to the subarray pattern.'],

  // ---------- chart and section titles ----------
  [/^Radiation pattern/, 'Directivity versus angle along one cut through the pattern. It can overlay band edges, cross-pol, the element pattern, the subarray pattern and simultaneous beams. The dotted line marks θ₀.'],
  ['Physical array (exploded view)', 'Schematic 3-D model of the hardware stack: radiators, feeds, beamformer chips, ADCs and the digital beamformer, with the beam direction.'],
  ['Element layout & excitation', 'Element positions on the aperture, coloured by the chosen quantity. Failed elements are marked, and the aperture outline is dotted.'],
  [/^3-D directivity pattern/, 'Full-hemisphere pattern as a 3-D surface whose radius is directivity in dB above the display floor.'],
  ['Pattern in direction-cosine space', 'Pattern over (u, v) = (sin θ cos φ, sin θ sin φ). The unit circle is visible space. Grating lobes appear at reciprocal-lattice offsets from the beam. Click to steer.'],
  ['Directivity & realized gain vs scan angle', 'Directivity versus scan angle in the φ₀ plane, compared with the element-pattern limit. With coupling on, realized gain also includes the active mismatch.'],
  ['Beamwidth vs scan angle', 'Half-power beamwidth in the scan plane as the beam is steered. It roughly follows 1/cos θ₀.'],
  ['Peak sidelobe vs scan angle', 'Peak sidelobe level as the beam scans. Grating-lobe regions are shaded.'],
  ['Beam pointing vs frequency', 'Beam peak angle across the band for each architecture, showing squint from phase-shifter steering.'],
  ['Loss in the intended direction vs frequency', 'Directivity loss at θ₀ relative to an ideal TTD array, across the band. It sets the instantaneous bandwidth.'],
  ['DC power by architecture (receive)', 'Receive DC power broken down by component for each architecture, for the same aperture.'],
  [/^Embedded element gain/, 'Gain of a single element excited in place with all others terminated. Coupled currents on neighbours reshape it, so the pattern differs at the centre, edge and corner.'],
  ['Active reflection vs scan — centre element', 'Reflection coefficient seen at an element\'s port when the whole array is driven to scan, Γ = (S·a)/a. Solid lines are the centre element; dotted lines are the worst element.'],
  ['Array mismatch loss vs scan', 'Fraction of incident power reflected by the whole array as it scans: −10 log(1 − Σ|b|²/Σ|a|²).'],
  [/^Where to digitize/, 'The same aperture with three digitization choices, side by side: noise, dynamic range, data rate, beams and DC power.'],
  ['Transmit', 'Transmit chain from PA output to EIRP.'],
  [/^Receive cascade/, 'Stage-by-stage gain and noise figure of the current architecture\'s receive chain.'],
  ['Receive link (remote → array)', 'One-way link budget from the remote terminal to this array.'],
  ['Transmit link (array → remote)', 'One-way link budget from this array to the remote terminal.'],
  ['Radar range equation', 'Monostatic radar budget giving SNR on the target and detection range.'],
  [/^Instantaneous bandwidth/, 'Bandwidth over which each architecture stays within 1 dB of an ideal TTD array at the current scan.'],
];

export function lookupGlossary(label: string): string | undefined {
  const t = label.replace(/\s+/g, ' ').trim();
  for (const [m, d] of GLOSSARY) if (typeof m === 'string' ? m === t : m.test(t)) return d;
  return undefined;
}
