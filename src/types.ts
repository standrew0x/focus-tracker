export interface Settings {
  onboarded: boolean;
  tracking_enabled: boolean;
  pause_until: number | null;
  idle_threshold: number;
  daily_focus_target: number;
  detailed: boolean;
  startup_enabled: boolean;
  notifications: boolean;
  switch_penalty: number;
  appearance: string;
  grayscale_during_focus: boolean;
}
export interface Application {
  process: string;
  name: string;
  category: string;
  rating: string;
}
export interface Slice {
  start: number;
  end: number;
  process: string | null;
  title: string | null;
  idle: boolean;
  focus_id: number | null;
  focus_kind: string | null;
}
export interface Focus {
  id: number;
  name: string;
  goal: string;
  start: number;
  end: number | null;
  planned: number;
  elapsed: number;
  paused: boolean;
  status: string;
  allowed: string[];
  distracting: string[];
  penalty: number;
  goal_status: string;
  notes: string;
  grayscale: boolean;
}
export interface Snapshot {
  settings: Settings;
  apps: Application[];
  slices: Slice[];
  focuses: Focus[];
  running: Focus | null;
  current: {
    at: number;
    process: string | null;
    idle_ms: number;
    available: boolean;
  } | null;
  database: string;
  error: string | null;
}
export const defaults: Settings = {
  onboarded: false,
  tracking_enabled: false,
  pause_until: null,
  idle_threshold: 300000,
  daily_focus_target: 14400000,
  detailed: false,
  startup_enabled: false,
  notifications: true,
  switch_penalty: 0,
  appearance: "dark",
  grayscale_during_focus: false,
};
export const empty: Snapshot = {
  settings: defaults,
  apps: [],
  slices: [],
  focuses: [],
  running: null,
  current: null,
  database: "Available in the desktop app",
  error: null,
};
