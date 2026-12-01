use crate::{
    demo::Demo,
    library::Track,
    spectrum::{Block, N},
};
use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink, Source, source::SeekError};
use rustfft::num_complex::Complex32;
use std::{
    fs::File,
    io::BufReader,
    sync::mpsc::{self, Receiver, SyncSender},
    time::Duration,
};
pub type Error = Box<dyn std::error::Error>;
type Input = Box<dyn Source<Item = f32> + Send>;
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
    fn current_frame_len(&self) -> Option<usize> {
        self.source.current_frame_len()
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
    handle: OutputStreamHandle,
    _stream: OutputStream,
}
impl Audio {
    pub fn open() -> Result<Self, Error> {
        let (stream, handle) = OutputStream::try_default()
            .map_err(|e| format!("Could not open the default audio output: {e}"))?;
        Ok(Self {
            sink: Sink::try_new(&handle)?,
            rx: mpsc::sync_channel(1).1,
            duration: None,
            handle,
            _stream: stream,
        })
    }
    pub fn load(&mut self, t: &Track, volume: u8) -> Result<(), Error> {
        let source: Input = match t {
            Track::Demo(i) => Box::new(Demo::new(*i)),
            Track::File(p) => {
                Box::new(Decoder::new(BufReader::new(File::open(p)?))?.convert_samples::<f32>())
            }
        };
        let sink = Sink::try_new(&self.handle)?;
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
