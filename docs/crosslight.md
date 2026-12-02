# DPX-990MD reference and display notes

The [bench playback recording](https://www.youtube.com/watch?v=sYakCRWAKZ0) shows the startup sequence around 0:03 and a clear working spectrum around 1:57–2:05. The [Gradio gallery](https://gradio.shop/products/kenwood-dpx-990md) has two operating clips. The second makes the geometry especially clear. Lit segments form lines in a trapezoid with smaller cells toward the rear, and warm and cool traces can run through the same part of the display. The separate track and time readout stays above the animated field. The [Kenwood manual, pp. 44–45](https://manuals.jvckenwood.com/download/files/B64-1229-10.pdf#page=44) documents the five preset names, independent selection of red and white patterns, and the cycling demo. They include six independent red patterns and five white patterns.

On two operating units the cyan trace can fill consecutive treads. Short angled ends point inward on either side of the centre line. The model uses 18 lanes and 32 rows. The row count, glass dimensions and allocation of overlapping colour traces are estimates. The photographs also guided the fine serif matrix used for the track and clock and the fixed markings around the scope. [Bench close-up](https://auctions.yahoo.co.jp/jp/auction/t1221891792) · [Installed receiver](https://minkara.carview.co.jp/userid/2974805/car/2584846/11643515/parts.aspx)

The WebView receives playback state and 32 logarithmic bands from Rust. Bands at reduced sample rates are projected into their physical range on the printed 60 Hz to 16 kHz axis. The display samples targets at 32 Hz and uses separate attack and fall-off for each color. Audio files are opened locally.

Kenwood specifies separate 13-step dimmers for the analyzer and characters. Both default to step 4 with headlights on and step 13 with headlights off. The software uses a linear drive between steps. Absolute brightness, spectral output and light scatter are estimates. Perceived brightness also depends on the monitor and room. [Kenwood manual, p. 15](https://manuals.jvckenwood.com/download/files/B64-1229-10.pdf#page=15)

The glass envelope, substrate, readout and phosphor pads occupy separate planes behind the curved cover. In the dark, incident light reveals faint traces of the inactive electrodes. Each active pad illuminates its neighbours through the glass. On the floating-point render path a normalized scatter filter redistributes a small fraction of that light before conversion to SDR. Entering bench or receiver view loads the studio environment. The 2D fallback uses the same drive, readout and dimmer settings, with cached electrode shapes for local glow. [Glass construction](https://www.noritake-elec.com/support/design-resources/custom-design/custom-vfd-glass) · [Studio photograph](../faceplate/assets/SOURCES.md)

F2 exposes the optional receiver view. The original [nominal mounting envelope](https://manuals.jvckenwood.com/download/files/B64-1229-10.pdf#page=60) is 178 × 100 × 155 mm. The terminal view is available by launching with `--terminal`.

## Editable Cycles reference

Open [Crosslight.blend](../reference/Crosslight.blend) in Blender 4.5 LTS or later. The opening scene contains the full display. Its 192-frame timeline plays an eight-second passage from the original Midnight Carrier demo at 24 fps. The electrode drive, clock masks and audio are packed into the file. Press F12 to render the current frame. In the scene selector, **02 · Isolated phosphor study** opens a closer view of one red electrode, one cyan electrode and their unpowered neighbours. The material's **Headlight drive** value controls excitation.

Both scenes use modeled millimetres, a ceramic substrate, folded emitting faces, a glass envelope and a separate absorbing front window. For the comparison, we subtracted a lights-off frame from each isolated-emitter render, converted sRGB to linear light and sampled a line across the middle of the broad face. We averaged the finer Cycles samples over the live renderer's pixel footprint. At step 4, the vertical width at half intensity was 0.64 model mm for both Cycles emitters. It was 0.63 mm for cyan and 0.62 mm for red in the live WebGL view, up from about 0.37–0.38 mm. This checks the player against the optical model. The photographs supply geometry and relative colour cues. Absolute night brightness would require a physical receiver and a calibrated display.

## Updating the bundled renderer

The checked-in renderer contains only the Three.js exports needed by the faceplate. To reproduce it with Node.js, copy `faceplate/vendor/entry.mjs` to a scratch directory, run `npm install --save-exact three@0.187.0 esbuild@0.28.2` there, and run:

```sh
npx esbuild entry.mjs --bundle --minify --format=esm --legal-comments=eof --outfile=renderer.js
```

Copy the result to `faceplate/vendor/renderer.js` and the package's MIT license to `faceplate/vendor/THREE-LICENSE.txt`. The Rust build embeds these assets and requires no Node.js installation.
