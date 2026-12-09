# Feature 04 — Auto-Resume, Per-Book Preferences & Bilingual UI

**Phase:** 1 (MVP)  
**Primary Layers:** `Domain`, `Application`, `Infrastructure`, `Api`, `Frontend`

---

## 1. Goal
Remember exactly where the user left off in every book—along with their preferred voice and speed per book—and provide a seamless **Arabic (RTL)** and **English (LTR)** user interface.

## 2. Functional Requirements
### Reading Progress & Per-Book Preferences
- Persist `ReadingProgress` per book in SQLite:
  - `BookId`, `PageNumber`, `SentenceIndex`, `PercentComplete`, `PreferredVoiceId`, `PreferredSpeed`, `UpdatedAtUtc`.
- Auto-save progress debounced (e.g., every sentence change or every 3 seconds) and on pause/page-unload (`navigator.sendBeacon` or keepalive fetch).
- Reopening a book automatically scrolls to `PageNumber`, highlights `SentenceIndex`, and restores that book's `PreferredVoiceId` and `PreferredSpeed`.

### Bilingual UI (`i18next`)
- Language switcher in the header (`English` / `العربية`).
- Persist chosen UI language in `UserPreference` (and mirror in `localStorage` to avoid flash of wrong direction on boot).
- Dynamically update `<html lang="ar" dir="rtl">` or `<html lang="en" dir="ltr">`.
- All labels, tooltips, error messages, and keyboard shortcut hints localized in `src/frontend/src/i18n/en.json` and `ar.json`.

## 3. API Contracts
- `GET /api/books/{id}/progress` → `200 OK` returning `ReadingProgressDto`
- `PUT /api/books/{id}/progress` (`{ pageNumber, sentenceIndex, percentComplete, preferredVoiceId, preferredSpeed }`) → `200 OK`
- `GET /api/preferences` / `PUT /api/preferences` → Global defaults (`uiLanguage`, `defaultEnglishVoiceId`, `defaultArabicVoiceId`, `defaultSpeed`, `themeMode`)

## 4. Recommended PR Slices
1. `feat/progress-domain-app`: `ReadingProgress` & `UserPreference` entities, repositories, handlers, validators, and unit tests.
2. `feat/progress-infra-api`: EF Core configurations, SQLite migration, endpoints, and integration tests.
3. `feat/i18n-rtl-and-resume-ui`: `i18next` setup (`en.json`, `ar.json`), RTL toggle, and auto-resume integration in `PdfReader`.

## 5. Acceptance Criteria
- [ ] Closing and reopening a book restores the exact page, sentence, voice, and speed.
- [ ] Switching UI language between English and Arabic flips layout direction cleanly with zero untranslated strings.
- [ ] Invalid progress values (negative page/sentence, speed outside `0.5`–`2.5`) are rejected with `400 Bad Request`.
