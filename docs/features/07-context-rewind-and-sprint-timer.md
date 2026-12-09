# Feature 07 — Smart Context Rewind & Reading Sprint (Pomodoro) Timer

**Phase:** 2 (Focus Enhancements)  
**Primary Layers:** `Frontend` (`useReaderStore`, `audioQueue`, `FocusToolbar`)

---

## 1. Goal
Help the reader regain context effortlessly after breaks and build sustainable reading focus with gentle, sentence-aware reading sprints.

## 2. Functional Requirements
### Smart Context Rewind
- Optional toggle in settings (`Enabled` by default, configurable rewind count: `1` or `2` sentences).
- Track `lastPausedAt` timestamp:
  - If the user resumes playback after pausing for `>= 5 minutes` (or upon reopening a book), automatically step back `1` sentence so the reader immediately regains the flow of thought.
  - Short pauses (`< 5 minutes`) resume at the exact current sentence without rewinding.

### Reading Sprint (Pomodoro) Timer
- Compact timer control in the reader toolbar with presets (`15 min`, `20 min`, `25 min`, or custom).
- Displays a subtle, non-distracting countdown badge while running.
- **Sentence-Safe Pause:** When the timer hits `00:00`, **do not cut off mid-word**—let the current sentence finish naturally, then pause playback and show a gentle break prompt (e.g., *"Sprint complete — take a 5 min break or continue"*).

## 3. Recommended PR Slices
1. `feat/focus-context-rewind`: Pause-duration tracker + configurable auto-rewind on resume + unit tests.
2. `feat/focus-sprint-timer`: Pomodoro countdown component + end-of-sentence graceful pause hook + `en`/`ar` translations.

## 4. Acceptance Criteria
- [ ] Resuming after >= 5 minutes steps back 1 sentence when enabled; short pauses resume in place.
- [ ] Sprint timer always allows the active sentence to finish before pausing.
- [ ] Works cleanly in both English and Arabic UI modes.
