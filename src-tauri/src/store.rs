use crate::model::*;
use rusqlite::{params, Connection};
use serde_json::{json, Value};
use std::path::Path;
pub type Result<T> = std::result::Result<T, String>;
pub struct Store {
    pub conn: Connection,
}
impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        Self::from_connection(Connection::open(path).map_err(|e| e.to_string())?)
    }
    pub fn from_connection(conn: Connection) -> Result<Self> {
        conn.busy_timeout(std::time::Duration::from_secs(5))
            .map_err(|e| e.to_string())?;
        conn.execute_batch(
            "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;",
        )
        .map_err(|e| e.to_string())?;
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        if version > 1 {
            return Err("Database is newer than this application. Upgrade Focus Tracker.".into());
        }
        if version < 1 {
            conn.execute_batch(&format!(
                "BEGIN IMMEDIATE; {} PRAGMA user_version=1; COMMIT;",
                include_str!("../migrations/001_initial.sql")
            ))
            .map_err(|e| e.to_string())?;
        }
        Ok(Self { conn })
    }
    pub fn settings(&self) -> Result<Settings> {
        use rusqlite::OptionalExtension;
        let text: Option<String> = self
            .conn
            .query_row("SELECT data FROM user_settings WHERE id=1", [], |r| {
                r.get(0)
            })
            .optional()
            .map_err(|e| e.to_string())?;
        match text {
            Some(s) => serde_json::from_str(&s).map_err(|e| e.to_string()),
            None => Ok(Settings::default()),
        }
    }
    pub fn save_settings(&self, s: &Settings) -> Result<()> {
        self.conn.execute("INSERT INTO user_settings VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET data=excluded.data",[serde_json::to_string(s).map_err(|e|e.to_string())?]).map_err(|e|e.to_string())?;
        Ok(())
    }
    pub fn apps(&self) -> Result<Vec<Application>> {
        let mut q = self
            .conn
            .prepare("SELECT process,name,category,rating FROM applications ORDER BY name")
            .map_err(|e| e.to_string())?;
        let rows = q
            .query_map([], |r| {
                Ok(Application {
                    process: r.get(0)?,
                    name: r.get(1)?,
                    category: r.get(2)?,
                    rating: r.get(3)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }
    pub fn save_app(&self, a: &Application) -> Result<()> {
        self.conn.execute("INSERT INTO applications VALUES(?1,?2,?3,?4,?5) ON CONFLICT(process) DO UPDATE SET name=excluded.name,category=excluded.category,rating=excluded.rating",params![a.process,a.name,a.category,a.rating,crate::platform::now()]).map_err(|e|e.to_string())?;
        Ok(())
    }
    pub fn flush(&mut self, slices: &[Slice], focus: Option<&Focus>) -> Result<()> {
        let tx = self.conn.transaction().map_err(|e| e.to_string())?;
        for s in slices {
            if let Some(p) = &s.process {
                let a = application(p);
                tx.execute(
                    "INSERT OR IGNORE INTO applications VALUES(?1,?2,?3,?4,?5)",
                    params![p, a.name, a.category, a.rating, s.start],
                )
                .map_err(|e| e.to_string())?;
            }
            tx.execute("INSERT INTO activity_sessions(started_at,ended_at,process,window_title,idle,focus_id,focus_kind) VALUES(?1,?2,?3,?4,?5,?6,?7)",params![s.start,s.end,s.process,s.title,s.idle,s.focus_id,s.focus_kind]).map_err(|e|e.to_string())?;
        }
        if let Some(f) = focus {
            tx.execute(
                "UPDATE focus_sessions SET data=?1 WHERE id=?2",
                params![serde_json::to_string(f).map_err(|e| e.to_string())?, f.id],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())
    }
    pub fn slices(&self, start: i64, end: i64) -> Result<Vec<Slice>> {
        let mut q=self.conn.prepare("SELECT started_at,ended_at,process,window_title,idle,focus_id,focus_kind FROM activity_sessions WHERE ended_at>?1 AND started_at<?2 ORDER BY started_at").map_err(|e|e.to_string())?;
        let rows = q
            .query_map(params![start, end], |r| {
                Ok(Slice {
                    start: r.get(0)?,
                    end: r.get(1)?,
                    process: r.get(2)?,
                    title: r.get(3)?,
                    idle: r.get(4)?,
                    focus_id: r.get(5)?,
                    focus_kind: r.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }
    pub fn focus_slices(&self, id: i64) -> Result<Vec<Slice>> {
        let mut q=self.conn.prepare("SELECT started_at,ended_at,process,window_title,idle,focus_id,focus_kind FROM activity_sessions WHERE focus_id=?1 ORDER BY started_at").map_err(|e|e.to_string())?;
        let rows = q
            .query_map([id], |r| {
                Ok(Slice {
                    start: r.get(0)?,
                    end: r.get(1)?,
                    process: r.get(2)?,
                    title: r.get(3)?,
                    idle: r.get(4)?,
                    focus_id: r.get(5)?,
                    focus_kind: r.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }
    pub fn focuses(&self) -> Result<Vec<Focus>> {
        let mut q = self
            .conn
            .prepare("SELECT data FROM focus_sessions ORDER BY id DESC")
            .map_err(|e| e.to_string())?;
        let rows = q
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        rows.map(|r| {
            serde_json::from_str(&r.map_err(|e| e.to_string())?).map_err(|e| e.to_string())
        })
        .collect()
    }
    pub fn new_focus(&mut self, mut f: Focus) -> Result<Focus> {
        let tx = self.conn.transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "INSERT INTO focus_sessions(data) VALUES(?1)",
            [serde_json::to_string(&f).map_err(|e| e.to_string())?],
        )
        .map_err(|e| e.to_string())?;
        f.id = tx.last_insert_rowid();
        tx.execute(
            "UPDATE focus_sessions SET data=?1 WHERE id=?2",
            params![serde_json::to_string(&f).map_err(|e| e.to_string())?, f.id],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(f)
    }
    pub fn save_focus(&self, f: &Focus) -> Result<()> {
        self.conn
            .execute(
                "UPDATE focus_sessions SET data=?1 WHERE id=?2",
                params![serde_json::to_string(f).map_err(|e| e.to_string())?, f.id],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    pub fn export(&self) -> Result<Value> {
        Ok(
            json!({"format_version":1,"exported_at":crate::platform::now(),"applications":self.apps()?,"activity_sessions":self.slices(0,i64::MAX)?,"focus_sessions":self.focuses()?,"settings":self.settings()?}),
        )
    }
    pub fn delete_history(&self) -> Result<()> {
        self.conn.execute_batch("BEGIN IMMEDIATE; DELETE FROM activity_sessions; DELETE FROM focus_sessions; COMMIT; PRAGMA wal_checkpoint(TRUNCATE); VACUUM;").map_err(|e|e.to_string())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn migration_roundtrip_and_recovery_data() {
        let mut db = Store::from_connection(Connection::open_in_memory().unwrap()).unwrap();
        assert!(!db.settings().unwrap().onboarded);
        let s = Slice {
            start: 1,
            end: 1001,
            process: Some("chrome.exe".into()),
            title: None,
            idle: false,
            focus_id: None,
            focus_kind: None,
        };
        db.flush(&[s.clone()], None).unwrap();
        assert_eq!(db.slices(500, 2000).unwrap(), vec![s]);
        assert_eq!(db.apps().unwrap()[0].name, "Google Chrome");
        assert_eq!(db.slices(1001, 2000).unwrap().len(), 0);
    }
    #[test]
    fn invalid_batch_rolls_back() {
        let mut db = Store::from_connection(Connection::open_in_memory().unwrap()).unwrap();
        let s = Slice {
            start: 100,
            end: 50,
            process: Some("a".into()),
            title: None,
            idle: false,
            focus_id: None,
            focus_kind: None,
        };
        assert!(db.flush(&[s], None).is_err());
        assert!(db.apps().unwrap().is_empty());
    }
}
