# Gameplay UI inventory

This inventory records every interface layer that can appear above the canvas. The gameplay-first refactor keeps only user-invoked dialogs and end-of-run/race-state screens as blocking UI. Runtime feedback is routed through the single `#hud-notice` element, while active objectives remain in the HUD.

## Blocking screens and dialogs

| Element | Trigger | Essential? | Interrupts gameplay? | Overlap / decision |
| --- | --- | ---: | ---: | --- |
| `#screen-start` Start | Initial boot and `goToMenu()` | Yes | No active run yet | Launch interface only; includes Help, Settings, livery and race entry. |
| `#screen-pause` Pause | Pause button, `P`, or `Escape` during solo flight | Yes | Yes, intentionally | User-invoked control panel; resume remains the primary action. |
| `#screen-howto` How to Play | Start menu or Pause > How to Play | Yes | Only when requested | Replaces the former auto tutorial card; controls are now available on demand. |
| `#screen-settings` Settings | Start menu, Pause, or race menu | Yes | Only when requested | User-invoked preferences; no automatic opening. |
| `#screen-gameover` Game Over | Timer expires, lives reach zero, or string snaps with no lives | Yes | Yes, run has ended | End-of-run summary is appropriate; no transient notice is left behind. |
| `#screen-celebration` Celebration | Final festival stage is cleared | Yes | Yes, completion state | Milestone presentation is intentionally blocking; Continue is user initiated. |
| `#screen-race-menu` Race Menu | Start > Kite Race | Yes for multiplayer | No solo gameplay | User-invoked room creation/join flow. |
| `#screen-race-lobby` Race Lobby | Successful room create/join | Yes for multiplayer | No solo gameplay | Room and ready state only; Supabase flow is unchanged. |
| `#screen-race-pause` Race Pause | Race pause/menu button, `P`, or `Escape` | Yes for multiplayer | Yes, by explicit choice | Existing race clock behavior is preserved. |
| `#screen-race-result` Race Result | Server reports a finished race | Yes for multiplayer | Yes, race has ended | Result/rematch/exit actions only. |

## Runtime overlays and notices

| Element / source | Trigger | Essential? | Previous problem | Current presentation |
| --- | --- | ---: | --- | --- |
| `#stage-banner` | Start, stage advance, endless continuation | Useful at stage changes | Large center card duplicated the persistent stage HUD and could cover the flight path | Stage changes use one compact `#hud-notice`; initial stage relies on the HUD. |
| `#mission-toast` | Mission reward from `MissionManager` | Useful as confirmation | Independent toast could stack with stage/alert feedback; mission progress already lived in the HUD | Mission completion is one short, priority-aware `#hud-notice`; progress remains in `#hud-mission`. |
| `#alert-toast` / `_showToast()` | Hazards, gusts, shields, lives, milestones, high score, race reconnect | Some messages are useful | Separate alert channel competed with banner and mission toast | `_showNotice()` enforces one notice, suppresses rapid duplicates, prioritizes wind/mission messages, and auto-dismisses. |
| `#flight-hint` / `_syncTutorialUI()` | First run tutorial state | Not essential | Auto tutorial repeatedly occupied gameplay space despite Help and the controls strip | Auto activation is disabled; How to Play remains available on demand. |
| Canvas `_addPopup()` | Token scores, rewards, hazards and ring feedback | Not essential | Floating messages repeated information already represented by score/HUD/toasts and appeared near the kite | Gameplay controller no longer creates floating popups; renderer support remains inert for compatibility. |
| `#race-countdown` | Race start synchronization | Essential | Short-lived but state-critical | Preserved as the only active-race countdown overlay. |
| `race-menu-msg`, `race-lobby-msg`, `race-result-note` | Validation, connection and room-state errors | Essential when applicable | Scoped inside the relevant user-invoked race dialog | Preserved; never shown over solo flight. |

## Persistent gameplay HUD

Score, best score, lives, stage goal, stage/timer, wind, tension, shield state, and mission progress are updated in place. The HUD stays at the screen edges, and ordinary score collection does not create a second notification channel.

## Notification rules implemented

- Only `#hud-notice` is used for transient solo-flight feedback.
- A lower-priority message cannot replace an important active message.
- Identical messages are suppressed for a short cooldown.
- Ordinary notices dismiss automatically and never pause the loop.
- Stage changes update the HUD immediately and no longer use an informational pause.
- Mission progress is persistent; mission completion is a single compact confirmation.
