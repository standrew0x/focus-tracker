#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use focus_tracker::{
    model::*,
    platform,
    service::{Service, Snapshot},
};
use serde::Serialize;
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager,
};
type State = Mutex<Service>;
type ColorState = Mutex<platform::ScreenColor>;
fn lock(s: &State) -> Result<std::sync::MutexGuard<'_, Service>, String> {
    s.lock()
        .map_err(|_| "Tracker unavailable after an internal error. Restart the app.".into())
}
fn lock_color(s: &ColorState) -> Result<std::sync::MutexGuard<'_, platform::ScreenColor>, String> {
    s.lock()
        .map_err(|_| "Screen color control is unavailable. Restart the app.".into())
}
// Tauri executes synchronous commands on the UI thread. Any command that may
// wait for the tracker or SQLite lock must run on the async runtime so the
// native window keeps processing messages.
#[tauri::command(async)]
fn snapshot(state: tauri::State<State>, start: i64, end: i64) -> Result<Snapshot, String> {
    lock(&state)?.snapshot(start, end)
}
#[derive(Serialize)]
struct MiniTimerState {
    remaining: i64,
    paused: bool,
    name: String,
}
#[tauri::command(async)]
fn mini_timer(state: tauri::State<State>) -> Result<Option<MiniTimerState>, String> {
    Ok(lock(&state)?.running.as_ref().map(|focus| MiniTimerState {
        remaining: (focus.planned - focus.elapsed).max(0),
        paused: focus.paused,
        name: focus.name.clone(),
    }))
}
#[tauri::command]
fn open_focus(app: tauri::AppHandle) {
    show(&app, "Focus");
}
#[tauri::command(async)]
fn save_settings(state: tauri::State<State>, settings: Settings) -> Result<(), String> {
    lock(&state)?.update_settings(settings)
}
#[tauri::command(async)]
fn pause_tracking(state: tauri::State<State>, minutes: Option<i64>) -> Result<(), String> {
    lock(&state)?.pause(minutes)
}
#[tauri::command(async)]
fn resume_tracking(state: tauri::State<State>) -> Result<(), String> {
    lock(&state)?.resume()
}
#[tauri::command(async)]
fn start_focus(
    state: tauri::State<State>,
    color: tauri::State<ColorState>,
    input: FocusInput,
) -> Result<Focus, String> {
    let uses_grayscale = input.grayscale;
    if uses_grayscale {
        lock_color(&color)?.set_grayscale(true)?;
    }
    match lock(&state)?.start_focus(input) {
        Ok(focus) => Ok(focus),
        Err(error) => {
            if uses_grayscale {
                let _ = lock_color(&color).and_then(|mut c| c.set_grayscale(false));
            }
            Err(error)
        }
    }
}
#[tauri::command(async)]
fn focus_action(
    state: tauri::State<State>,
    color: tauri::State<ColorState>,
    action: String,
) -> Result<(), String> {
    let uses_grayscale = lock(&state)?
        .running
        .as_ref()
        .is_some_and(|focus| focus.grayscale);
    if action == "resume" && uses_grayscale {
        lock_color(&color)?.set_grayscale(true)?;
    }
    if let Err(error) = lock(&state)?.focus_action(&action) {
        if action == "resume" && uses_grayscale {
            let _ = lock_color(&color).and_then(|mut c| c.set_grayscale(false));
        }
        return Err(error);
    }
    if uses_grayscale && matches!(action.as_str(), "pause" | "end") {
        lock_color(&color)?.set_grayscale(false)?;
    }
    Ok(())
}
#[tauri::command(async)]
fn set_focus_grayscale(
    state: tauri::State<State>,
    color: tauri::State<ColorState>,
    enabled: bool,
) -> Result<(), String> {
    lock_color(&color)?.set_grayscale(enabled)?;
    if let Err(error) = lock(&state)?.set_focus_grayscale(enabled) {
        let _ = lock_color(&color).and_then(|mut c| c.set_grayscale(!enabled));
        return Err(error);
    }
    Ok(())
}
#[tauri::command(async)]
fn save_app(state: tauri::State<State>, app: Application) -> Result<(), String> {
    lock(&state)?.save_app(app)
}
#[tauri::command(async)]
fn reflect(
    state: tauri::State<State>,
    id: i64,
    status: String,
    notes: String,
) -> Result<(), String> {
    lock(&state)?.reflect(id, status, notes)
}
#[tauri::command(async)]
fn session_activity(state: tauri::State<State>, id: i64) -> Result<Vec<Slice>, String> {
    let mut s = lock(&state)?;
    s.flush()?;
    s.store.focus_slices(id)
}
#[tauri::command(async)]
fn delete_history(state: tauri::State<State>, confirmation: String) -> Result<(), String> {
    if confirmation != "DELETE" {
        return Err("Type DELETE to confirm".into());
    }
    lock(&state)?.delete_history()
}
#[tauri::command]
async fn export_data(
    app: tauri::AppHandle,
    state: tauri::State<'_, State>,
    format: String,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    if format != "json" && format != "csv" {
        return Err("Choose JSON or CSV".into());
    }
    let data = {
        let mut s = lock(&state)?;
        s.flush()?;
        s.store.export()?
    };
    // Run native dialog on a blocking worker, never with the tracking mutex held.
    tauri::async_runtime::spawn_blocking(move || {
        let path=app.dialog().file().set_file_name(format!("focus-tracker-{}.{}",chrono::Local::now().format("%Y-%m-%d"),format)).add_filter("Export",&[format.as_str()]).blocking_save_file();
        let Some(path)=path else{return Ok(None);};
        let path=path.into_path().map_err(|e|e.to_string())?;
        let text=if format=="json"{serde_json::to_string_pretty(&data).map_err(|e|e.to_string())?}else{
            let rows:Vec<Slice>=serde_json::from_value(data["activity_sessions"].clone()).map_err(|e|e.to_string())?;
            let escape=|text:&str|{let safe=if text.starts_with(['=','+','-','@','\t','\r']){format!("'{text}")}else{text.into()};format!("\"{}\"",safe.replace('"',"\"\""))};
            let mut csv="started_at_utc,ended_at_utc,duration_ms,process,window_title,idle,focus_session_id,focus_classification\r\n".to_string();
            for r in rows {csv.push_str(&format!("{},{},{},{},{},{},{},{}\r\n",r.start,r.end,r.duration(),escape(r.process.as_deref().unwrap_or("")),escape(r.title.as_deref().unwrap_or("")),r.idle,r.focus_id.map(|i|i.to_string()).unwrap_or_default(),r.focus_kind.unwrap_or_default()));}csv
        };
        std::fs::write(&path,text).map_err(|e|e.to_string())?;Ok(Some(path.display().to_string()))
    }).await.map_err(|e|e.to_string())?
}
fn show(app: &tauri::AppHandle, page: &str) {
    if let Some(mini) = app.get_webview_window("mini") {
        let _ = mini.hide();
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = w.emit("navigate", page);
    }
}
fn sync_mini_timer(app: &tauri::AppHandle, running: bool) -> Result<(), String> {
    if !running && app.get_webview_window("mini").is_none() {
        return Ok(());
    }
    let Some(main) = app.get_webview_window("main") else {
        return Ok(());
    };
    let main_hidden = !main.is_visible().map_err(|e| e.to_string())?
        || main.is_minimized().map_err(|e| e.to_string())?;
    if !running || !main_hidden {
        if let Some(mini) = app.get_webview_window("mini") {
            if mini.is_visible().map_err(|e| e.to_string())? {
                mini.hide().map_err(|e| e.to_string())?;
            }
        }
        return Ok(());
    }
    if let Some(mini) = app.get_webview_window("mini") {
        if !mini.is_visible().map_err(|e| e.to_string())? {
            mini.show().map_err(|e| e.to_string())?;
        }
        return Ok(());
    }

    let mut builder = tauri::WebviewWindowBuilder::new(
        app,
        "mini",
        tauri::WebviewUrl::App("index.html#mini".into()),
    )
    .title("Focus timer")
    .inner_size(184.0, 72.0)
    .resizable(false)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(false);
    if let Ok(Some(monitor)) = main.current_monitor() {
        let work = monitor.work_area();
        let scale = monitor.scale_factor();
        builder = builder.position(
            (work.position.x as f64 + work.size.width as f64) / scale - 204.0,
            work.position.y as f64 / scale + 20.0,
        );
    }
    builder.build().map_err(|e| e.to_string())?;
    Ok(())
}
fn notify(app: &tauri::AppHandle, message: &str) {
    let _ = app.emit("notice", message);
    // Small non-activating reminder works without accounts or Windows notification permissions.
    if app.get_webview_window("reminder").is_none() {
        let mut builder = tauri::WebviewWindowBuilder::new(
            app,
            "reminder",
            tauri::WebviewUrl::App("index.html#reminder".into()),
        )
        .title("Focus Tracker reminder")
        .inner_size(380.0, 180.0)
        .resizable(false)
        .always_on_top(true)
        .focused(false)
        .skip_taskbar(true);
        if let Some(main) = app.get_webview_window("main") {
            if let Ok(Some(monitor)) = main.current_monitor() {
                let pos = monitor.position();
                let size = monitor.size();
                let scale = monitor.scale_factor();
                builder = builder.position(
                    (pos.x as f64 + size.width as f64) / scale - 405.0,
                    (pos.y as f64 + size.height as f64) / scale - 245.0,
                );
            }
        }
        if let Ok(w) = builder.build() {
            let m = message.to_owned();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(900));
                let _ = w.emit("notice", m);
                std::thread::sleep(std::time::Duration::from_secs(9));
                let _ = w.close();
            });
        }
    }
}
fn main() {
    if !platform::single_instance() {
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let args: Vec<String> = std::env::args().collect();
            let dir = args
                .windows(2)
                .find(|a| a[0] == "--data-dir")
                .map(|a| std::path::PathBuf::from(&a[1]))
                .unwrap_or(app.path().app_local_data_dir()?);
            std::fs::create_dir_all(&dir)?;
            let service =
                Service::open(&dir.join("activity.sqlite")).map_err(std::io::Error::other)?;
            app.manage(Mutex::new(service));
            app.manage(Mutex::new(platform::ScreenColor::default()));
            let open = MenuItem::with_id(app, "open", "Open Dashboard", true, None::<&str>)?;
            let focus = MenuItem::with_id(app, "focus", "Start Focus Session", true, None::<&str>)?;
            let pause = MenuItem::with_id(app, "pause", "Pause Tracking", true, None::<&str>)?;
            let resume = MenuItem::with_id(app, "resume", "Resume Tracking", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Focus Tracker", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &focus, &pause, &resume, &quit])?;
            let mut rgba = vec![0u8; 32 * 32 * 4];
            for y in 0..32i32 {
                for x in 0..32i32 {
                    let i = ((y * 32 + x) * 4) as usize;
                    let d = (x - 16).pow(2) + (y - 16).pow(2);
                    if (55..190).contains(&d) {
                        rgba[i..i + 4].copy_from_slice(&[185, 226, 143, 255]);
                    }
                }
            }
            TrayIconBuilder::with_id("tracker")
                .icon(tauri::image::Image::new_owned(rgba, 32, 32))
                .tooltip("Focus Tracker — local and private")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = e
                    {
                        show(tray.app_handle(), "Dashboard");
                    }
                })
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "open" => show(app, "Dashboard"),
                    "focus" => show(app, "Focus"),
                    "quit" => {
                        let state = app.state::<State>();
                        let result = lock(&state).and_then(|mut s| {
                            if s.running.is_some() {
                                s.focus_action("end")?;
                            }
                            s.flush()
                        });
                        if let Err(e) = result {
                            notify(app, &format!("Could not save tracking data: {e}"));
                        } else {
                            if let Ok(mut color) = app.state::<ColorState>().lock() {
                                color.shutdown();
                            }
                            app.exit(0);
                        }
                    }
                    "pause" | "resume" => {
                        let state = app.state::<State>();
                        let result = lock(&state).and_then(|mut s| {
                            if e.id.as_ref() == "pause" {
                                s.pause(None)
                            } else {
                                s.resume()
                            }
                        });
                        if let Err(e) = result {
                            notify(app, &e);
                        }
                    }
                    _ => {}
                })
                .build(app)?;
            if std::env::args().any(|a| a == "--background")
                && app
                    .state::<State>()
                    .lock()
                    .map(|s| s.settings.onboarded)
                    .unwrap_or(false)
            {
                if let Some(w) = app.get_webview_window("main") {
                    w.hide()?;
                }
            }
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let mut previous_status = String::new();
                let mut last_color_error: Option<String> = None;
                let mut last_mini_error: Option<String> = None;
                loop {
                    let state = handle.state::<State>();
                    // Do not call event-loop APIs while holding app state. The UI
                    // may simultaneously be waiting for this lock via IPC.
                    let (mut notice, status, grayscale_desired, focus_running) = match state.lock()
                    {
                        Ok(mut s) => {
                            let mut notice = None;
                            if let Err(e) = s.poll() {
                                s.fail(e.clone());
                                notice = Some(format!("Tracking stopped: {e}"));
                            }
                            if s.settings.notifications {
                                notice = notice.or(s.notice.take());
                            } else {
                                s.notice = None;
                            }
                            let status = if s.error.is_some() {
                                "Error — open dashboard"
                            } else if !s.enabled() {
                                "Tracking paused"
                            } else if s.current.as_ref().is_some_and(|o| !o.available) {
                                "Locked / unavailable"
                            } else {
                                "Tracking active"
                            };
                            let grayscale_desired = s
                                .running
                                .as_ref()
                                .is_some_and(|focus| focus.grayscale && !focus.paused);
                            (
                                notice,
                                status.to_owned(),
                                grayscale_desired,
                                s.running.is_some(),
                            )
                        }
                        Err(_) => (
                            Some("Tracker unavailable after an internal error.".into()),
                            "Error — restart Focus Tracker".into(),
                            false,
                            false,
                        ),
                    };
                    let color_result = handle
                        .state::<ColorState>()
                        .lock()
                        .map_err(|_| "Screen color control is unavailable.".to_string())
                        .and_then(|mut color| color.set_grayscale(grayscale_desired));
                    match color_result {
                        Ok(()) => last_color_error = None,
                        Err(error) if last_color_error.as_deref() != Some(error.as_str()) => {
                            notice = Some(error.clone());
                            last_color_error = Some(error);
                        }
                        Err(_) => {}
                    }
                    match sync_mini_timer(&handle, focus_running) {
                        Ok(()) => last_mini_error = None,
                        Err(error) if last_mini_error.as_deref() != Some(error.as_str()) => {
                            notice = Some(format!("Could not show the mini timer: {error}"));
                            last_mini_error = Some(error);
                        }
                        Err(_) => {}
                    }
                    if status != previous_status {
                        if let Some(tray) = handle.tray_by_id("tracker") {
                            let _ = tray.set_tooltip(Some(format!("Focus Tracker — {status}")));
                        }
                        previous_status = status;
                    }
                    if let Some(message) = notice {
                        notify(&handle, &message);
                    }
                    std::thread::sleep(std::time::Duration::from_secs(1));
                }
            });
            Ok(())
        })
        .on_window_event(|w, e| {
            if w.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                    api.prevent_close();
                    let _ = w.hide();
                }
            } else if w.label() == "mini" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                    api.prevent_close();
                    show(w.app_handle(), "Focus");
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            snapshot,
            mini_timer,
            open_focus,
            save_settings,
            pause_tracking,
            resume_tracking,
            start_focus,
            focus_action,
            set_focus_grayscale,
            save_app,
            reflect,
            session_activity,
            delete_history,
            export_data
        ])
        .build(tauri::generate_context!())
        .expect("Unable to start Focus Tracker")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(s) = app.try_state::<State>() {
                    if let Ok(mut service) = s.lock() {
                        let _ = service.flush();
                    }
                }
                if let Some(color) = app.try_state::<ColorState>() {
                    if let Ok(mut color) = color.lock() {
                        color.shutdown();
                    }
                }
            }
        });
}
