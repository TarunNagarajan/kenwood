# DPX-990MD reference and display notes

The [bench playback recording](https://www.youtube.com/watch?v=sYakCRWAKZ0) shows the startup sequence around 0:03 and a clear working spectrum around 1:57–2:05. The [Gradio gallery](https://gradio.shop/products/kenwood-dpx-990md) has two operating clips. The second makes the geometry especially clear. Lit segments form lines in a trapezoid with smaller cells toward the rear, and warm and cool traces can run through the same part of the display. The separate track and time readout stays above the animated field. The [Kenwood manual, pp. 44–45](https://www.kenwood.com/jp/cs/imdl/data/B64-1229-10.pdf#page=44) documents the five preset names, independent selection of red and white patterns, and the cycling demo.

The desktop faceplate models the DPX-990MD housing, brushed finish, tinted lens, hinged upper door, and media bay in three dimensions. The case uses the manual’s nominal [178 × 100 × 155 mm mounting envelope](https://www.kenwood.com/jp/cs/imdl/data/B64-1229-10.pdf#page=60). Detail placement comes from visible proportions in the reference photos and recordings. The [straight-on close-up](https://auctions.yahoo.co.jp/jp/auction/t1221891792) and the [Up Garage bench photo](https://www.upgarage.com/ec/item/21877931/) were used to check the fascia outline, the eject rocker, and the relative size of the fluorescent window. Its spectrum modes interpret the visible movement by combining 32 analyzed bands with two independent intensity fields on a 24 × 15 perspective grid. The original mapping between PCM, segments, and each preset's timing is undocumented. The mode names refer to that hardware, and the motion here is implemented from scratch.

The Windows WebView loads embedded HTML, CSS, and JavaScript from an app protocol. The same Rust player drives terminal and desktop transport. The WebView receives play state and band levels from Rust. It sends commands for playback, file dialogs, and queue selection. Audio files are opened by Rust and never leave the device. Three.js draws the enclosure with physically based materials and shadow maps. The [embedded CC0 photographs](../faceplate/assets/SOURCES.md) provide the environment illumination, wood surface, and concrete backdrop. An indexed curved optical cover reflects the overhead strips. Behind it, the color filter, dot matrix readout, and emissive grid occupy separate surfaces. The camera pass accumulates phosphor light in a floating-point buffer before applying lens spread, depth of field focused on the display, exposure, and tone mapping. A flat Canvas faceplate uses the same grid if WebGL is unavailable, and the Rust terminal view remains available as a separate launch mode.

## Updating the bundled renderer

The checked-in renderer contains only the Three.js exports needed by the faceplate. To reproduce it with Node.js, copy `faceplate/vendor/entry.mjs` to a scratch directory, run `npm install --save-exact three@0.187.0 esbuild@0.28.2` there, and run:

```sh
npx esbuild entry.mjs --bundle --minify --format=esm --legal-comments=eof --outfile=renderer.js
```

Copy the result to `faceplate/vendor/renderer.js` and the package's MIT license to `faceplate/vendor/THREE-LICENSE.txt`. The Rust build embeds these assets and requires no Node.js installation.
