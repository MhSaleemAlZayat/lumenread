# Feature 05 — Spotlight / Focus Mode & Eye-Friendly PDF Themes

**Phase:** 2 (Focus Enhancements)  
**Primary Layers:** `Frontend`, `Domain` (`ThemeMode` enum), `Application` (`UserPreference`)

---

## 1. Goal
Eliminate visual distractions and eye strain during long reading sessions by gently dimming surrounding page content around the active sentence and offering comfortable PDF color themes.

## 2. Functional Requirements
### Spotlight / Focus Mode
- Toggleable **Focus Mode** button in the reader toolbar (keyboard shortcut `F`).
- When enabled, render a subtle dark/translucent mask over the PDF page while keeping the bounding boxes of the currently spoken sentence brightly illuminated (SVG cutout mask or layered overlay).
- Allow adjusting dim intensity (Low / Medium / High) or quickly toggling off to inspect diagrams/tables.

### Eye-Friendly PDF Themes
- Support three canvas display themes persisted in `UserPreference`:
  - **Original:** Standard PDF colors.
  - **Sepia:** Warm paper tint (`sepia(25%) brightness(96%) contrast(95%)`) to reduce blue-light glare.
  - **Dark Mode:** High-readability inverted theme (`invert(88%) hue-rotate(180deg)`) so white pages become comfortable dark charcoal without inverting image hues harshly.
- Sync app chrome (header, sidebar, player bar) with light/dark theme cleanly.

## 3. Recommended PR Slices
1. `feat/focus-spotlight-mode`: SVG spotlight cutout overlay + `F` shortcut + dim intensity control.
2. `feat/reader-pdf-themes`: Original / Sepia / Dark PDF canvas filters + persistence in `UserPreference`.

## 4. Acceptance Criteria
- [ ] Toggling Focus Mode smoothly highlights the active sentence and dims the rest of the page on both LTR and RTL PDFs.
- [ ] Switching between Original, Sepia, and Dark Mode updates the PDF canvas immediately without re-rendering pages.
- [ ] Selected theme persists across reloads.
