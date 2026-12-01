use crate::{
    player::{AppState, Mode},
    spectrum::BANDS,
};
use crossterm::{
    cursor::MoveTo,
    queue,
    style::{Color, Print, ResetColor, SetBackgroundColor, SetForegroundColor},
    terminal::{Clear, ClearType},
};
use std::{
    io::{self, Write},
    time::Duration,
};
use unicode_width::UnicodeWidthChar;
type Rgb = (u8, u8, u8);
const BG: Rgb = (5, 15, 22);
const DIM: Rgb = (88, 143, 154);
const ICE: Rgb = (134, 254, 246);
const RED: Rgb = (255, 94, 99);
fn rgb((r, g, b): Rgb) -> Color {
    Color::Rgb { r, g, b }
}
pub fn clock(d: Duration) -> String {
    format!("{}:{:02}", d.as_secs() / 60, d.as_secs() % 60)
}
fn fit(s: &str, w: usize) -> String {
    let mut result = String::new();
    let mut n = 0;
    for c in s.chars() {
        if c.is_control() {
            continue;
        }
        let size = c.width().unwrap_or(0);
        if size == 0 {
            continue;
        }
        if n + size > w {
            break;
        }
        result.push(c);
        n += size;
    }
    result.push_str(&" ".repeat(w - n));
    result
}
#[derive(PartialEq)]
struct Row(Vec<(String, Rgb, Rgb)>);
impl Row {
    fn text(s: &str, w: usize, c: Rgb) -> Self {
        Self(vec![(fit(s, w), c, BG)])
    }
}
pub struct Display {
    prev: Vec<Row>,
    size: (u16, u16),
}
impl Display {
    pub fn new() -> Self {
        Self {
            prev: vec![],
            size: (0, 0),
        }
    }
    pub fn draw(&mut self, out: &mut impl Write, s: &AppState, size: (u16, u16)) -> io::Result<()> {
        let (cols, rows) = size;
        if self.size != size {
            queue!(out, ResetColor, Clear(ClearType::All))?;
            self.prev.clear();
            self.size = size;
        }
        let w = usize::from(cols.saturating_sub(1)).min(104);
        let h = usize::from(rows).min(36);
        if w == 0 || h == 0 {
            return out.flush();
        }
        let x = (cols - w as u16) / 2;
        let y = (rows - h as u16) / 2;
        let mut lines = Vec::with_capacity(h);
        let status = if s.ended {
            "END"
        } else if s.paused {
            "PAUSE"
        } else {
            "PLAY"
        };
        if w < 42 || h < 13 {
            for (msg, c) in [
                ("KENWOOD   /   COMPACT".into(), ICE),
                (s.tracks[s.index].title(), ICE),
                (
                    format!("{status}   {}   VOL {}", clock(s.position), s.volume),
                    DIM,
                ),
                ("Space play/pause   Q exit".into(), DIM),
            ] {
                lines.push(Row::text(&msg, w, c));
            }
        } else {
            let gutter = 2;
            let inner = w - 2 * gutter;
            let line = |msg: &str, c| Row::text(&format!("  {msg}"), w, c);
            lines.push(line("K E N W O O D", ICE));
            lines.push(line("DPX-990MD   /   DIGITAL AUDIO RECEIVER", DIM));
            lines.push(line(&"─".repeat(inner), DIM));
            lines.push(line(
                &format!(
                    "CD {:02} / {:02}    {}    VOL {:02}",
                    s.index + 1,
                    s.tracks.len(),
                    status,
                    s.volume
                ),
                RED,
            ));
            lines.push(line(&s.tracks[s.index].title(), ICE));
            let duration = s.duration.map(clock).unwrap_or_else(|| "--:--".into());
            lines.push(line(
                &format!(
                    "{} / {}      {}",
                    clock(s.position),
                    duration,
                    s.mode.label()
                ),
                DIM,
            ));
            let gh = h - 11;
            for row in 0..gh {
                let mut parts = vec![("  ".into(), DIM, BG)];
                let bars = BANDS.min(inner / 2);
                for col in 0..inner {
                    let band = col * bars / inner;
                    let gap = (col + 1) * bars / inner != band;
                    let i = if s.mode == Mode::Mirror {
                        ((band as f32 / (bars - 1) as f32 * 2. - 1.).abs() * (BANDS - 1) as f32)
                            as usize
                    } else {
                        band * (BANDS - 1) / (bars - 1)
                    };
                    let (v, p) = if s.mode == Mode::Demo {
                        let t = s.position.as_secs_f32();
                        let a = i as f32 * 0.34;
                        let wave =
                            (0.49 + 0.27 * (a + t * 2.6).sin() + 0.17 * (a * 1.7 - t * 4.).cos())
                                .clamp(0., 1.);
                        (wave, (wave + 0.07).min(1.))
                    } else {
                        (s.spectrum.level[i], s.spectrum.peak[i])
                    };
                    let pix = |dy: usize| -> Rgb {
                        let max = 2 * gh;
                        let up = max - 1 - (2 * row + dy);
                        if gap {
                            return (7, 24, 30);
                        }
                        if p > 0.025 && up == ((p * max as f32) as usize).min(max - 1) {
                            return RED;
                        }
                        if (up as f32 + 0.5) < v * max as f32 {
                            let f = up as f32 / max as f32;
                            return if dy == 0 {
                                (41 + (95. * f) as u8, 221, 209)
                            } else {
                                (12, 148, 153)
                            };
                        }
                        if (up as f32) < v * max as f32 + 1.6 && v > 0.02 {
                            return (13, 66, 72);
                        }
                        (9, 30, 37)
                    };
                    parts.push(("▀".into(), pix(0), pix(1)));
                }
                parts.push(("  ".into(), DIM, BG));
                lines.push(Row(parts));
            }
            lines.push(line(&format!("40 Hz{}16 kHz", " ".repeat(inner - 11)), DIM));
            lines.push(line(&"─".repeat(inner), DIM));
            lines.push(line("Space play/pause    ← → track    ↑ ↓ vol", ICE));
            lines.push(line("[ ] seek 5s    V display    Q exit", DIM));
            lines.push(line(&s.notice, RED));
        }
        for (i, row) in lines.iter().take(h).enumerate() {
            if self.prev.get(i) == Some(row) {
                continue;
            }
            queue!(out, MoveTo(x, y + i as u16))?;
            let mut colors = None;
            for (txt, fg, bg) in &row.0 {
                if colors != Some((*fg, *bg)) {
                    queue!(
                        out,
                        SetForegroundColor(rgb(*fg)),
                        SetBackgroundColor(rgb(*bg))
                    )?;
                    colors = Some((*fg, *bg));
                }
                queue!(out, Print(txt))?;
            }
        }
        self.prev = lines;
        out.flush()
    }
}
