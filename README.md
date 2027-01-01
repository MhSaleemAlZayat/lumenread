# LumenRead

**A 100% local-first, bilingual (Arabic & English) PDF read-along assistant built to eliminate focus drift while reading e-books.**

LumenRead pairs a crisp, distraction-free React PDF viewer with native local neural text-to-speech (**Piper** & **Kokoro** ONNX) on a **.NET 10 Clean Architecture** backend. Every book, highlight, bookmark, note, and synthesized voice stays completely on your machine — zero cloud uploads, zero API fees.

---

## Highlights

- **Synchronized Read-Along Highlighting (LTR & RTL):** Click any sentence on any page to start reading immediately, with smooth auto-scrolling and zoom-independent bounding boxes for both English and Arabic PDFs.
- **Spotlight Focus Mode (`F`):** Gently dims the rest of the page with an SVG spotlight cutout so your eyes stay locked on the active sentence (`Low` / `Medium` / `High` dim intensity).
- **Eye-Friendly PDF Themes:** Switch instantly between **Original**, **Sepia**, and **Dark Mode** without re-rendering pages.
- **Fast Local Neural Voices (Arabic & English):**
  - **Piper ONNX** — ~9.5x faster than real time on CPU (`Amy`, `Lessac` English + `ClArTTS` Modern Standard Arabic).
  - **Kokoro ONNX** — In-process multi-speaker US/UK English via `SherpaOnnx`.
  - **2-Sentence Lookahead Prefetching** + bounded LRU audio cache for gapless sentence transitions.
- **Focus & Retention Tools:**
  - **Smart Header/Footer Skipping:** Automatically skips repeating headers, footers, and Western (`12`) / Arabic-Indic (`١٢`) / Roman (`viii`) page numbers.
  - **Auto-Resume & Per-Book Memory:** Remembers your exact page, sentence, preferred voice, and speed per book in SQLite.
  - **Smart Context Rewind:** Automatically rewinds 1 sentence when resuming after a 5+ minute break.
  - **Reading Sprint (Pomodoro) Timer:** Finishes the current sentence cleanly before pausing for a break.
  - **1-Key Bookmarks & Highlights (`B` / `H`):** Save passages and bilingual quick notes without touching the mouse.
- **Full Bilingual UI (`English` / `العربية`):** Seamless LTR/RTL mirroring using `i18next` and CSS logical properties.

---

## Architecture

LumenRead strictly follows **Clean Architecture** on **.NET 10** with inward-only dependencies (`Api` / `Infrastructure` → `Application` → `Domain`):

```text
LumenRead/
├── AGENT.md                        # Engineering rules, Clean Architecture & Git policies
├── PdfTts.slnx                     # .NET 10 solution
├── docs/features/                  # Modular per-feature specifications (01–09)
├── src/
│   ├── backend/
│   │   ├── PdfTts.Domain/          # Entities, value objects, Result<T> (0 external packages)
│   │   ├── PdfTts.Application/     # Use-case handlers, FluentValidation, ports
│   │   ├── PdfTts.Infrastructure/  # EF Core 10 + SQLite, Kokoro/Piper ONNX, LRU cache, metrics
│   │   └── PdfTts.Api/             # Thin Minimal APIs, Serilog, RFC 7807 ProblemDetails, health checks
│   └── frontend/                   # React 19 + TypeScript (strict) + Vite + Tailwind v4 + PDF.js
└── tests/
    ├── PdfTts.Domain.Tests/
    ├── PdfTts.Application.Tests/
    └── PdfTts.Api.IntegrationTests/
```

### Observability & Local Monitoring
- **Structured Logging:** Serilog writing to console + daily-rolling local files (`logs/pdftts-.log`, privacy-safe metadata only).
- **Health Probes:** `GET /health`, `GET /health/live`, and `GET /health/ready` (SQLite, local PDF storage, and loaded TTS engines).
- **Native Metrics:** `System.Diagnostics.Metrics.Meter("PdfTts.Api")` for synthesis latency, cache hits/misses, uploads, and errors.

---

## Quick Start

### Prerequisites
- [.NET 10 SDK](https://dotnet.microsoft.com/download) (or newer)
- [Node.js 20+](https://nodejs.org/)

### 1. Install Frontend Dependencies (first time only)
```bash
cd src/frontend
npm install
cd ../..
```

### 2. Run LumenRead (Visual Studio or CLI — Auto-Starts Frontend!)
Open `PdfTts.slnx` in **Visual Studio** and press **F5** (with `PdfTts.Api` as startup project), or run:
```bash
dotnet run --project src/backend/PdfTts.Api
```
ASP.NET Core (`SpaProxy`) automatically starts the Vite React frontend (`http://localhost:5173`), proxies `/api` to `http://localhost:5000`, and opens your browser. In published builds (`dotnet publish`), the compiled React SPA is served directly from `wwwroot/`.

### 3. Local Voice Models (`models/`, gitignored)
Place your local ONNX models in the repository root `models/` folder (auto-discovered on startup):
- **Piper (Fast CPU — English & Arabic):**
  - `models/piper/piper.exe` (from [rhasspy/piper releases](https://github.com/rhasspy/piper/releases))
  - `models/piper/voices/*.onnx` & `*.onnx.json` (e.g., `en_US-amy-medium`, `en_US-lessac-medium`, `ar_JO-clartts-medium`)
- **Kokoro (Multi-Speaker English):**
  - `models/kokoro/model.onnx`, `voices.bin`, `tokens.txt`, `espeak-ng-data/`

---

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Play / Pause |
| `←` / `→` | Previous / Next sentence (RTL-aware) |
| `[` / `]` | Decrease / Increase speed (`±0.1x`) |
| `F` | Toggle Spotlight Focus Mode |
| `B` | Bookmark current sentence |
| `H` | Permanently highlight current sentence |

---

## Running Tests

```bash
# Backend (.NET 10 — Domain, Application, and API Integration tests)
dotnet test PdfTts.slnx

# Frontend (Vitest + ESLint + strict TypeScript build)
cd src/frontend
npm test
npm run lint
npm run build
```

---

## Roadmap & Feature Specs

Detailed specs live in [`docs/features/`](docs/features/):
- [x] **01** — Local PDF Library Management (SQLite + local disk)
- [x] **02** — Virtualized PDF Reader & Bilingual Read-Along Highlighting
- [x] **03** — Gapless Playback Controls & Kokoro/Piper Bilingual Voice Engine
- [x] **04** — Auto-Resume, Per-Book Voice/Speed Memory & Bilingual UI
- [x] **05** — Spotlight Focus Mode & Eye-Friendly PDF Themes
- [x] **06** — Smart Header, Footer & Page-Number Skipping
- [x] **07** — Smart Context Rewind & Reading Sprint (Pomodoro) Timer
- [x] **08** — 1-Key Bookmarks, Highlights & Quick Notes
- [x] **09** — Live Speed-Adjusted ETA & Hardware Media Keys (`MediaSession API`)
- [x] **10** — Book Metadata, On-Demand Local PDF Extraction & Library KPIs
