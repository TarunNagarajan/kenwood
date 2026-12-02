//! Windows faceplate. The WebView serves bundled assets and sends typed transport commands.
use crate::{
    audio::{Audio, Error},
    library::{self, Track},
    player::{Action, AppState},
};
use serde_json::{Value, json};
use std::{
    borrow::Cow,
    ffi::OsString,
    path::PathBuf,
    thread,
    time::{Duration, Instant},
};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    platform::run_return::EventLoopExtRunReturn,
    window::{Fullscreen, WindowBuilder},
};
use wry::{
    DragDropEvent, NewWindowResponse, WebView, WebViewBuilder, WebViewBuilderExtWindows,
    http::{Request, Response},
};

const URL: &str = "https://receiver.localhost/";
const FRAME_INTERVAL: Duration = Duration::from_millis(33);

enum Message {
    Command(Value),
    Files(Vec<PathBuf>),
    Dragging(bool),
    PickerDone(Vec<PathBuf>),
}

fn asset(_: wry::WebViewId, request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let (mime, bytes): (&str, &[u8]) = match request.uri().path() {
        "/" => (
            "text/html; charset=utf-8",
            include_bytes!("../faceplate/index.html"),
        ),
        "/panel.css" => (
            "text/css; charset=utf-8",
            include_bytes!("../faceplate/panel.css"),
        ),
        "/panel.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/panel.js"),
        ),
        "/deck.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/deck.js"),
        ),
        "/scope.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/scope.js"),
        ),
        "/drive.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/drive.js"),
        ),
        "/flat.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/flat.js"),
        ),
        "/tube.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/tube.js"),
        ),
        "/imaging.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/imaging.js"),
        ),
        "/surface.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/surface.js"),
        ),
        "/optics.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/optics.js"),
        ),
        "/studio.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/studio.js"),
        ),
        "/assets/photo-studio.hdr" => (
            "application/octet-stream",
            include_bytes!("../faceplate/assets/photo-studio.hdr"),
        ),
        "/assets/bench-color.jpg" => (
            "image/jpeg",
            include_bytes!("../faceplate/assets/bench-color.jpg"),
        ),
        "/assets/bench-normal.jpg" => (
            "image/jpeg",
            include_bytes!("../faceplate/assets/bench-normal.jpg"),
        ),
        "/assets/wall-color.jpg" => (
            "image/jpeg",
            include_bytes!("../faceplate/assets/wall-color.jpg"),
        ),
        "/vendor/renderer.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../faceplate/vendor/renderer.js"),
        ),
        _ => {
            return Response::builder()
                .status(404)
                .body(Cow::Borrowed(&[][..]))
                .unwrap();
        }
    };
    Response::builder()
        .header("Content-Type", mime)
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Security-Policy", "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'")
        .body(Cow::Borrowed(bytes))
        .unwrap()
}

fn send(view: &WebView, handler: &str, value: Value) -> Result<(), Error> {
    view.evaluate_script(&format!("window.{handler}?.({value});"))?;
    Ok(())
}

fn queue(view: &WebView, app: &AppState) -> Result<(), Error> {
    send(
        view,
        "receiverQueue",
        json!(app.tracks.iter().map(Track::title).collect::<Vec<_>>()),
    )
}

fn frame(view: &WebView, app: &AppState) -> Result<(), Error> {
    send(
        view,
        "receiverFrame",
        json!({
            "position": app.position.as_secs_f64(),
            "duration": app.duration.map(|d| d.as_secs_f64()),
            "index": app.index,
            "title": app.tracks[app.index].title(),
            "levels": app.spectrum.level,
            "peaks": app.spectrum.peak,
            "upperHz": app.spectrum.upper_hz,
            "volume": app.volume,
            "active": !app.paused && !app.ended,
            "ended": app.ended,
            "notice": app.notice
        }),
    )
}

fn replace(app: &mut AppState, audio: &mut Audio, args: Vec<OsString>) -> Result<(), Error> {
    let mut candidate = AppState::new(library::collect(args)?);
    candidate.volume = app.volume;
    candidate.select(audio, 0, 1, false)?;
    *app = candidate;
    Ok(())
}

fn transport(
    app: &mut AppState,
    audio: &mut Audio,
    command: &str,
    value: &Value,
) -> Result<(), Error> {
    let action = match command {
        "pause" => Action::Pause,
        "previous" => Action::Previous,
        "next" => Action::Next,
        "quieter" => Action::Quieter,
        "louder" => Action::Louder,
        "back" => Action::Back,
        "forward" => Action::Forward,
        "seek" => {
            if let Some(seconds) = value.as_f64().filter(|s| s.is_finite() && *s >= 0.)
                && let Some(duration) = app.duration
                && !app.ended
            {
                app.seek(
                    audio,
                    Duration::from_secs_f64(seconds.min(duration.as_secs_f64())),
                );
            }
            return Ok(());
        }
        "track" => {
            if let Some(index) = value.as_u64().and_then(|v| usize::try_from(v).ok())
                && index < app.tracks.len()
            {
                app.select(audio, index, 1, false)?;
            }
            return Ok(());
        }
        _ => return Ok(()),
    };
    app.act(audio, action)
}

pub fn run(mut app: AppState, mut audio: Audio) -> Result<(), Error> {
    let mut events = EventLoopBuilder::<Message>::with_user_event().build();
    let window = WindowBuilder::new()
        .with_title("Kenwood · Crosslight Receiver")
        .with_inner_size(LogicalSize::new(1010., 678.))
        .with_min_inner_size(LogicalSize::new(410., 360.))
        .with_background_color((2, 3, 4, 255))
        .with_visible(false)
        .build(&events)?;
    let user_data = std::env::var_os("LOCALAPPDATA")
        .map(|root| PathBuf::from(root).join("Kenwood").join("WebView2"));
    let ipc = events.create_proxy();
    let drag = events.create_proxy();
    let mut context = wry::WebContext::new(user_data);
    let view = WebViewBuilder::new_with_web_context(&mut context)
        .with_url("receiver://localhost/")
        .with_https_scheme(true)
        .with_custom_protocol("receiver".into(), asset)
        .with_background_color((2, 3, 4, 255))
        .with_browser_accelerator_keys(false)
        .with_default_context_menus(false)
        .with_navigation_handler(|url| url == URL)
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_ipc_handler(move |request| {
            if request.uri().to_string().starts_with(URL)
                && request.body().len() <= 1024
                && let Ok(message) = serde_json::from_str(request.body())
            {
                let _ = ipc.send_event(Message::Command(message));
            }
        })
        .with_drag_drop_handler(move |event| {
            let message = match event {
                DragDropEvent::Enter { .. } => Message::Dragging(true),
                DragDropEvent::Leave => Message::Dragging(false),
                DragDropEvent::Drop { paths, .. } => Message::Files(paths),
                _ => return true,
            };
            let _ = drag.send_event(message);
            true
        });
    let view = view.build(&window)
        .map_err(|e| format!("Could not start the graphical receiver. Check that Microsoft Edge WebView2 is installed, or use --terminal. {e}"))?;
    window.set_visible(true);
    let proxy = events.create_proxy();
    audio.sink.pause();
    let mut ready = false;
    let mut picker_open = false;
    let mut next = Instant::now();
    let mut last = next;
    let mut failure = None;
    events.run_return(|event, _, control| {
        *control = ControlFlow::WaitUntil(next);
        let result = (|| -> Result<(), Error> {
            match event {
                Event::WindowEvent {
                    event: WindowEvent::CloseRequested,
                    ..
                } => {
                    *control = ControlFlow::Exit;
                }
                Event::UserEvent(Message::Command(message)) => {
                    let command = message["command"].as_str().unwrap_or_default();
                    match command {
                        "fullscreen" => {
                            let fullscreen = window
                                .fullscreen()
                                .is_none()
                                .then_some(Fullscreen::Borderless(None));
                            let enabled = fullscreen.is_some();
                            window.set_fullscreen(fullscreen);
                            send(&view, "receiverFullscreen", Value::Bool(enabled))?;
                        }
                        "ready" => {
                            if !ready && !app.paused {
                                audio.sink.play();
                            }
                            ready = true;
                            queue(&view, &app)?;
                            frame(&view, &app)?;
                        }
                        "files" | "folder" if !picker_open => {
                            picker_open = true;
                            let folder = command == "folder";
                            let proxy = proxy.clone();
                            let dialog = rfd::FileDialog::new().set_parent(&window);
                            thread::spawn(move || {
                                let paths = if folder {
                                    dialog
                                        .set_title("Open an album folder")
                                        .pick_folder()
                                        .into_iter()
                                        .collect()
                                } else {
                                    dialog
                                        .set_title("Open local audio")
                                        .add_filter(
                                            "Audio",
                                            &[
                                                "mp3", "wav", "flac", "ogg", "m4a", "mp4", "aiff",
                                                "aif",
                                            ],
                                        )
                                        .pick_files()
                                        .unwrap_or_default()
                                };
                                let _ = proxy.send_event(Message::PickerDone(paths));
                            });
                        }
                        "demo" => match replace(&mut app, &mut audio, Vec::new()) {
                            Ok(()) => queue(&view, &app)?,
                            Err(error) => app.notice = error.to_string(),
                        },
                        _ => {
                            if let Err(error) =
                                transport(&mut app, &mut audio, command, &message["value"])
                            {
                                app.notice = error.to_string();
                            }
                        }
                    }
                }
                Event::UserEvent(Message::Dragging(active)) => {
                    view.evaluate_script(&format!(
                        "document.body?.classList.toggle('dragging', {active});"
                    ))?;
                }
                Event::UserEvent(message @ (Message::Files(_) | Message::PickerDone(_))) => {
                    let paths = match message {
                        Message::Files(paths) => paths,
                        Message::PickerDone(paths) => {
                            picker_open = false;
                            paths
                        }
                        _ => unreachable!(),
                    };
                    view.evaluate_script("document.body?.classList.remove('dragging');")?;
                    if !paths.is_empty() {
                        match replace(
                            &mut app,
                            &mut audio,
                            paths.into_iter().map(PathBuf::into_os_string).collect(),
                        ) {
                            Ok(()) => queue(&view, &app)?,
                            Err(error) => app.notice = error.to_string(),
                        }
                    }
                }
                Event::MainEventsCleared => {
                    let now = Instant::now();
                    if now >= next {
                        if ready {
                            app.tick(&mut audio, now - last)?;
                            frame(&view, &app)?;
                        }
                        last = now;
                        next = now + FRAME_INTERVAL;
                        *control = ControlFlow::WaitUntil(next);
                    }
                }
                _ => {}
            }
            Ok(())
        })();
        if let Err(error) = result {
            failure = Some(error);
            *control = ControlFlow::Exit;
        }
    });
    failure.map_or(Ok(()), Err)
}
