use crate::{
    model::*,
    platform,
    store::{Result, Store},
    tracker::Tracker,
};
use serde::Serialize;
use std::{collections::HashMap, path::Path};

#[derive(Serialize)]
pub struct Snapshot {
    pub settings: Settings,
    pub apps: Vec<Application>,
    pub slices: Vec<Slice>,
    pub focuses: Vec<Focus>,
    pub running: Option<Focus>,
    pub current: Option<Observation>,
    pub database: String,
    pub error: Option<String>,
}
pub struct Service {
    pub store: Store,
    pub settings: Settings,
    pub running: Option<Focus>,
    pub current: Option<Observation>,
    pub error: Option<String>,
    tracker: Tracker,
    pending: Vec<Slice>,
    apps: HashMap<String, Application>,
    last_flush: std::time::Instant,
    database: String,
    last_reminder: i64,
    pub notice: Option<String>,
    last_clock: Option<(i64, std::time::Instant)>,
}
impl Service {
    pub fn open(path: &Path) -> Result<Self> {
        let store = Store::open(path)?;
        let settings = store.settings()?;
        settings.validate()?;
        // A persisted running session is interrupted at its last observed checkpoint, never at restart time.
        for mut f in store.focuses()? {
            if f.status == "running" {
                f.status = "interrupted".into();
                f.paused = false;
                let rows = store.focus_slices(f.id)?;
                f.end = Some(rows.last().map(|s| s.end).unwrap_or(f.start));
                store.save_focus(&f)?;
            }
        }
        let apps = store
            .apps()?
            .into_iter()
            .map(|a| (a.process.clone(), a))
            .collect();
        let watermark = store
            .conn
            .query_row(
                "SELECT COALESCE(MAX(ended_at),0) FROM activity_sessions",
                [],
                |r| r.get::<_, i64>(0),
            )
            .map_err(|e| e.to_string())?;
        Ok(Self {
            store,
            settings,
            running: None,
            current: None,
            error: None,
            tracker: Tracker::with_watermark(watermark),
            pending: vec![],
            apps,
            last_flush: std::time::Instant::now(),
            database: path.display().to_string(),
            last_reminder: 0,
            notice: None,
            last_clock: None,
        })
    }
    pub fn enabled(&self) -> bool {
        self.settings.onboarded && self.settings.tracking_enabled && self.error.is_none()
    }
    pub fn poll(&mut self) -> Result<()> {
        let now = platform::now();
        let instant = std::time::Instant::now();
        if let Some((wall, mono)) = self.last_clock {
            if ((now - wall) - instant.duration_since(mono).as_millis() as i64).abs() > 250 {
                self.tracker.reset();
            }
        }
        self.last_clock = Some((now, instant));
        if self.settings.pause_until.is_some_and(|until| now >= until) {
            let mut s = self.settings.clone();
            s.tracking_enabled = true;
            s.pause_until = None;
            self.update_settings(s)?;
        }
        if !self.enabled() {
            self.current = None;
            self.tracker.reset();
            return Ok(());
        }
        let o = platform::sample(self.settings.detailed);
        self.observe(o)
    }
    pub fn observe(&mut self, o: Observation) -> Result<()> {
        if !self.enabled() {
            self.tracker.reset();
            self.current = None;
            return Ok(());
        }
        let now = o.at;
        if let Some(p) = &o.process {
            self.apps.entry(p.clone()).or_insert_with(|| application(p));
        }
        let slices = self.tracker.tick(o.clone(), self.settings.idle_threshold);
        self.current = Some(o);
        for mut s in slices {
            let mut completed = false;
            let mut tail = None;
            if let Some(f) = &mut self.running {
                if !f.paused {
                    let remaining = (f.planned - f.elapsed).max(0);
                    if s.duration() > remaining {
                        let mut rest = s.clone();
                        rest.start = s.start + remaining;
                        s.end = rest.start;
                        tail = Some(rest);
                    }
                    s.focus_id = Some(f.id);
                    let p = s.process.as_deref().unwrap_or("");
                    let rating = self
                        .apps
                        .get(p)
                        .map(|a| a.rating.as_str())
                        .unwrap_or("neutral");
                    let kind = if s.idle {
                        "idle"
                    } else if f.distracting.iter().any(|a| a == p) {
                        "distracting"
                    } else if f.allowed.iter().any(|a| a == p) {
                        "focused"
                    } else if rating == "distracting" {
                        "distracting"
                    } else if rating == "productive" {
                        "focused"
                    } else {
                        "neutral"
                    };
                    s.focus_kind = Some(kind.into());
                    f.elapsed += s.duration();
                    if kind == "distracting" && now - self.last_reminder >= 60_000 {
                        self.notice =
                            Some(format!("You're in a focus session. Return to: {}", f.name));
                        self.last_reminder = now;
                    }
                    if f.elapsed >= f.planned {
                        f.status = "complete".into();
                        f.end = Some(s.end);
                        completed = true;
                    }
                }
            }
            if s.duration() > 0 {
                self.append(s);
            }
            if completed {
                self.flush()?;
                self.running = None;
                self.notice = Some("Focus session complete. Take a moment to reflect.".into());
            }
            if let Some(rest) = tail {
                self.append(rest);
            }
        }
        if self.last_flush.elapsed().as_millis() >= 30_000 || self.pending.len() > 120 {
            self.flush()?;
        }
        Ok(())
    }
    fn append(&mut self, s: Slice) {
        if let Some(last) = self.pending.last_mut() {
            if last.end == s.start
                && s.end - last.start <= 30_000
                && last.process == s.process
                && last.title == s.title
                && last.idle == s.idle
                && last.focus_id == s.focus_id
                && last.focus_kind == s.focus_kind
            {
                last.end = s.end;
                return;
            }
        }
        self.pending.push(s);
    }
    pub fn flush(&mut self) -> Result<()> {
        self.store.flush(&self.pending, self.running.as_ref())?;
        self.pending.clear();
        self.last_flush = std::time::Instant::now();
        Ok(())
    }
    pub fn fail(&mut self, message: String) {
        self.error = Some(message);
        self.current = None;
        self.tracker.reset();
    }
    pub fn update_settings(&mut self, mut s: Settings) -> Result<()> {
        s.validate()?;
        if !s.onboarded {
            s.tracking_enabled = false;
        }
        self.flush()?;
        if s.startup_enabled != self.settings.startup_enabled {
            platform::set_startup(s.startup_enabled)?;
        }
        // Settings are committed before sampling resumes. No observations are made while paused.
        self.store.save_settings(&s)?;
        if !s.tracking_enabled {
            if let Some(f) = &mut self.running {
                f.paused = true;
                self.store.save_focus(f)?;
            }
        }
        self.settings = s;
        self.current = None;
        self.tracker.reset();
        self.error = None;
        Ok(())
    }
    pub fn pause(&mut self, minutes: Option<i64>) -> Result<()> {
        if minutes.is_some_and(|m| ![15, 30, 60].contains(&m)) {
            return Err("Invalid pause duration".into());
        }
        let mut s = self.settings.clone();
        s.tracking_enabled = false;
        s.pause_until = minutes.map(|m| platform::now() + m * 60_000);
        self.update_settings(s)
    }
    pub fn resume(&mut self) -> Result<()> {
        let mut s = self.settings.clone();
        s.tracking_enabled = true;
        s.pause_until = None;
        self.update_settings(s)
    }
    pub fn start_focus(&mut self, input: FocusInput) -> Result<Focus> {
        if !self.enabled() {
            return Err("Resume tracking before starting a focus session".into());
        }
        if self.running.is_some() {
            return Err("A focus session is already running".into());
        }
        if input.name.trim().is_empty()
            || input.name.len() > 200
            || input.goal.len() > 2000
            || !input.minutes.is_finite()
            || !(1.0..=720.0).contains(&input.minutes)
        {
            return Err("Enter a name and duration between 1 and 720 minutes".into());
        }
        self.flush()?;
        self.tracker.reset();
        let f = self.store.new_focus(Focus {
            id: 0,
            name: input.name.trim().into(),
            goal: input.goal,
            start: platform::now(),
            end: None,
            planned: (input.minutes * 60_000.0).round() as i64,
            elapsed: 0,
            paused: false,
            status: "running".into(),
            allowed: input.allowed,
            distracting: input.distracting,
            penalty: self.settings.switch_penalty,
            goal_status: String::new(),
            notes: String::new(),
            grayscale: input.grayscale,
        })?;
        self.running = Some(f.clone());
        Ok(f)
    }
    pub fn focus_action(&mut self, action: &str) -> Result<()> {
        self.flush()?;
        let f = self.running.as_mut().ok_or("No active focus session")?;
        match action {
            "pause" => f.paused = true,
            "resume" => {
                if !self.settings.tracking_enabled {
                    return Err("Resume tracking first".into());
                }
                f.paused = false;
            }
            "end" => {
                f.status = "ended".into();
                f.end = Some(platform::now());
                f.paused = false;
            }
            _ => return Err("Unknown focus action".into()),
        }
        self.store.save_focus(f)?;
        if action == "end" {
            self.running = None;
        }
        self.tracker.reset();
        Ok(())
    }
    pub fn set_focus_grayscale(&mut self, enabled: bool) -> Result<()> {
        let f = self.running.as_mut().ok_or("No active focus session")?;
        f.grayscale = enabled;
        self.store.save_focus(f)
    }
    pub fn reflect(&mut self, id: i64, status: String, notes: String) -> Result<()> {
        if !["yes", "partially", "no"].contains(&status.as_str()) || notes.len() > 10000 {
            return Err("Choose a valid goal outcome and a note under 10,000 characters".into());
        }
        let mut f = self
            .store
            .focuses()?
            .into_iter()
            .find(|f| f.id == id)
            .ok_or("Session not found")?;
        if f.status == "running" {
            return Err("End the session before reflecting".into());
        }
        f.goal_status = status;
        f.notes = notes;
        self.store.save_focus(&f)
    }
    pub fn save_app(&mut self, a: Application) -> Result<()> {
        if !["productive", "neutral", "distracting"].contains(&a.rating.as_str())
            || ![
                "Productive",
                "Communication",
                "Entertainment",
                "Browsing",
                "Utilities",
                "Uncategorized",
            ]
            .contains(&a.category.as_str())
            || a.name.trim().is_empty()
            || a.name.len() > 200
        {
            return Err("Invalid application classification".into());
        }
        if !self.apps.contains_key(&a.process) {
            return Err("Application has not been observed".into());
        }
        self.store.save_app(&a)?;
        self.apps.insert(a.process.clone(), a);
        Ok(())
    }
    pub fn snapshot(&self, start: i64, end: i64) -> Result<Snapshot> {
        if end <= start || end - start > 366 * 86_400_000 {
            return Err("Select a range of 1 to 366 days".into());
        }
        let mut slices = self.store.slices(start, end)?;
        slices.extend(
            self.pending
                .iter()
                .filter(|s| s.end > start && s.start < end)
                .cloned(),
        );
        // Durable checkpoints create short database rows by design. Collapse
        // compatible neighbors before IPC so dashboard refresh cost follows
        // actual context switches instead of total time the app has run.
        slices = collapse_slices(slices);
        let mut focuses = self.store.focuses()?;
        if let Some(f) = &self.running {
            if let Some(stored) = focuses.iter_mut().find(|s| s.id == f.id) {
                *stored = f.clone();
            }
        }
        let mut apps: Vec<_> = self.apps.values().cloned().collect();
        apps.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(Snapshot {
            settings: self.settings.clone(),
            apps,
            slices,
            focuses,
            running: self.running.clone(),
            current: self.current.clone(),
            database: self.database.clone(),
            error: self.error.clone(),
        })
    }
    pub fn delete_history(&mut self) -> Result<()> {
        if self.running.is_some() {
            return Err("End the focus session before deleting history".into());
        }
        self.flush()?;
        self.store.delete_history()?;
        self.tracker.reset();
        Ok(())
    }
}

fn collapse_slices(slices: Vec<Slice>) -> Vec<Slice> {
    let mut collapsed: Vec<Slice> = Vec::with_capacity(slices.len());
    for slice in slices {
        if let Some(last) = collapsed.last_mut() {
            if last.end == slice.start
                && last.process == slice.process
                && last.title == slice.title
                && last.idle == slice.idle
                && last.focus_id == slice.focus_id
                && last.focus_kind == slice.focus_kind
            {
                last.end = slice.end;
                continue;
            }
        }
        collapsed.push(slice);
    }
    collapsed
}

#[cfg(test)]
mod tests {
    use super::*;
    fn service() -> Service {
        let path = std::env::temp_dir().join(format!(
            "focus-test-{}-{}.sqlite",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let mut s = Service::open(&path).unwrap();
        s.settings.onboarded = true;
        s.settings.tracking_enabled = true;
        s
    }
    fn o(at: i64, p: &str) -> Observation {
        Observation {
            at,
            process: Some(p.into()),
            title: None,
            idle_ms: 0,
            available: true,
        }
    }
    #[test]
    fn focus_rules_and_checkpoint_are_atomic() {
        let mut s = service();
        let f = s
            .start_focus(FocusInput {
                name: "Test".into(),
                goal: "".into(),
                minutes: 1.0,
                allowed: vec!["chrome.exe".into()],
                distracting: vec![],
                grayscale: false,
            })
            .unwrap();
        s.observe(o(1000, "chrome.exe")).unwrap();
        s.observe(o(2000, "steam.exe")).unwrap();
        s.observe(o(3000, "steam.exe")).unwrap();
        s.flush().unwrap();
        let rows = s.store.focus_slices(f.id).unwrap();
        assert_eq!(rows[0].focus_kind.as_deref(), Some("focused"));
        assert_eq!(rows[1].focus_kind.as_deref(), Some("distracting"));
        assert_eq!(s.store.focuses().unwrap()[0].elapsed, 2000);
    }
    #[test]
    fn paused_tracking_collects_nothing() {
        let mut s = service();
        s.observe(o(1000, "a")).unwrap();
        s.pause(None).unwrap();
        s.observe(o(2000, "secret")).unwrap();
        assert!(s.current.is_none());
        assert!(s.pending.is_empty());
        assert!(!s.apps.contains_key("secret"));
    }
    #[test]
    fn focus_completion_splits_exact_boundary() {
        let mut s = service();
        s.start_focus(FocusInput {
            name: "Test".into(),
            goal: "".into(),
            minutes: 1.0,
            allowed: vec!["a".into()],
            distracting: vec![],
            grayscale: false,
        })
        .unwrap();
        s.running.as_mut().unwrap().planned = 1500;
        s.observe(o(1000, "a")).unwrap();
        s.observe(o(2000, "a")).unwrap();
        s.observe(o(3000, "a")).unwrap();
        assert!(s.running.is_none());
        let f = s.store.focuses().unwrap().remove(0);
        assert_eq!(f.elapsed, 1500);
        assert_eq!(f.end, Some(2500));
        assert_eq!(s.pending.last().unwrap().focus_id, None);
    }
    #[test]
    fn crash_recovery_ends_at_checkpoint() {
        let mut s = service();
        s.start_focus(FocusInput {
            name: "Test".into(),
            goal: "".into(),
            minutes: 1.0,
            allowed: vec![],
            distracting: vec![],
            grayscale: false,
        })
        .unwrap();
        s.observe(o(1000, "a")).unwrap();
        s.observe(o(2000, "a")).unwrap();
        s.flush().unwrap();
        let path = s.database.clone();
        drop(s);
        let s = Service::open(Path::new(&path)).unwrap();
        let f = &s.store.focuses().unwrap()[0];
        assert_eq!(f.status, "interrupted");
        assert_eq!(f.end, Some(2000));
        assert_eq!(f.elapsed, 1000);
    }

    #[test]
    fn snapshot_collapses_durable_checkpoints_before_ipc() {
        let mut s = service();
        let rows: Vec<_> = (0..10_000)
            .map(|i| Slice {
                start: i * 1_000,
                end: (i + 1) * 1_000,
                process: Some("afterfx.exe".into()),
                title: None,
                idle: false,
                focus_id: None,
                focus_kind: None,
            })
            .collect();
        s.store.flush(&rows, None).unwrap();
        let snapshot = s.snapshot(0, 10_000_000).unwrap();
        assert_eq!(snapshot.slices.len(), 1);
        assert_eq!(snapshot.slices[0].duration(), 10_000_000);
    }
}
