CREATE TABLE applications (
  process TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
  rating TEXT NOT NULL CHECK(rating IN ('productive','neutral','distracting')),
  created_at INTEGER NOT NULL
);
CREATE TABLE focus_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL
);
CREATE TABLE activity_sessions (
  id INTEGER PRIMARY KEY, started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL,
  process TEXT REFERENCES applications(process), window_title TEXT,
  idle INTEGER NOT NULL CHECK(idle IN (0,1)),
  focus_id INTEGER REFERENCES focus_sessions(id), focus_kind TEXT,
  CHECK(ended_at > started_at), CHECK(ended_at-started_at <= 30000)
);
CREATE INDEX activity_time ON activity_sessions(started_at,ended_at);
CREATE INDEX activity_focus ON activity_sessions(focus_id);
CREATE TABLE user_settings (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
