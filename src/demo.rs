use rodio::{Source, source::SeekError};
use std::{f32::consts::TAU, time::Duration};

pub const RATE: u32 = 44100;
pub const LENGTH: u64 = 64;

pub struct Demo {
    frame: u64,
    program: usize,
}
impl Demo {
    pub fn new(program: usize) -> Self {
        Self { frame: 0, program }
    }
}

impl Iterator for Demo {
    type Item = f32;
    fn next(&mut self) -> Option<f32> {
        if self.frame >= LENGTH * RATE as u64 {
            return None;
        }
        let t = self.frame as f32 / RATE as f32;
        let bpm = [108., 120., 96.][self.program];
        let beat = t * bpm / 60.;
        let pulse = beat.fract() * 60. / bpm;
        let eighth = (beat * 2.).fract() * 30. / bpm;
        let bar = beat as usize / 4;
        let root = [55., 43.6535, 65.4064, 48.9994][(bar + self.program) % 4];
        let arp = root * [4., 6., 8., 7.127, 6., 4.757, 5.34, 6.][(beat * 2.) as usize % 8];
        let kick =
            (TAU * (48. * pulse + 2.4 * (1. - (-38. * pulse).exp()))).sin() * (-12. * pulse).exp();
        let bass = (TAU * root * t).sin() * (-4. * pulse).exp();
        let lead = ((TAU * arp * t).sin() + 0.22 * (TAU * arp * 2. * t).sin())
            * (-10. * eighth).exp()
            * (eighth * 250.).min(1.);
        let hash = (self.frame as u32)
            .wrapping_mul(747796405)
            .rotate_left(13)
            .wrapping_mul(2891336453);
        let hat = (hash as f32 / u32::MAX as f32 * 2. - 1.) * (-70. * eighth).exp();
        self.frame += 1;
        let fade = (t * 8.).min(1.) * ((LENGTH as f32 - t) * 2.).clamp(0., 1.);
        Some((0.25 * kick + 0.22 * bass + 0.14 * lead + 0.075 * hat) * fade)
    }
}
impl Source for Demo {
    fn current_frame_len(&self) -> Option<usize> {
        None
    }
    fn channels(&self) -> u16 {
        1
    }
    fn sample_rate(&self) -> u32 {
        RATE
    }
    fn total_duration(&self) -> Option<Duration> {
        Some(Duration::from_secs(LENGTH))
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.frame = (pos.as_secs_f64() * RATE as f64)
            .round()
            .min((LENGTH * RATE as u64) as f64) as u64;
        Ok(())
    }
}
