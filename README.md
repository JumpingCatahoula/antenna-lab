# Antenna Lab

A browser-based phased-array analysis tool. Define an array (lattice, size, polarization, taper, where digitization happens, how it is steered), set system parameters (PA power, noise figures, ADCs, link or radar scenario) and explore beam shapes, patterns across frequency and scan angle, and system-level trade-offs.

## Run

```powershell
npm install
npm run dev        # http://localhost:5183
npm test           # engine unit tests (physics checks)
npm run build      # static site in dist/
```

## What's in it

| Tab | Shows |
|---|---|
| Layout | Element positions coloured by amplitude, commanded phase, or subarray; failed elements; array summary |
| Hardware 3-D | Exploded physical model: radiating board and patches with polarization feeds, per-element core chips, receivers/ADCs at the point of digitization, digital beamformer, and the beam direction |
| Pattern cuts | Scan-plane, orthogonal-through-beam or custom-φ cuts in dBi; band-edge overlays (squint), cross-pol, extra digital beams, element and subarray envelopes |
| u-v map | Directivity in direction-cosine space; optional invisible space (|u|,|v| ≤ 2) with grating-lobe circles; click to steer |
| 3-D pattern | Directivity surface over the hemisphere |
| Scan performance | Directivity, realized gain (incl. active mismatch), HPBW and peak sidelobe vs scan angle, with grating-lobe regions shaded |
| Active element | Embedded (active) element patterns of centre, edge and corner elements vs the isolated element; active reflection and mismatch loss vs scan in three planes |
| Wideband / squint | Beam pointing and loss vs frequency for analog phase shifters, analog TTD, hybrid subarrays and element-level digital; instantaneous bandwidth |
| System & link | Analog vs hybrid vs digital comparison (NF, G/T, ADC count, data rate, beams, dynamic range, DC power), receive cascade, transmit EIRP, link or radar budget |

Configurations persist in the browser; use **Export/Import** for JSON files and **Presets** for examples.

## Model and assumptions

- **Pattern:** E(θ,φ) = element(θ,φ) · AF(u,v), AF = Σ wₙ exp(jk(xₙu + yₙv)). Elements sit on rows with constant spacing, so sums use a Horner recurrence per row; u-v grids factor into row terms (O(N·Nu + rows·Nu·Nv)).
- **Directivity** is absolute: 4π|E|² / ∫|E|² dΩ over the forward hemisphere (ground plane, no back radiation). The 1/cos θ rim singularity of the u-v integral is averaged analytically per sub-cell. Gain = directivity − radiator loss.
- **Mutual coupling** (optional, on by default): first-order scattering-matrix model. |S21| between elements is set at λ/2 in the E-plane and H-plane and falls off as (λ/2r)^p with propagation phase e^{−jk(r−λ/2)} (plus an optional offset), truncated at a radius; S11 is the isolated element match. For port drive a the radiating weights are C·a with C = I + S (Steyskal & Herd), so every pattern, directivity and sweep includes coupling. Active reflection Γ_m = (S·a)_m / a_m gives the active VSWR and mismatch efficiency η = 1 − Σ|b|²/Σ|a|², which reduce realized gain, G/T and EIRP. Embedded element patterns excite one port with the others terminated (one column of C); their gain is the pattern's directivity × embedded efficiency 1 − |S11|² − Σ|S_n1|², which keeps them energy-consistent. Optional digital pre-compensation drives a ≈ C⁻¹w (3-term Neumann series). Not modelled: surface waves / scan blindness, cross-polar coupling between orthogonal ports.
- **Element:** power pattern cos^q θ, with q blended between E- and H-plane exponents by azimuth. Linear ports have a fixed XPD; circular ports are V+H through an ideal 90° hybrid, so CP cross-pol grows off boresight where E- and H-plane patterns differ (Ludwig-3).
- **Tapers:** Taylor n̄ (sampled line source), Dolph-Chebyshev (exact discrete weights), cosineⁿ on a pedestal, Hamming; separable x·y or radial.
- **Steering:** phase shifters are set at f₀ and are flat over frequency (B-bit quantized → squint and quantization lobes); TTD delays scale with frequency (optional LSB). Hybrid: analog control inside each subarray relative to its phase centre, digital TTD or phase across subarrays. Element-level digital: ideal TTD or narrowband phase.
- **Errors:** seeded Gaussian amplitude (dB) and phase errors, and a random set of failed elements, fixed per element so they do not change with steering.
- **Receive chain:** Friis cascade per element channel. An N:1 combiner adds signals in voltage and uncorrelated noise in power, so it contributes only its excess loss; array gain is in the antenna directivity. The ADC is a noise stage with NF = P_FS − (6.02·ENOB + 1.76) − 10 log fs + 174. G/T = D − 10 log(T_ant + T_e).
- **Transmit:** EIRP = Pₑ·Σaₙ² · losses · D(θ₀), uniform drive unless the taper is applied on transmit.
- **DC power:** PAs at Pout/PAE (× duty cycle for radar), fixed LNA / core-chip / receiver power, ADCs by the Walden FOM (2 converters per I/Q channel), digital beamformer at one complex MAC per channel per sample per beam.
- **Dynamic range gain** of 10 log(N_ADC) assumes ADC noise and spurs are uncorrelated across converters.

## Code layout

- `src/engine/` – pure TypeScript physics (geometry, taper, element, beamformer, pattern, metrics, rfchain, power, link, analysis). No DOM; unit-tested in `tests/engine/`.
- `src/worker/` – runs `analyze()` off the main thread; the UI keeps only the latest request.
- `src/ui/` – schema-driven input cards (draggable, collapsible, double-width; layout saved in localStorage; each parameter has a definition in `descriptions.ts` shown at the bottom of its card); click any readout, table row, chart title or control elsewhere for its definition (`glossary.ts`, `describe.ts`), store (localStorage), presets, Plotly helpers and one module per tab.
