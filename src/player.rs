use crate::{
    audio::{Audio, Error},
    library::Track,
    spectrum::Spectrum,
};
use std::time::Duration;
#[derive(Clone, Copy)]
pub enum Action {
    Pause,
    Previous,
    Next,
    Quieter,
    Louder,
    Back,
    Forward,
    Display,
}
#[derive(Clone, Copy, PartialEq)]
pub enum Mode {
    Spectrum,
    Mirror,
    Demo,
}
impl Mode {
    pub fn label(self) -> &'static str {
        match self {
            Self::Spectrum => "SPECTRUM",
            Self::Mirror => "MIRROR",
            Self::Demo => "DEMO SCAN",
        }
    }
}
pub struct AppState {
    pub tracks: Vec<Track>,
    pub index: usize,
    pub position: Duration,
    pub duration: Option<Duration>,
    pub volume: u8,
    pub paused: bool,
    pub ended: bool,
    pub mode: Mode,
    pub spectrum: Spectrum,
    pub notice: String,
}
impl AppState {
    pub fn new(tracks: Vec<Track>) -> Self {
        Self {
            tracks,
            index: 0,
            position: Duration::ZERO,
            duration: None,
            volume: 45,
            paused: false,
            ended: false,
            mode: Mode::Spectrum,
            spectrum: Spectrum::new(),
            notice: String::new(),
        }
    }
    fn load(&mut self, a: &mut Audio, i: usize) -> Result<(), Error> {
        a.load(&self.tracks[i], self.volume)?;
        self.index = i;
        self.duration = a.duration;
        self.position = Duration::ZERO;
        self.ended = false;
        self.paused = false;
        self.spectrum = Spectrum::new();
        Ok(())
    }
    pub fn select(
        &mut self,
        a: &mut Audio,
        start: usize,
        dir: isize,
        wrap: bool,
    ) -> Result<(), Error> {
        let len = self.tracks.len();
        let mut i = start;
        self.notice.clear();
        for _ in 0..len {
            match self.load(a, i) {
                Ok(()) => return Ok(()),
                Err(e) => self.notice = format!("Skipped {}: {e}", self.tracks[i].title()),
            }
            let next = i as isize + dir;
            if !wrap && !(0..len as isize).contains(&next) {
                break;
            }
            i = next.rem_euclid(len as isize) as usize;
        }
        Err(self.notice.clone().into())
    }
    pub fn act(&mut self, a: &mut Audio, key: Action) -> Result<(), Error> {
        match key {
            Action::Next | Action::Previous => {
                let dir = if matches!(key, Action::Next) { 1 } else { -1 };
                let i = (self.index as isize + dir).rem_euclid(self.tracks.len() as isize) as usize;
                self.select(a, i, dir, true)?;
            }
            Action::Pause if self.ended => self.select(a, 0, 1, true)?,
            Action::Pause => {
                self.paused = !self.paused;
                if self.paused {
                    a.sink.pause()
                } else {
                    a.sink.play()
                }
            }
            Action::Quieter | Action::Louder => {
                self.volume = if matches!(key, Action::Louder) {
                    (self.volume + 5).min(100)
                } else {
                    self.volume.saturating_sub(5)
                };
                a.sink.set_volume(self.volume as f32 / 100.);
            }
            Action::Display => {
                self.mode = match self.mode {
                    Mode::Spectrum => Mode::Mirror,
                    Mode::Mirror => Mode::Demo,
                    Mode::Demo => Mode::Spectrum,
                }
            }
            Action::Back | Action::Forward if !self.ended => {
                let step = Duration::from_secs(5);
                let pos = if matches!(key, Action::Back) {
                    self.position.saturating_sub(step)
                } else {
                    (self.position + step).min(self.duration.unwrap_or(Duration::MAX))
                };
                self.seek(a, pos);
            }
            _ => {}
        }
        Ok(())
    }
    pub fn seek(&mut self, a: &mut Audio, position: Duration) {
        match a.sink.try_seek(position) {
            Ok(()) => {
                self.position = position;
                self.notice.clear();
                self.spectrum = Spectrum::new();
                for _ in a.rx.try_iter() {}
            }
            Err(error) => self.notice = format!("Seek unavailable: {error}"),
        }
    }
    pub fn tick(&mut self, a: &mut Audio, dt: Duration) -> Result<(), Error> {
        if !self.ended {
            if a.sink.empty() {
                if self.index + 1 < self.tracks.len() {
                    if self.select(a, self.index + 1, 1, false).is_err() {
                        self.ended = true;
                    }
                } else {
                    self.ended = true;
                }
                if self.ended {
                    self.position = self.duration.unwrap_or(self.position);
                }
            } else {
                self.position = a.sink.get_pos();
            }
        }
        if let Some(mut block) = a.rx.try_iter().last() {
            self.spectrum.measure(&mut block);
        }
        self.spectrum.animate(dt, self.paused || self.ended);
        Ok(())
    }
}
