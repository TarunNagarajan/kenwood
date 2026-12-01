mod audio;
mod demo;
#[cfg(windows)]
mod desktop;
mod display;
mod library;
mod player;
mod spectrum;

use audio::{Audio, Error};
use crossterm::{
    cursor::{Hide, Show},
    event::{self, Event, KeyCode, KeyEventKind, KeyModifiers},
    execute,
    style::ResetColor,
    terminal::{self, EnterAlternateScreen, LeaveAlternateScreen},
};
use display::Display;
use player::{Action, AppState};
use std::{
    env,
    io::{self, IsTerminal},
    time::{Duration, Instant},
};

struct TerminalGuard;
impl TerminalGuard {
    fn enter() -> io::Result<Self> {
        terminal::enable_raw_mode()?;
        let guard = Self;
        execute!(io::stdout(), EnterAlternateScreen, Hide)?;
        Ok(guard)
    }
}
impl Drop for TerminalGuard {
    fn drop(&mut self) {
        let _ = execute!(io::stdout(), ResetColor, Show, LeaveAlternateScreen);
        let _ = terminal::disable_raw_mode();
    }
}
fn run() -> Result<(), Error> {
    let mut args: Vec<_> = env::args_os().skip(1).collect();
    let terminal = args.first().is_some_and(|arg| arg == "--terminal");
    if terminal {
        args.remove(0);
    }
    if args.iter().any(|v| v == "--help" || v == "-h") {
        println!(
            "Kenwood | Crosslight Receiver\n\nkenwood [--terminal] [FILE or DIRECTORY ...]\n\nNo arguments plays three original synthesized demo tracks. Folders are scanned recursively.\n\nSpace: play/pause or replay   Left/Right: previous/next   Up/Down: volume\n[ / ]: seek five seconds   V: spectrum / mirror / demo scan   Q or Esc: quit"
        );
        return Ok(());
    }
    let tracks = library::collect(args)?;
    let mut app = AppState::new(tracks);
    let mut audio = Audio::open()?;
    app.select(&mut audio, 0, 1, false)?;
    #[cfg(windows)]
    if !terminal {
        return desktop::run(app, audio);
    }
    run_terminal(app, audio)
}

fn run_terminal(mut app: AppState, mut audio: Audio) -> Result<(), Error> {
    if !io::stdout().is_terminal() || !io::stdin().is_terminal() {
        return Err("Open Kenwood in an interactive terminal. Use --help for usage.".into());
    }
    let _guard = TerminalGuard::enter()?;
    let mut output = io::BufWriter::new(io::stdout().lock());
    let mut display = Display::new();
    let mut last = Instant::now();
    let mut next = last;
    loop {
        let now = Instant::now();
        if now >= next {
            app.tick(&mut audio, now - last)?;
            display.draw(&mut output, &app, terminal::size()?)?;
            last = now;
            next = now + Duration::from_millis(33);
        }
        if !event::poll(next.saturating_duration_since(Instant::now()))? {
            continue;
        }
        if let Event::Key(k) = event::read()? {
            if k.kind == KeyEventKind::Release {
                continue;
            }
            let action = match k.code {
                KeyCode::Esc | KeyCode::Char('q' | 'Q') => break,
                KeyCode::Char('c') if k.modifiers.contains(KeyModifiers::CONTROL) => break,
                KeyCode::Char(' ') if k.kind == KeyEventKind::Press => Action::Pause,
                KeyCode::Right if k.kind == KeyEventKind::Press => Action::Next,
                KeyCode::Left if k.kind == KeyEventKind::Press => Action::Previous,
                KeyCode::Down => Action::Quieter,
                KeyCode::Up => Action::Louder,
                KeyCode::Char('[') => Action::Back,
                KeyCode::Char(']') => Action::Forward,
                KeyCode::Char('v' | 'V') if k.kind == KeyEventKind::Press => Action::Display,
                _ => continue,
            };
            app.act(&mut audio, action)?;
            next = Instant::now();
        }
    }
    Ok(())
}
fn main() {
    if let Err(e) = run() {
        eprintln!("Kenwood: {e}");
        std::process::exit(1);
    }
}
