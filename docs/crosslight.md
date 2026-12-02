# DPX-990MD reference and display notes

The [bench playback recording](https://www.youtube.com/watch?v=sYakCRWAKZ0) shows the startup sequence around 0:03 and a clear working spectrum around 1:57–2:05. The [Gradio gallery](https://gradio.shop/products/kenwood-dpx-990md) has two operating clips. The second makes the geometry especially clear. Lit segments form lines in a trapezoid with smaller cells toward the rear, and warm and cool traces can run through the same part of the display. The separate track and time readout stays above the animated field. The [Kenwood manual, pp. 44–45](https://manuals.jvckenwood.com/download/files/B64-1229-10.pdf#page=44) documents the five preset names, independent selection of red and white patterns, and the cycling demo. They include six independent red patterns and five white patterns.

The [straight-on close-up](https://auctions.yahoo.co.jp/jp/auction/t1221891792) guided the proportions of the narrow cyan register, the upper violet tint, and the receding field of segments. The renderer models 18 lanes by 25 rows with independent red and cyan emission. The count and pad arrangement are visual estimates. The original mapping between PCM, segments, and preset timing is undocumented. This implementation drives the named modes from the current spectrum and peak holds.

The WebView receives playback state and 32 logarithmic bands from Rust. Bands at reduced sample rates are projected into their physical range on the printed 60 Hz to 16 kHz axis. The display samples targets at 32 Hz and uses separate attack and fall-off for each color. Audio files are opened locally.

The glass envelope, substrate, readout, and phosphor pads occupy separate planes behind the curved cover. The [embedded CC0 studio photograph](../faceplate/assets/SOURCES.md) provides the angle-dependent reflections. A floating-point color buffer holds the light before lens spread and tone mapping. The glass is modeled using general [vacuum-fluorescent construction](https://www.noritake-elec.com/support/design-resources/custom-design/custom-vfd-glass). The Canvas fallback uses the same drive and readout.

F2 exposes the optional receiver view. The original [nominal mounting envelope](https://manuals.jvckenwood.com/download/files/B64-1229-10.pdf#page=60) is 178 × 100 × 155 mm. The terminal view is available by launching with `--terminal`.

## Updating the bundled renderer

The checked-in renderer contains only the Three.js exports needed by the faceplate. To reproduce it with Node.js, copy `faceplate/vendor/entry.mjs` to a scratch directory, run `npm install --save-exact three@0.187.0 esbuild@0.28.2` there, and run:

```sh
npx esbuild entry.mjs --bundle --minify --format=esm --legal-comments=eof --outfile=renderer.js
```

Copy the result to `faceplate/vendor/renderer.js` and the package's MIT license to `faceplate/vendor/THREE-LICENSE.txt`. The Rust build embeds these assets and requires no Node.js installation.
