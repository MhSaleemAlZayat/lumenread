# Feature 09 — Live Speed-Adjusted ETA, Media Keys & Kokoro Voice Blending

**Phase:** 2 (Focus Enhancements)  
**Primary Layers:** `Domain`, `Application`, `Infrastructure`, `Api`, `Frontend`

---

## 1. Goal
Deliver a polished audiobook-grade listening experience with real-time reading time estimates, hardware media-key/headphone controls, and customizable narrator voices via Kokoro voice blending.

## 2. Functional Requirements
### Live Speed-Adjusted ETA
- Estimate remaining reading time based on remaining word/character count divided by baseline speaking rate (~155 WPM for English, ~130 WPM for Arabic) scaled by the active playback speed (`0.5x`–`2.5x`).
- Display `"X min left in page/section • Yh Zm left in book"` in the player bar and recalculate immediately when the user adjusts speed.

### Hardware Media Keys & Headphone Controls (`MediaSession API`)
- Register browser `navigator.mediaSession` metadata (book title, current page/chapter) and action handlers:
  - `play` / `pause` → Toggle playback
  - `previoustrack` / `seekbackward` → Previous sentence
  - `nexttrack` / `seekforward` → Next sentence
- Enables controlling playback with physical keyboard media keys or Bluetooth headphones even when looking away from the browser.

### Kokoro Voice Blending (English)
- Allow blending two Kokoro English voices with a weight slider (e.g., `60% af_heart + 40% af_bella`) to create a custom narrator profile.
- Validate blend weights sum to `1.0` and both voice IDs belong to `KokoroTtsEngine`.
- Allow saving named custom voice blends in `UserPreference`.

## 3. Recommended PR Slices
1. `feat/player-eta-and-media-session`: Dynamic ETA calculator (English & Arabic WPM) + `MediaSession API` hook.
2. `feat/tts-kokoro-voice-blending`: Backend voice-blend support in `KokoroTtsEngine` + API validation + frontend blend slider UI.

## 4. Acceptance Criteria
- [ ] Changing playback speed updates the displayed ETA instantaneously.
- [ ] Physical keyboard Play/Pause and Next/Prev media keys control playback reliably.
- [ ] Blending two Kokoro English voices synthesizes smoothly and rejects invalid weights or non-Kokoro voices with `400 Bad Request`.
