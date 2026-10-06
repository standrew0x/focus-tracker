use crate::model::{Observation, Slice};

#[derive(Default)]
pub struct Tracker {
    previous: Option<Observation>,
    watermark: i64,
}
impl Tracker {
    pub fn with_watermark(watermark: i64) -> Self {
        Self {
            previous: None,
            watermark,
        }
    }
    pub fn reset(&mut self) {
        self.previous = None;
    }
    pub fn tick(&mut self, current: Observation, threshold: i64) -> Vec<Slice> {
        let previous = self.previous.replace(current.clone());
        let Some(prev) = previous else {
            self.watermark = self.watermark.max(current.at);
            return vec![];
        };
        let dt = current.at - prev.at;
        // Do not guess through suspend, lock, clock jumps, or inaccessible desktops.
        if dt <= 0
            || dt > 5_000
            || prev.at < self.watermark
            || !prev.available
            || !current.available
        {
            self.watermark = self.watermark.max(current.at);
            return vec![];
        }
        self.watermark = self.watermark.max(current.at);
        if prev.process.is_none() {
            return vec![];
        }
        let mut slices = vec![];
        let mut push = |start, end, idle| {
            if end > start {
                slices.push(Slice {
                    start,
                    end,
                    process: if idle { None } else { prev.process.clone() },
                    title: if idle { None } else { prev.title.clone() },
                    idle,
                    focus_id: None,
                    focus_kind: None,
                });
            }
        };
        if current.idle_ms < prev.idle_ms {
            // New input: previous idle ends at the observed last-input timestamp.
            if prev.idle_ms >= threshold {
                let resume = (current.at - current.idle_ms).clamp(prev.at, current.at);
                push(prev.at, resume, true);
                push(resume, current.at, false);
            } else {
                push(prev.at, current.at, false);
            }
        } else {
            let cutoff = (current.at - current.idle_ms + threshold).clamp(prev.at, current.at);
            push(prev.at, cutoff, false);
            push(cutoff, current.at, true);
        }
        slices
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn o(at: i64, app: &str, idle: i64) -> Observation {
        Observation {
            at,
            process: Some(app.into()),
            title: None,
            idle_ms: idle,
            available: true,
        }
    }
    #[test]
    fn foreground_not_process_lifetime() {
        let mut t = Tracker::default();
        assert!(t.tick(o(1000, "a", 0), 5000).is_empty());
        let a = t.tick(o(2000, "b", 0), 5000);
        assert_eq!(a[0].process.as_deref(), Some("a"));
        assert_eq!(a[0].duration(), 1000);
        assert_eq!(
            t.tick(o(3000, "b", 0), 5000)[0].process.as_deref(),
            Some("b")
        );
    }
    #[test]
    fn idle_crossing_and_resume_are_split() {
        let mut t = Tracker::default();
        t.tick(o(10000, "a", 4500), 5000);
        let s = t.tick(o(11000, "a", 5500), 5000);
        assert_eq!(s.len(), 2);
        assert_eq!(s[0].duration(), 500);
        assert!(s[1].idle);
        let r = t.tick(o(12000, "a", 250), 5000);
        assert_eq!(r[0].duration(), 750);
        assert!(r[0].idle);
        assert!(!r[1].idle);
    }
    #[test]
    fn sleep_lock_and_resume_do_not_invent_time() {
        let mut t = Tracker::default();
        t.tick(o(1000, "a", 0), 5000);
        assert!(t.tick(o(100000, "a", 0), 5000).is_empty());
        let mut locked = o(101000, "a", 0);
        locked.available = false;
        assert!(t.tick(locked, 5000).is_empty());
        assert!(t.tick(o(102000, "a", 0), 5000).is_empty());
        assert_eq!(t.tick(o(103000, "a", 0), 5000)[0].duration(), 1000);
    }
    #[test]
    fn backward_clock_never_overlaps() {
        let mut t = Tracker::default();
        t.tick(o(10000, "a", 0), 5000);
        t.tick(o(11000, "a", 0), 5000);
        assert!(t.tick(o(9000, "a", 0), 5000).is_empty());
        assert!(t.tick(o(10000, "a", 0), 5000).is_empty());
        assert!(t.tick(o(11000, "a", 0), 5000).is_empty());
        assert_eq!(t.tick(o(12000, "a", 0), 5000)[0].start, 11000);
    }
    #[test]
    fn pause_reset_has_no_backfill() {
        let mut t = Tracker::default();
        t.tick(o(1000, "a", 0), 5000);
        t.reset();
        assert!(t.tick(o(4000, "a", 0), 5000).is_empty());
    }
    #[test]
    fn midnight_is_a_normal_utc_interval() {
        let mut t = Tracker::default();
        t.tick(o(86_399_500, "a", 0), 5000);
        assert_eq!(t.tick(o(86_400_500, "a", 0), 5000)[0].duration(), 1000);
    }
}
