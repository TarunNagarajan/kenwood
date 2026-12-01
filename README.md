# Kenwood

A keyboard-driven terminal music player inspired by the Kenwood DPX-990MD. The receiver plays local music and draws its spectrum from decoded PCM. The bundled three-track instrumental demo runs through the same playback and analysis path.

![Kenwood playing its built-in demo in a Windows pseudoconsole](docs/faceplate.png)

## Start

Use a recent Rust toolchain and a Windows Terminal tab with a working default audio device. From the project directory:

```powershell
cargo run --release
cargo run --release -- "D:\Music\Album" "D:\Music\single.flac"
```

No arguments plays the synthesized demo. File arguments keep their order. Directories expand recursively in filename order. Supported formats include MP3, FLAC, WAV, AIFF, Ogg Vorbis, and AAC in M4A. Playback advances through the queue and stops after its last track. Space starts it again. Seeking and duration information depend on the decoder and file.

| Control | Action |
| --- | --- |
| Space | Pause, resume, or replay |
| Left / Right | Previous / next track |
| Up / Down | Volume in five-percent steps |
| [ / ] | Seek back / forward five seconds |
| V | Switch spectrum, mirrored spectrum, or synthetic display |
| Q / Esc / Ctrl+C | Exit |

## Inside the receiver

`library.rs` builds the queue. `player.rs` owns transport state and translates actions into playback operations. `audio.rs` streams the source to Rodio and taps PCM into a bounded queue. If the UI falls behind, the tap discards a spectrum snapshot so the audio callback can continue. `demo.rs` synthesizes the demo as it plays.

`spectrum.rs` applies a Hann window, runs a 4096-point FFT with 75% overlap, combines left and right channel energy, and maps the result into 32 logarithmic bands. Attack, release, and peak hold use elapsed time. `display.rs` renders true-color half blocks, draws changed rows, and repaints on resize. `main.rs` owns terminal setup, keyboard input, frame timing, and terminal restoration.
