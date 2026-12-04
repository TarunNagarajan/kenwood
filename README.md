# Kenwood Crosslight Receiver

A Windows music player inspired by the Kenwood DPX-990MD display as seen in a dark cabin. Independent red and cyan layers move with the audio beneath a dot-matrix track number and clock.

![Kenwood Crosslight screen displaying the built-in demo](docs/crosslight-screen.png)

## How the display gets its look

- **Reference photos and footage.** Images of working receivers guided the taper of the spectrum grid, the short angled ends on the bars, and the shape of the track and clock characters.
- **Layered glass and phosphor.** The glowing pads, dark backing, transparent envelope, and smoked front window sit at different depths. The glass tints the light, and unlit pads are faintly visible in the dark.
- **Light scatter and highlight roll-off.** The renderer spreads a small fraction of each bright stroke into its surroundings to create a soft halo. It also eases the brightest strokes toward the monitor’s limit so their edges stay visible.
- **Independent red and cyan response.** Each color has its own pattern and rise and fall speeds. The two traces can weave through the same part of the screen and fade at different rates as the music changes.
- **Night presets and dimmers.** Cabin brings the cyan toward aqua and darkens the glass. Unlit road lowers the overall light and softens the edges a little more. Reference shows the base render. The analyzer and characters have separate brightness controls.
- **Blender Cycles light study.** A close-up of one red and one cyan pad helped tune how wide the lit strokes appear in the live player. The editable file also includes the full animated display. [Blender reference](reference/Crosslight.blend)

The colors and brightness are visual estimates. The look varies with the monitor and room lighting. [Reference footage and renderer notes](docs/crosslight.md)

## Run

Open the Windows executable or run `cargo run --release --locked`. The app opens on the glass at the headlight-on setting. Press **F11** for fullscreen. In night screen view, **G** or the preset button cycles Cabin, Unlit road and Reference. Cabin brings the cool strokes toward aqua and lets unlit glass recede. Unlit road reduces the red bank and overall light further. Reference shows the original optical rendering. The player remembers your choice. **N** switches to bench lighting. **D** steps the analyzer brightness down and **Shift+D** steps the characters down. Each control wraps from step 1 to 13. Changing a preset or color pattern briefly shows its name on the glass before the track and clock return. The two lighting modes remember their own levels while the player is open. Drag the screen to change the viewing angle and scroll to zoom.

Drop audio files or an album folder onto the window, or use **Open**. The desktop view uses Microsoft Edge WebView2 and includes the renderer and three synthesized demo tracks. **F2** switches to the receiver view, which also has a hinged media door and load controls.

You can also pass files or directories directly.

```powershell
cargo run --release --locked -- "D:\Music\Album" "D:\Music\single.flac"
cargo run --release --locked -- --terminal "D:\Music\Album"
```

File arguments keep their order. Directories expand recursively in filename order. The player supports MP3, FLAC, WAV, AIFF, Ogg Vorbis, and AAC in M4A. Playback advances through the queue and stops after its last track. Space starts it again. Seeking and duration information depend on the decoder and file.

| Key | Action |
| --- | --- |
| Space | Pause, resume, or replay |
| Left / Right | Previous / next track |
| Up / Down | Volume |
| [ / ] | Seek back / forward five seconds |
| V | Cycle display presets |
| 1–6 | Select a display preset or scan |
| R / W | Cycle the red / ice layer independently |
| D / Shift+D | Cycle spectrum / readout brightness |
| F2 | Switch screen / receiver view |
| O | Tilt the media door in receiver view |
| N | Switch between bench and night lighting |
| G | Cycle night looks in screen view |
| F11 | Toggle fullscreen |
| Ctrl+O | Open files |
| L | Show the queue |

The terminal view supports Space, arrows, `[`, `]`, and V. Q, Esc, or Ctrl+C exits it.

To make a personal build that starts with one song, set `KENWOOD_STARTUP_AUDIO` to a local supported audio file when running `cargo build --release --locked`. On Windows with MSVC, run this in a Visual Studio Developer Command Prompt with the Windows SDK installed so `rc.exe` is on the path. The executable embeds the audio, uses its filename as the track title, and plays it when launched without arguments. Opening files and selecting Demo still work as usual.

## Inside the receiver

Rust owns the file library, playback, seek, and spectrum analysis. A bounded PCM queue feeds a 4096-point Hann-windowed FFT with 75% overlap. The analyzer retains stereo energy and maps it into 32 logarithmic bands with time based attack, decay, and peak hold. The display projects the bands onto an 18-lane perspective grid. A shared driver feeds the separate colors in both the WebGL and Canvas renderers.

The [reference and renderer notes](docs/crosslight.md) identify the operating clips, what was observed, and how the embedded Three.js bundle is built.
