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
// Three terminal rows hold a five-pixel-tall faceplate clock.
fn matrix_clock(time: &str) -> [Vec<(Rgb, Rgb)>; 3] {
    const FONT: [[u8; 6]; 11] = [
        [7, 5, 5, 5, 7, 0],
        [2, 6, 2, 2, 7, 0],
        [7, 1, 7, 4, 7, 0],
        [7, 1, 7, 1, 7, 0],
        [5, 5, 7, 1, 1, 0],
        [7, 4, 7, 1, 7, 0],
        [7, 4, 7, 5, 7, 0],
        [7, 1, 1, 1, 1, 0],
        [7, 5, 7, 5, 7, 0],
        [7, 5, 7, 1, 7, 0],
        [0, 2, 0, 2, 0, 0],
    ];
    std::array::from_fn(|r| {
        let mut cells = Vec::new();
        for ch in time.chars() {
            let glyph = FONT[ch.to_digit(10).unwrap_or(10) as usize];
            for bit in (0..3).rev() {
                let ink = |y: usize| {
                    if glyph[y] & (1 << bit) != 0 {
                        ICE
                    } else {
                        (11, 40, 43)
                    }
                };
                cells.push((ink(r * 2), ink(r * 2 + 1)));
            }
            cells.push((BG, BG));
        }
        cells
    })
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
    monochrome: bool,
}
impl Display {
    pub fn new() -> Self {
        Self {
            prev: vec![],
            size: (0, 0),
            monochrome: std::env::var_os("NO_COLOR").is_some_and(|value| !value.is_empty()),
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
            let transport = format!(
                "CD {:02} / {:02}    {}    VOL {:02}",
                s.index + 1,
                s.tracks.len(),
                status,
                s.volume
            );
            let elapsed = clock(s.position);
            let duration = s.duration.map(clock).unwrap_or_else(|| "--:--".into());
            let time_line = format!("{elapsed} / {duration}      {}", s.mode.label());
            let title = s.tracks[s.index].title();
            let large = inner >= 64 && h >= 20 && elapsed.len() * 4 + 30 <= inner;
            if large {
                let stamp = matrix_clock(&elapsed);
                let clock_width = stamp[0].len();
                for (idx, (label, ink)) in [
                    (transport.as_str(), RED),
                    (title.as_str(), ICE),
                    (time_line.as_str(), DIM),
                ]
                .into_iter()
                .enumerate()
                {
                    let mut row = Row(vec![
                        ("  ".into(), DIM, BG),
                        (fit(label, inner - clock_width - 2), ink, BG),
                        ("  ".into(), DIM, BG),
                    ]);
                    row.0.extend(
                        stamp[idx]
                            .iter()
                            .map(|&(top, bottom)| ("▀".into(), top, bottom)),
                    );
                    row.0.push(("  ".into(), DIM, BG));
                    lines.push(row);
                }
            } else {
                lines.push(line(&transport, RED));
                lines.push(line(&title, ICE));
                lines.push(line(&time_line, DIM));
            }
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
                        let peak_row = ((p * max as f32) as usize).min(max - 1);
                        if gap {
                            if p > 0.025 && up == peak_row {
                                return (75, 32, 39);
                            }
                            if (up as f32) < v * max as f32 {
                                return (9, 62, 62);
                            }
                            return (7, 24, 30);
                        }
                        if p > 0.025 && up.abs_diff(peak_row) == 1 && up as f32 >= v * max as f32 {
                            return (67, 32, 40);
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
            let high = format!("{} kHz", s.spectrum.upper_hz as f32 / 1000.);
            let axis = match s.mode {
                Mode::Spectrum => format!("40 Hz{}{high}", " ".repeat(inner - 5 - high.len())),
                Mode::Mirror => {
                    let pad = inner - 2 * high.len() - 5;
                    format!(
                        "{high}{}40 Hz{}{high}",
                        " ".repeat(pad / 2),
                        " ".repeat(pad - pad / 2)
                    )
                }
                Mode::Demo => "DEMO SCAN".to_owned(),
            };
            lines.push(line(&axis, DIM));
            let filled = s
                .duration
                .filter(|d| !d.is_zero())
                .map(|d| {
                    ((s.position.as_secs_f64() / d.as_secs_f64()).clamp(0., 1.) * inner as f64)
                        as usize
                })
                .unwrap_or(0);
            lines.push(Row(vec![
                ("  ".into(), DIM, BG),
                ("━".repeat(filled), RED, BG),
                ("─".repeat(inner - filled), DIM, BG),
                ("  ".into(), DIM, BG),
            ]));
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
                if self.monochrome && txt == "▀" {
                    let lit = |c: Rgb| c.0 > 100 || c.1 > 90;
                    let glyph = match (lit(*fg), lit(*bg)) {
                        (true, true) => '█',
                        (true, false) => '▀',
                        (false, true) => '▄',
                        _ => ' ',
                    };
                    queue!(out, Print(glyph))?;
                    continue;
                }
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
