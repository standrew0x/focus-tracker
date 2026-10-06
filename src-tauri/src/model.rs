use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub onboarded: bool,
    pub tracking_enabled: bool,
    pub pause_until: Option<i64>,
    pub idle_threshold: i64,
    pub daily_focus_target: i64,
    pub detailed: bool,
    pub startup_enabled: bool,
    pub notifications: bool,
    pub switch_penalty: f64,
    pub appearance: String,
    pub grayscale_during_focus: bool,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            onboarded: false,
            tracking_enabled: false,
            pause_until: None,
            idle_threshold: 300_000,
            daily_focus_target: 14_400_000,
            detailed: false,
            startup_enabled: false,
            notifications: true,
            switch_penalty: 0.0,
            appearance: "dark".into(),
            grayscale_during_focus: false,
        }
    }
}
impl Settings {
    pub fn validate(&self) -> Result<(), String> {
        if !(10_000..=3_600_000).contains(&self.idle_threshold) {
            return Err("Idle threshold must be 10 seconds to 60 minutes".into());
        }
        if !(60_000..=86_400_000).contains(&self.daily_focus_target) {
            return Err("Daily target must be 1 minute to 24 hours".into());
        }
        if !self.switch_penalty.is_finite() || !(0.0..=2.0).contains(&self.switch_penalty) {
            return Err("Switch penalty must be 0 to 2 percentage points".into());
        }
        if !["dark", "light"].contains(&self.appearance.as_str()) {
            return Err("Unknown appearance".into());
        }
        Ok(())
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Application {
    pub process: String,
    pub name: String,
    pub category: String,
    pub rating: String,
}
pub fn application(process: &str) -> Application {
    let (name, category, rating) = match process.to_lowercase().as_str() {
        "afterfx.exe" => ("Adobe After Effects", "Productive", "productive"),
        "adobe premiere pro.exe" => ("Adobe Premiere Pro", "Productive", "productive"),
        "resolve.exe" => ("DaVinci Resolve", "Productive", "productive"),
        "code.exe" => ("Visual Studio Code", "Productive", "productive"),
        "notion.exe" => ("Notion", "Productive", "productive"),
        "chrome.exe" => ("Google Chrome", "Browsing", "neutral"),
        "msedge.exe" => ("Microsoft Edge", "Browsing", "neutral"),
        "firefox.exe" => ("Firefox", "Browsing", "neutral"),
        "slack.exe" => ("Slack", "Communication", "neutral"),
        "discord.exe" => ("Discord", "Communication", "neutral"),
        "spotify.exe" => ("Spotify", "Entertainment", "neutral"),
        "steam.exe" => ("Steam", "Entertainment", "distracting"),
        "explorer.exe" => ("File Explorer", "Utilities", "neutral"),
        "focus-tracker.exe" => ("Focus Tracker", "Utilities", "neutral"),
        _ => (process.trim_end_matches(".exe"), "Uncategorized", "neutral"),
    };
    Application {
        process: process.to_owned(),
        name: name.into(),
        category: category.into(),
        rating: rating.into(),
    }
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Observation {
    pub at: i64,
    pub process: Option<String>,
    pub title: Option<String>,
    pub idle_ms: i64,
    pub available: bool,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Slice {
    pub start: i64,
    pub end: i64,
    pub process: Option<String>,
    pub title: Option<String>,
    pub idle: bool,
    pub focus_id: Option<i64>,
    pub focus_kind: Option<String>,
}
impl Slice {
    pub fn duration(&self) -> i64 {
        self.end - self.start
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Focus {
    pub id: i64,
    pub name: String,
    pub goal: String,
    pub start: i64,
    pub end: Option<i64>,
    pub planned: i64,
    pub elapsed: i64,
    pub paused: bool,
    pub status: String,
    pub allowed: Vec<String>,
    pub distracting: Vec<String>,
    pub penalty: f64,
    pub goal_status: String,
    pub notes: String,
    #[serde(default)]
    pub grayscale: bool,
}
#[derive(Clone, Debug, Deserialize)]
pub struct FocusInput {
    pub name: String,
    pub goal: String,
    pub minutes: f64,
    pub allowed: Vec<String>,
    pub distracting: Vec<String>,
    #[serde(default)]
    pub grayscale: bool,
}
pub fn score(focused: i64, elapsed: i64, switches: usize, penalty: f64) -> f64 {
    if elapsed <= 0 {
        return 0.0;
    }
    (100.0 * focused as f64 / elapsed as f64
        - (switches.saturating_sub(10) as f64 * penalty).min(20.0))
    .clamp(0.0, 100.0)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn score_is_transparent_and_bounded() {
        assert_eq!(score(87, 100, 0, 0.0), 87.0);
        assert_eq!(score(87, 100, 12, 1.0), 85.0);
        assert_eq!(score(0, 0, 0, 0.0), 0.0);
        assert_eq!(score(0, 10, 100, 2.0), 0.0);
    }
    #[test]
    fn older_focus_records_default_to_color() {
        let json = r#"{
            "id":1,"name":"Previous session","goal":"","start":1,"end":2,
            "planned":60000,"elapsed":1,"paused":false,"status":"ended",
            "allowed":[],"distracting":[],"penalty":0.0,
            "goal_status":"","notes":""
        }"#;
        let focus: Focus = serde_json::from_str(json).unwrap();
        assert!(!focus.grayscale);
    }
}
