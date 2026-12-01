use rustfft::{Fft, FftPlanner, num_complex::Complex32};
use std::{sync::Arc, time::Duration};

pub const N: usize = 4096;
pub const BANDS: usize = 32;
pub struct Block {
    pub pcm: [Complex32; N],
    pub rate: u32,
}
pub struct Spectrum {
    fft: Arc<dyn Fft<f32>>,
    scratch: Vec<Complex32>,
    window: Vec<f32>,
    target: [f32; BANDS],
    pub upper_hz: u32,
    pub level: [f32; BANDS],
    pub peak: [f32; BANDS],
    hold: [f32; BANDS],
}
impl Spectrum {
    pub fn new() -> Self {
        let fft = FftPlanner::new().plan_fft_forward(N);
        Self {
            scratch: vec![Complex32::default(); fft.get_inplace_scratch_len()],
            fft,
            window: (0..N)
                .map(|i| 0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / N as f32).cos())
                .collect(),
            target: [0.; BANDS],
            upper_hz: 16000,
            level: [0.; BANDS],
            peak: [0.; BANDS],
            hold: [0.; BANDS],
        }
    }
    pub fn measure(&mut self, block: &mut Block) {
        for (v, w) in block.pcm.iter_mut().zip(&self.window) {
            *v *= *w;
        }
        self.fft
            .process_with_scratch(&mut block.pcm, &mut self.scratch);
        let hz = block.rate as f32 / N as f32;
        let top = 16000_f32.min(block.rate as f32 * 0.5);
        self.upper_hz = top as u32;
        let edge = |i| (40. * (top / 40.).powf(i as f32 / BANDS as f32) / hz).round() as usize;
        for (i, v) in self.target.iter_mut().enumerate() {
            let lo = edge(i).clamp(1, N / 2 - 1);
            let hi = edge(i + 1).clamp(lo + 1, N / 2);
            // Packing left and right into one complex FFT preserves energy even in antiphase.
            let power = (lo..hi)
                .map(|k| block.pcm[k].norm_sqr() + block.pcm[N - k].norm_sqr())
                .fold(0., f32::max);
            let amp = 2. * power.sqrt() / N as f32;
            *v = ((20. * amp.max(1e-6).log10() + 66.) / 66.).clamp(0., 1.);
        }
    }
    pub fn animate(&mut self, dt: Duration, quiet: bool) {
        let s = dt.as_secs_f32();
        for i in 0..BANDS {
            let t = if quiet { 0. } else { self.target[i] };
            let tau = if t > self.level[i] { 0.032 } else { 0.19 };
            self.level[i] += (t - self.level[i]) * (1. - (-s / tau).exp());
            if self.level[i] >= self.peak[i] {
                self.peak[i] = self.level[i];
                self.hold[i] = 0.42;
            } else if self.hold[i] > 0. {
                self.hold[i] -= s;
            } else {
                self.peak[i] = (self.peak[i] - s * 0.56).max(self.level[i]);
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn antiphase_stereo_retains_tone_in_correct_band() {
        let mut s = Spectrum::new();
        let mut b = Block {
            rate: 48000,
            pcm: std::array::from_fn(|i| {
                let v = (std::f32::consts::TAU * 1000. * i as f32 / 48000.).sin();
                Complex32::new(v, -v)
            }),
        };
        s.measure(&mut b);
        let i = s
            .target
            .iter()
            .enumerate()
            .max_by(|a, b| a.1.total_cmp(b.1))
            .unwrap()
            .0;
        assert!((16..=18).contains(&i));
        assert!(s.target[i] > 0.95);
    }
}
