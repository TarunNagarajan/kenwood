use crate::{
    demo::Demo,
    library::Track,
    spectrum::{Block, N},
};
use rodio::{Decoder, OutputStream, OutputStreamBuilder, Sink, Source, source::SeekError};
use rustfft::num_complex::Complex32;
use std::{
    fs::File,
    sync::mpsc::{self, Receiver, SyncSender},
    time::Duration,
};
pub type Error = Box<dyn std::error::Error>;
type Input = Box<dyn Source<Item = f32> + Send>;

#[cfg(all(bundled_startup_track, windows, target_env = "msvc"))]
fn bundled_audio() -> Result<&'static [u8], Error> {
    use std::{ptr, slice};
    use windows_sys::Win32::System::LibraryLoader::{
        FindResourceW, LoadResource, LockResource, SizeofResource,
    };
    // The main module and its read-only RCDATA resource live for the entire process.
    unsafe {
        let module = ptr::null_mut();
        let resource = FindResourceW(module, 37801usize as _, 10usize as _);
        if resource.is_null() {
            return Err(std::io::Error::last_os_error().into());
        }
        let size = SizeofResource(module, resource) as usize;
        let handle = LoadResource(module, resource);
        if handle.is_null() {
            return Err(std::io::Error::last_os_error().into());
        }
        let bytes = LockResource(handle).cast::<u8>();
        if bytes.is_null() || size == 0 || size > isize::MAX as usize {
            return Err("Invalid bundled audio resource".into());
        }
        Ok(slice::from_raw_parts(bytes, size))
    }
}

#[cfg(all(bundled_startup_track, not(all(windows, target_env = "msvc"))))]
fn bundled_audio() -> Result<&'static [u8], Error> {
    Ok(include_bytes!(env!("KENWOOD_AUDIO_PATH")))
}

struct Tap {
    source: Input,
    tx: SyncSender<Block>,
    block: [Complex32; N],
    n: usize,
    ch: u16,
    left: f32,
    right: f32,
}
impl Iterator for Tap {
    type Item = f32;
    fn next(&mut self) -> Option<f32> {
        let v = self.source.next()?;
        match self.ch {
            0 => {
                self.left = v;
                self.right = v
            }
            1 => self.right = v,
            _ => {}
        }
        self.ch += 1;
        if self.ch >= self.source.channels() {
            self.ch = 0;
            self.block[self.n] = Complex32::new(self.left, self.right);
            self.n += 1;
            if self.n == N {
                let _ = self.tx.try_send(Block {
                    pcm: self.block,
                    rate: self.source.sample_rate(),
                });
                self.block.copy_within(N / 4.., 0);
                self.n = N - N / 4;
            }
        }
        Some(v)
    }
}
impl Source for Tap {
    fn current_span_len(&self) -> Option<usize> {
        self.source.current_span_len()
    }
    fn channels(&self) -> u16 {
        self.source.channels()
    }
    fn sample_rate(&self) -> u32 {
        self.source.sample_rate()
    }
    fn total_duration(&self) -> Option<Duration> {
        self.source.total_duration()
    }
    fn try_seek(&mut self, p: Duration) -> Result<(), SeekError> {
        self.source.try_seek(p)?;
        self.n = 0;
        self.ch = 0;
        Ok(())
    }
}

pub struct Audio {
    pub sink: Sink,
    pub rx: Receiver<Block>,
    pub duration: Option<Duration>,
    stream: OutputStream,
}
impl Audio {
    pub fn open() -> Result<Self, Error> {
        let mut stream = OutputStreamBuilder::open_default_stream()
            .map_err(|e| format!("Could not open the default audio output: {e}"))?;
        stream.log_on_drop(false);
        Ok(Self {
            sink: Sink::connect_new(stream.mixer()),
            rx: mpsc::sync_channel(1).1,
            duration: None,
            stream,
        })
    }
    pub fn load(&mut self, t: &Track, volume: u8) -> Result<(), Error> {
        let source: Input = match t {
            #[cfg(bundled_startup_track)]
            Track::Bundled => {
                let bytes = bundled_audio()?;
                Box::new(
                    Decoder::builder()
                        .with_data(std::io::Cursor::new(bytes))
                        .with_byte_len(bytes.len() as u64)
                        .with_seekable(true)
                        .build()?,
                )
            }
            Track::Demo(i) => Box::new(Demo::new(*i)),
            Track::File(p) => Box::new(Decoder::try_from(File::open(p)?)?),
        };
        let sink = Sink::connect_new(self.stream.mixer());
        let (tx, rx) = mpsc::sync_channel(4);
        self.duration = source.total_duration();
        self.sink.stop();
        sink.set_volume(volume as f32 / 100.);
        sink.append(Tap {
            source,
            tx,
            block: [Complex32::default(); N],
            n: 0,
            ch: 0,
            left: 0.,
            right: 0.,
        });
        self.sink = sink;
        self.rx = rx;
        Ok(())
    }
}
