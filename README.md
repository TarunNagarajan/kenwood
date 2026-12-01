# Kenwood Crosslight Receiver

A Windows music player modeled after the Kenwood DPX-990MD. The Three.js receiver has stamped metal panels, molded controls, a hinged media door, and a curved smoked lens. The phosphor display and peak traces move with the music. Photographed studio lighting and surface maps give the bench scene its reflections and shadows.

![Three.js render of the DPX-990MD faceplate](docs/crosslight.png)

## Run

On Windows, open the executable or run `cargo run --release --locked`. The desktop view uses Microsoft Edge WebView2. It includes its renderer and the three synthesized demo tracks, so it can run offline. Drop files or an album folder on the receiver, click **SRC** to open audio files, or press **O** to tilt the faceplate and use the exposed load controls. Drag the chassis to inspect it, scroll to zoom, or select **Front view** for a straight-on view.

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
| O | Tilt the media door |
| N | Switch between bench and night lighting |
| F11 | Toggle fullscreen |
| Ctrl+O | Open files |
| L | Show the queue |

The terminal view supports Space, arrows, `[`, `]`, and V. Q, Esc, or Ctrl+C exits it.

## Inside the receiver

Rust owns the file library, playback, seek, and spectrum analysis. A bounded PCM queue feeds a 4096-point Hann-windowed FFT with 75% overlap. The analyzer retains stereo energy and maps it into 32 logarithmic bands with time based attack, decay, and peak hold. The desktop display maps the bands into two independent layers on a perspective grid.

The [reference and renderer notes](docs/crosslight.md) identify the operating clips, what was observed, and how the embedded Three.js bundle is built.
