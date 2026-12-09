# Feature 03 — Playback Controls & Bilingual Voice Engine (Kokoro + Piper)

**Phase:** 1 (MVP)  
**Primary Layers:** `Domain`, `Application`, `Infrastructure`, `Api`, `Frontend`

---

## 1. Goal
Provide natural, low-latency, offline speech synthesis in **English** and **Arabic** using local ONNX models (**Kokoro** and **Piper**), paired with gapless read-along playback controls.

## 2. Functional Requirements
### Backend TTS Engine Architecture
- Define `ITtsEngine` in `PdfTts.Application`:
  - `TtsEngineType EngineType { get; }`
  - `IReadOnlyList<VoiceInfo> GetVoices();`
  - `Task<SynthesizedAudio> SynthesizeAsync(SynthesisRequest request, CancellationToken ct);`
- Implement two adapters in `PdfTts.Infrastructure`:
  - **`KokoroTtsEngine`:** High-naturalness multi-speaker English voices (`en-US`, `en-GB`) via ONNX Runtime.
  - **`PiperTtsEngine`:** Fast CPU neural voices for **Arabic** (e.g., `ar_JO-kareem`) and **English**.
- **`TtsEngineRouter`:** Resolves the correct engine by `VoiceId` and validates voice/language compatibility.
- **`AudioCacheService`:** Bounded LRU cache keyed by `SHA256(normalizedText + voiceId + speed)` so replaying or resuming is instant.
- **Validation:**
  - `Text`: Required, trimmed length `1..1000` characters.
  - `Speed`: Strictly `0.5` to `2.5`.
  - `VoiceId`: Must exist in registered voices.

### Frontend Playback & Prefetch Queue (`audioQueue.ts`)
- **Controls:** Play / Pause (`Space`), Previous Sentence (`ArrowLeft`/`ArrowRight`), Next Sentence, Speed slider (`0.5x`–`2.5x`), Voice selector grouped by Language (`English` / `Arabic`) + Engine (`Kokoro` / `Piper`).
- **1-Click Voice Preview:** Small play icon next to each voice in the selector to hear a short sample before switching.
- **2-Sentence Lookahead Prefetching:** While sentence `N` plays, synthesize `N+1` and `N+2` in the background so transitions have zero audible gap.
- **Instant Cancellation & Cleanup:** Abort pending HTTP requests via `AbortController` on jump/voice change, and call `URL.revokeObjectURL()` when evicting played audio blobs.
- **Instant Speed Feedback:** Changing speed updates `audio.playbackRate` on the active audio element immediately and passes the new speed to the backend for newly prefetched sentences.

## 3. API Contracts
- `GET /api/voices?language=en|ar` → `200 OK` returning `IReadOnlyList<VoiceDto>`
- `POST /api/tts/synthesize` (`{ text, voiceId, speed }`) → `200 OK` returning `audio/wav`
- `POST /api/tts/preview` (`{ voiceId }`) → `200 OK` returning short `audio/wav` sample in the voice's native language

## 4. Bilingual (Arabic & English) Considerations
- Default English books to a Kokoro English voice; default Arabic books to a Piper Arabic voice.
- Support optional **Auto-Language Switch**: detect Arabic vs. English script per sentence (`UnicodeLanguageDetector`) so mixed-language books seamlessly use the appropriate voice.

## 5. Recommended PR Slices
1. `feat/tts-domain-app`: `VoiceId`, `PlaybackSpeed`, `ITtsEngine`, `ITtsEngineRouter`, `SynthesizeSentenceHandler`, validators, and unit tests.
2. `feat/tts-piper-engine`: `PiperTtsEngine` (Arabic + English) + `AudioCacheService` + adapter tests.
3. `feat/tts-kokoro-engine`: `KokoroTtsEngine` (English multi-speaker) + `TtsEngineRouter` + tests.
4. `feat/tts-api-endpoints`: `TtsEndpoints` (`/api/voices`, `/api/tts/synthesize`, `/api/tts/preview`) + integration tests.
5. `feat/player-audio-queue-ui`: `audioQueue.ts`, `PlayerBar.tsx`, voice picker with preview, and keyboard shortcuts.

## 6. Acceptance Criteria
- [ ] Both English (Kokoro & Piper) and Arabic (Piper) voices synthesize cleanly offline.
- [ ] Cancelling a request (via jump or voice switch) aborts in-flight synthesis via `CancellationToken`.
- [ ] Transitions between consecutive sentences have no noticeable delay thanks to 2-sentence prefetching.
- [ ] Speed bounds (`0.5`–`2.5`) and text length (`<= 1000`) are enforced with unit-tested validators.
