# Focus Tracker UI direction — 0.2.0

Requested skills: `C:/Users/Admin/.agents/skills/emil-design-eng/SKILL.md` and `C:/Users/Admin/.agents/skills/frontend-design/SKILL.md`.

## Intent

A personal workspace for creative work: choose the result, give it time, then review what moved forward. Preserve the selected Orbit identity and the three destinations. Use a single visual focal point, the live timer dial; avoid ornamental motion and repeated metric cards.

## Design tokens

| Role | Dark theme |
| --- | --- |
| Workspace | #171C19 |
| Navigation | #121613 |
| Raised controls | #242C26 |
| Sage accent | #B6CDA0 |
| Text | #EDF1E9 |
| Secondary text | #A2AEA5 |

Segoe UI Variable Text and Display keep the UI native to Windows. Segoe UI is the fallback. Headings use 28–32px; body and controls 12–14px; timer 64px with tabular figures. Content is left aligned except the active timer and empty states.

## Layout

```text
Navigation  | Today                         Tracking
            | Next focus session      Daily target
Today       | Compact activity totals
Focus       | Application usage       Recent activity
Review      | Session outcomes
            |
Preferences | Persistent tracking controls
```

## Review against the brief

| Before | After | Why |
| --- | --- | --- |
| Large time total leads Today | Next action alongside a smaller daily target | Prioritize doing the work |
| Ornamental Focus sidebar | Duration, finish estimate, screen mode and last-session reuse | Make setup useful |
| Identical framed metrics | One compact statistics strip and separated activity sections | Establish hierarchy |
| Long settings form | Three preference groups and save feedback | Reduce searching |
| Timer ends immediately | Confirm ending, then reflect | Protect an active session from a stray click |
| Tiny labels and repeated all-caps captions | Sentence case and clearer text roles | Improve readability |

The initial direction retained the existing green/charcoal palette because it is a user choice. To avoid a generic green dashboard, the design removed the decorative orbit and repeated bordered metric cards, replacing them with concrete session information. The timer's circle represents remaining time, not decoration.

## Interaction and verification

Navigation and command-palette actions are immediate. Pointer press feedback uses a 140ms transform with cubic-bezier(.23,1,.32,1); keyboard-focused buttons do not animate. The grayscale switch has a short transform transition and reduced motion disables it. No new animation dependency or background polling was added.

Browser visual checks cover empty and populated states, both themes and 1280/960/390px layouts. The narrow layout is a responsive fallback; the Windows app keeps its existing 960x680 minimum. Synthetic screenshots are in `test-results/redesign`, clearly separate from real native-session evidence. See `VERIFICATION.md`.
