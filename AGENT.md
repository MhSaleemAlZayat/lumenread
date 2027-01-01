# AGENT.md — Local-First Bilingual PDF Read-Along Assistant

This document is the single source of truth for AI agents and developers working on this repository. Every architectural decision, code change, and feature implementation must follow the rules and constraints defined here.

---

## 1. Business Goal & Product Vision

Build a **local-first, privacy-respecting web application** that reads PDF e-books aloud while the user reads along visually. The primary goal is to **solve focus and attention drift during reading** by synchronizing natural-sounding local neural speech with visual sentence tracking, intuitive playback controls, and distraction-free reading tools—supporting both **Arabic** and **English** books and interfaces.

### Core Principles
- **100% Local-First & Offline-Capable:** Books, reading progress, bookmarks, and neural TTS synthesis run completely locally. No PDFs or text are ever sent to third-party cloud APIs.
- **Focus-First UX:** Zero clutter, instant play/pause, seamless sentence-to-sentence transitions, and visual highlighting that keeps the reader's eyes locked on the active text.
- **Bilingual Native (Arabic & English):** Full LTR and RTL support across the UI, PDF text extraction, and voice synthesis.

---

## 2. Clean Architecture & Project Structure

The backend strictly follows **Clean Architecture** on **.NET 10**. Dependencies must **only point inward** toward `Domain`.

```text
PdfTts/
├── AGENT.md
├── PdfTts.slnx
├── docs/
│   └── features/                          # Optional detailed per-feature specs
├── src/
│   ├── backend/
│   │   ├── PdfTts.Domain/                 # Enterprise rules (ZERO external NuGet dependencies)
│   │   │   ├── Common/                    # Entity<TId>, AuditableEntity, Result<T>, Error
│   │   │   ├── Entities/                  # Book, ReadingProgress, Bookmark, Highlight, UserPreference
│   │   │   ├── Enums/                     # SupportedLanguage (En, Ar), TtsEngineType, ThemeMode
│   │   │   ├── ValueObjects/              # VoiceId, PlaybackSpeed, SentencePosition, LanguageCode
│   │   │   └── Exceptions/                # DomainException, UnsupportedLanguageException
│   │   │
│   │   ├── PdfTts.Application/            # Use cases & ports (Depends ONLY on Domain)
│   │   │   ├── Abstractions/
│   │   │   │   ├── Persistence/           # IBookRepository, IProgressRepository, IBookmarkRepository, IUnitOfWork
│   │   │   │   ├── Storage/               # IFileStorageService
│   │   │   │   ├── Tts/                   # ITtsEngine, ITtsEngineRouter, IAudioCacheService
│   │   │   │   └── Language/              # ILanguageDetector, ITextNormalizer
│   │   │   ├── Features/
│   │   │   │   ├── Library/               # UploadBook, ListBooks, GetBookFile, DeleteBook
│   │   │   │   ├── Tts/                   # ListVoices, SynthesizeSentence, PreviewVoice
│   │   │   │   ├── Progress/              # SaveReadingProgress, GetReadingProgress
│   │   │   │   └── Bookmarks/             # CreateBookmark, ListBookmarks, DeleteBookmark
│   │   │   ├── DTOs/                      # Immutable C# records for requests/responses
│   │   │   └── Validators/                # FluentValidation validators for all commands/queries
│   │   │
│   │   ├── PdfTts.Infrastructure/         # Adapters & external concerns (Depends on Application + Domain)
│   │   │   ├── Persistence/
│   │   │   │   ├── AppDbContext.cs        # EF Core 10 + SQLite
│   │   │   │   ├── Configurations/        # Fluent API entity configurations
│   │   │   │   ├── Migrations/
│   │   │   │   └── Repositories/          # Concrete repository implementations
│   │   │   ├── Storage/
│   │   │   │   └── LocalFileStorageService.cs
│   │   │   ├── Tts/
│   │   │   │   ├── KokoroTtsEngine.cs     # English ONNX neural voices
│   │   │   │   ├── PiperTtsEngine.cs      # Arabic & English ONNX neural voices
│   │   │   │   ├── TtsEngineRouter.cs     # Selects engine by voiceId / language
│   │   │   │   └── AudioCacheService.cs   # Bounded LRU cache keyed by (text, voiceId, speed)
│   │   │   ├── Language/
│   │   │   │   ├── UnicodeLanguageDetector.cs
│   │   │   │   └── BilingualTextNormalizer.cs
│   │   │   └── DependencyInjection.cs     # AddInfrastructure()
│   │   │
│   │   └── PdfTts.Api/                    # Composition root & HTTP layer (Depends on Application + Infrastructure)
│   │       ├── Endpoints/                 # Minimal API route groups (thin, delegates to Application)
│   │       ├── Middleware/                # GlobalExceptionHandler (RFC 7807 ProblemDetails)
│   │       ├── Extensions/
│   │       └── Program.cs                 # Also serves built React assets in production
│   │
│   └── frontend/                          # React + TypeScript + Vite
│       ├── src/
│       │   ├── components/                # Reusable UI primitives
│       │   ├── features/                  # library/, reader/, player/, bookmarks/, settings/
│       │   ├── i18n/                      # en.json, ar.json + RTL/LTR dir management
│       │   ├── services/                  # pdfTextMapper.ts, audioQueue.ts, apiClient.ts
│       │   ├── store/                     # Zustand stores
│       │   └── types/                     # Shared TypeScript interfaces
│       └── package.json
│
└── tests/
    ├── PdfTts.Domain.Tests/               # Unit tests for entities, value objects, invariants
    ├── PdfTts.Application.Tests/          # Unit tests for use cases & validators (mocked ports)
    └── PdfTts.Api.IntegrationTests/       # End-to-end API tests via WebApplicationFactory
```

### Strict Layer Boundary Rules
1. **`PdfTts.Domain`** MUST have **zero** package references to EF Core, ASP.NET Core, ONNX Runtime, or any infrastructure library.
2. **`PdfTts.Application`** MUST depend **only** on `PdfTts.Domain` (plus lightweight abstractions like `FluentValidation`). It defines interfaces (ports) for persistence, file storage, and TTS—never concrete implementations.
3. **`PdfTts.Infrastructure`** implements all interfaces defined in `Application`. ONNX/Kokoro/Piper SDK types and EF Core `DbContext` MUST NEVER leak out of `Infrastructure`.
4. **`PdfTts.Api`** endpoints MUST remain thin: bind & validate request -> invoke Application handler -> map `Result<T>` to HTTP response (`200/201/204/400/404/422`). No business logic or `DbContext` calls inside endpoints.

---

## 3. Bilingual Requirements (Arabic & English)

### UI Localization & RTL/LTR
- Use `i18next` + `react-i18next` with complete `en.json` and `ar.json` dictionaries. No hardcoded user-facing strings in React components.
- Switching UI language updates `<html lang="ar" dir="rtl">` or `<html lang="en" dir="ltr">`.
- Use **CSS logical properties** (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`) in Tailwind CSS so layouts mirror cleanly in RTL without visual bugs.

### PDF Text Extraction (Arabic & English)
- **English (LTR):** Rejoin hyphenated line breaks (`read-\ning` -> `reading`), normalize whitespace, and split sentences cleanly (avoiding false splits on abbreviations like `Dr.`, `Mr.`, `e.g.`, `1.5`).
- **Arabic (RTL):**
  - Handle visual-to-logical reading order per line so RTL text extracted from `PDF.js` is not reversed.
  - Normalize Unicode presentation forms (NFKC), strip stray zero-width characters, and preserve diacritics (Tashkeel) where present while keeping synthesis clean.
  - Support Arabic sentence delimiters (`؟`, `؛`, `.`, `!`, `،` for long clauses).

### Bilingual TTS Engine Routing
- **Kokoro (ONNX):** Primary high-naturalness multi-speaker engine for **English** (`en-US`, `en-GB`).
- **Piper (ONNX):** Supports **Arabic** (e.g., `ar_JO-kareem`) and **English** voices natively on CPU.
- **Language-Voice Compatibility:**
  - Every voice exposes `Id`, `Name`, `Engine` (`Kokoro` | `Piper`), `Language` (`ar` | `en`), and `Gender`.
  - If a book or sentence is Arabic, the voice picker defaults to Arabic-capable voices and prevents routing Arabic text to an English-only voice without explicit fallback/warning.
  - Optional auto-detect mode: detect Arabic vs. English script per sentence so mixed-language books (e.g., Arabic books with English quotes) automatically switch to the matching language voice.

---

## 4. Technical Rules, Validations & Constraints

### Backend (.NET 10 / C#)
- **Target Framework:** `.NET 10` (`net10.0`), `<Nullable>enable</Nullable>`, `<ImplicitUsings>enable</ImplicitUsings>`, `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` (recommended).
- **Async Everywhere:** All I/O, database, file, and TTS operations must be `async` and accept a `CancellationToken` (`ct`). Pass `ct` through every layer so cancelling a playback jump aborts in-flight synthesis immediately.
- **Error Handling:**
  - Use the `Result<T>` pattern in `Domain`/`Application` for expected business failures (not found, invalid voice, unsupported language).
  - Return **RFC 7807 `ProblemDetails`** for all HTTP `4xx`/`5xx` errors via a centralized exception handler.
- **Validation Rules (Enforced in `Application/Validators` + `Domain` Value Objects):**
  - **PDF Upload:** Must have `.pdf` extension, valid PDF magic bytes (`%PDF-`), and size <= `150 MB`. Reject empty or corrupted files.
  - **File Security:** Never use user-supplied filenames directly on disk; generate safe `Guid`-based storage keys to prevent path traversal.
  - **Playback Speed:** Strictly clamped between `0.5` and `2.5` (inclusive).
  - **Synthesis Text Chunk:** Non-empty after trimming; max `1,000` characters per synthesis request (frontend splits longer paragraphs into sentences/clauses).
  - **Voice ID:** Must exist in the active `ITtsEngineRouter` registry; return `400/404` if unknown.
- **TTS Performance & Concurrency:**
  - Keep ONNX sessions loaded as singletons/pooled instances (never reload models per request).
  - Cache recently synthesized audio chunks in a bounded LRU cache keyed by `SHA256(normalizedText + voiceId + speed)` so replaying or resuming is instant.
  - Return `audio/wav` (or `audio/mpeg`/`audio/ogg`) with proper `Content-Type` and `Cache-Control: no-store` or ETag headers.
- **Structured Logging & Privacy Constraints:**
  - Use **Serilog** (`Serilog.AspNetCore`) writing structured logs to Console and daily-rolling local files (`logs/pdftts-.log`, 14-day retention, gitignored).
  - **Clean Architecture Boundary:** `PdfTts.Domain` MUST NOT reference any logging library. `PdfTts.Application` may only use `Microsoft.Extensions.Logging.Abstractions` (`ILogger<T>`). Serilog configuration lives strictly in `PdfTts.Api`.
  - **Structured Templates Only:** Always use structured message templates (`logger.LogError(ex, "Failed for {BookId}", id)`); never use string interpolation (`$"..."`) in log calls.
  - **Strict Privacy Rule:** NEVER log raw PDF text, user notes, or binary audio payloads. Log safe metadata only (`BookId`, `VoiceId`, `Engine`, `TextLength`, `ElapsedMs`, `CacheHit`, `TraceId`).
  - **Required Log Levels:**
    - `Critical`: Startup crashes, SQLite unavailability/corruption, unrecoverable ONNX model load failure.
    - `Error`: Unhandled exceptions (`GlobalExceptionHandler`), TTS synthesis errors, disk I/O failures.
    - `Warning`: Validation failures, fallback voice routing, slow synthesis (`> 2000ms`), missing optional models.
    - `Information`: App lifecycle, HTTP request summaries (`UseSerilogRequestLogging`), book upload/delete, TTS model warm-up.
    - `Debug`: Audio cache hits/misses and detailed per-sentence timings.
  - **Trace Correlation:** Attach `Activity.Current?.Id ?? httpContext.TraceIdentifier` as `traceId` in both logs and RFC 7807 `ProblemDetails` responses.
- **Local-First Monitoring & Health Checks:**
  - Expose ASP.NET Core Health Checks:
    - `GET /health/live` (liveness: process is up).
    - `GET /health/ready` (readiness: SQLite, local storage folder, and loaded TTS engines).
  - Emit native .NET metrics via `System.Diagnostics.Metrics.Meter("PdfTts.Api")` (works locally with `dotnet-counters` and OpenTelemetry without requiring external cloud services):
    - `pdftts.tts.synthesis.duration` (Histogram, ms, tagged by `engine`, `language`, `cache_hit`)
    - `pdftts.tts.synthesis.errors` (Counter, tagged by `engine`, `error_type`)
    - `pdftts.tts.cache.hits` / `pdftts.tts.cache.misses` (Counter)
    - `pdftts.library.books.uploaded` (Counter)
    - `pdftts.http.unhandled_exceptions` (Counter)
  - Keep monitoring 100% local by default; any optional OTLP exporter (e.g., local Aspire Dashboard) must be opt-in via configuration.

### Frontend (React + TypeScript + Vite)
- **Strict TypeScript:** `"strict": true` in `tsconfig.json`. No `any` types in application code.
- **Zero-Gap Audio Queue (`audioQueue.ts`):**
  - Maintain a **2-sentence lookahead prefetch buffer**.
  - Abort pending `fetch` requests via `AbortController` immediately when the user jumps to another sentence, changes voice, or closes the book.
  - Always call `URL.revokeObjectURL(...)` after an audio chunk is evicted from the buffer to prevent memory leaks during multi-hour reading sessions.
- **PDF Rendering Performance:**
  - Render pages lazily/virtualized (only visible pages + 1–2 buffer pages) so 500+ page e-books stay smooth and low-memory.
- **Accessibility & Keyboard First:**
  - `Space`: Play / Pause
  - `ArrowLeft` / `ArrowRight`: Previous / Next sentence (respecting RTL direction in Arabic)
  - `[` / `]`: Decrease / Increase speed by `0.1x`
  - `B`: Bookmark current sentence
  - `H`: Highlight current sentence
  - Integrate browser `navigator.mediaSession` for physical keyboard media keys and Bluetooth headphone controls.

### Testing & Verification Requirements
- **Domain Tests:** Every value object invariant and domain rule must have unit tests.
- **Application Tests:** Every use case handler and validator must have unit tests using mocked ports (`IBookRepository`, `ITtsEngine`, etc.).
- **Integration Tests:** Test critical API endpoints (`/api/voices`, `/api/tts/synthesize`, `/api/books`) via `WebApplicationFactory`.
- **Definition of Done:** Before completing any task, verify:
  1. `dotnet build` succeeds with 0 errors.
  2. `dotnet test` passes all unit & integration tests.
  3. `npm run build` and `npm run lint` (in `src/frontend`) pass with 0 TypeScript or lint errors.
  4. No Clean Architecture boundary violations were introduced.

---

## 5. Git Policies (Branching, Commits & Small PRs)

All work must follow strict Git hygiene so every branch, commit, and Pull Request stays **small, focused, and easy to review**.

### Branching Strategy
- **`main` is protected:** Always green (`dotnet build`, `dotnet test`, and frontend build/lint passing). Never commit directly to `main`.
- **Short-lived, single-purpose branches:** Create one branch per task or slice using the naming format `<type>/<scope>-<short-slug>`:
  - `feat/<scope>-<slug>` (e.g., `feat/tts-piper-arabic`, `feat/reader-spotlight-mode`)
  - `fix/<scope>-<slug>` (e.g., `fix/pdf-rtl-sentence-order`)
  - `refactor/<scope>-<slug>` (e.g., `refactor/audio-queue-prefetch`)
  - `docs/<slug>` | `test/<scope>-<slug>` | `chore/<slug>`
- **Keep branches after merge:** Do not delete merged branches automatically so branch history remains accessible for reference.

### Keeping PRs Small & Reviewable
- **Target Size:** Aim for **`<= 300` lines of handwritten code changed** per PR (excluding lockfiles, EF Core generated migrations, and test fixtures).
- **Hard Split Rule:** If a PR exceeds **`~500` lines** or combines multiple unrelated concerns, split it into stacked or sequential PRs.
- **How to Slice a Feature Across Small PRs:**
  - Do **not** bundle Domain, Persistence, TTS Engine, API, and full React UI into one giant PR.
  - Break each feature into clean, independently testable slices:
    1. **Slice 1 (`Domain` + `Application`):** Entities, value objects, ports, use-case handlers, validators, and unit tests.
    2. **Slice 2 (`Infrastructure`):** EF Core configurations/migrations or TTS engine adapter + unit/adapter tests.
    3. **Slice 3 (`Api`):** Thin Minimal API endpoints + `WebApplicationFactory` integration tests.
    4. **Slice 4 (`Frontend`):** React components, Zustand state, `en`/`ar` i18n keys, and API wiring.
- **No Mixed Diffs:** Never mix code formatting, renames, or unrelated refactors with feature work in the same PR.
- **Strict `.gitignore`:** Never commit ONNX voice model binaries (`*.onnx`), local SQLite databases (`*.db`), uploaded PDFs, `bin/`, `obj/`, or `node_modules/`.

### Atomic Commit Standards (Conventional Commits)
- Use **Conventional Commits**: `<type>(<scope>): <imperative summary>` (subject <= 72 characters).
  - **Types:** `feat`, `fix`, `refactor`, `test`, `docs`, `perf`, `chore`.
  - **Scopes:** `domain`, `app`, `infra`, `api`, `tts`, `pdf`, `ui`, `i18n`.
  - **Example:** `feat(tts): add Piper ONNX adapter with Arabic voice support`
- **Atomic & Green:** Every commit should represent one clear logical change and compile cleanly. Avoid vague messages (`wip`, `updates`, `fix bug`).

### Pull Request Checklist & Merge Rules
Every PR description must concisely include:
1. **Summary (What & Why):** 2–4 bullets describing the slice and which feature it belongs to.
2. **Linked Issue:** Reference the GitHub Issue using `Closes #<issue-number>` so merging closes the issue automatically.
3. **Layers Touched:** Domain / Application / Infrastructure / Api / Frontend.
4. **Verification:** Confirmation that `dotnet build`, `dotnet test`, and frontend `npm test` / `npm run lint` / `npm run build` pass (plus screenshots for UI and Arabic RTL changes).
5. **Follow-ups:** Any intentionally deferred work or next stacked PR.

### GitHub Issue & Branch Workflow (Manual GitHub UI — No `gh` CLI)
- **Repository Remote:** Always use standard `git` commands with `origin` (`https://github.com/MhSaleemAlZayat/lumenread.git`). **Do NOT use GitHub CLI (`gh`).**
- **Workflow for Every New Issue, Bug Fix, or Feature:**
  1. **Draft the Issue for the User:** Write a concise **Issue Title** and **Description** (problem/goal, root cause or scope, acceptance criteria) in chat so the user can create the issue manually on GitHub.
  2. **Wait for the Issue Number:** Wait for the user to reply with the GitHub issue number (e.g., `#12`).
  3. **Create a Dedicated Branch:** Branch off up-to-date `main` (`git checkout main && git pull origin main && git checkout -b <type>/<scope>-<slug>`). Never commit directly to `main`.
  4. **Implement, Verify & Commit Atomically:** Run all builds/tests/lints and reference the issue number in commits (e.g., `fix(pdf): ... (Refs #12)` or `Closes #12`).
  5. **Push Branch via `git push`:** Push the branch to `origin` (`git push -u origin <branch>`) and provide a concise PR title + description (`Closes #<issue-number>`) so the user can open and merge the Pull Request on GitHub (keeping the branch after merge).

---

## 6. Feature Specifications Index

Detailed requirements, API/UI contracts, bilingual edge cases, PR slice breakdowns, and acceptance criteria live in `docs/features/`. Load only the spec relevant to your current task.

### Phase 1 — Core MVP
| # | Feature | Spec File |
|---|---------|-----------|
| 01 | Local PDF Library Management | [01-pdf-library-management.md](docs/features/01-pdf-library-management.md) |
| 02 | PDF Reader & Read-Along Highlighting (LTR + RTL) | [02-pdf-reader-highlighting.md](docs/features/02-pdf-reader-highlighting.md) |
| 03 | Playback Controls & Bilingual Voice Engine (Kokoro + Piper) | [03-bilingual-tts-playback.md](docs/features/03-bilingual-tts-playback.md) |
| 04 | Auto-Resume, Per-Book Preferences & Bilingual UI | [04-auto-resume-preferences.md](docs/features/04-auto-resume-preferences.md) |

### Phase 2 — Focus & Retention Enhancements
| # | Feature | Spec File |
|---|---------|-----------|
| 05 | Spotlight / Focus Mode & Eye-Friendly PDF Themes | [05-focus-visual-modes.md](docs/features/05-focus-visual-modes.md) |
| 06 | Smart Header, Footer & Page-Number Skipping | [06-smart-text-cleaning.md](docs/features/06-smart-text-cleaning.md) |
| 07 | Smart Context Rewind & Reading Sprint (Pomodoro) Timer | [07-context-rewind-and-sprint-timer.md](docs/features/07-context-rewind-and-sprint-timer.md) |
| 08 | 1-Key Bookmarks, Highlights & Quick Notes | [08-bookmarks-highlights-notes.md](docs/features/08-bookmarks-highlights-notes.md) |
| 09 | Live Speed-Adjusted ETA, Media Keys & Kokoro Voice Blending | [09-eta-media-keys-voice-blending.md](docs/features/09-eta-media-keys-voice-blending.md) |
| 10 | Book Metadata, On-Demand Local Extraction & Library KPIs | [10-book-metadata-and-library-kpis.md](docs/features/10-book-metadata-and-library-kpis.md) |
