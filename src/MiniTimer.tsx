import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArrowUpRight, Grip } from "lucide-react";
import { clock } from "./analytics";

interface TimerState {
  remaining: number;
  paused: boolean;
  name: string;
}

export default function MiniTimer() {
  const [timer, setTimer] = useState<TimerState | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        const next = await invoke<TimerState | null>("mini_timer");
        if (mounted) setTimer(next);
      } catch {
        if (mounted) setTimer(null);
      } finally {
        inFlight.current = false;
      }
    };
    void refresh();
    const interval = setInterval(() => void refresh(), 1000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  return (
    <div className="mini-timer" title={timer?.name ?? "Focus timer"}>
      <div
        className="mini-drag"
        title="Drag to move"
        onMouseDown={(event) => {
          if (event.button === 0)
            void getCurrentWindow().startDragging().catch(() => {});
        }}
      >
        <div className="mini-caption">
          <span className={`mini-dot ${timer?.paused ? "paused" : ""}`} />
          {timer?.paused ? "PAUSED" : "FOCUS"}
          <Grip size={11} aria-hidden="true" />
        </div>
        <strong className="mini-clock">{timer ? clock(timer.remaining) : "--:--"}</strong>
      </div>
      <button
        className="mini-open"
        aria-label="Open focus session"
        title="Open focus session"
        onClick={() => void invoke("open_focus").catch(() => {})}
      >
        <ArrowUpRight size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
