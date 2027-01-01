#### **1. Confirmed Root Causes (From Logs & Code)**

From pdftts-20270101.log (`15.8s → 29.1s → 52.2s → 66.2s` cascading delays):

1. **Parallel 3-way prefetch race (audioQueue.ts):** `playFromIndex` fires `N`, `N+1`, and `N+2` simultaneously. Prefetched sentences race ahead of the active sentence `N` for Kokoro's single-slot lock (and cause 3-way CPU contention on Piper too).
2. **Non-cancellable Kokoro generation blocking `_gate` (KokoroTtsEngine.cs):** `_tts.Generate(...)` cannot be cancelled once started, so aborted prefetches hold `_gate` for 15–25s while the newly selected paragraph waits.
3. **Unbound & conservative CPU thread count (KokoroTtsEngine.cs, DependencyInjection.cs):** `KokoroOptions.NumThreads` defaults to `ProcessorCount / 2` (4 of 8 cores) and is not bound from `appsettings.json`.
#### **2. Step-by-Step Fix Plan**
##### **Step 1 — Document Issue (`docs/issues/03-kokoro-switch-and-prefetch-latency.md`)**

- Record the measured log timings, queue pile-up trace, and optimization architecture.

##### **Step 2 — Priority-First Sequential Prefetching (`src/frontend/src/services/audioQueue.ts`)**

- **Active sentence first:** In `playFromIndex(index)`, await `ensureBuffered(sentence)` for the active sentence `N` **before** starting any lookahead prefetch. This guarantees `N` enters the backend immediately with zero competition from `N+1`/`N+2`.
- **Sequential background lookahead:** Once `N` is buffered and audio playback starts (`audio.play()`), launch `prefetchLookaheadSequentially(index, generation)`:
    - Prefetch `N+1` alone; wait for it to resolve before prefetching `N+2`.
    - Exit immediately if `generation` changes, playback stops, or voice/speed changes.
- **Voice-switch hygiene (`setVoice`):** Keep `clearPrefetchAndAbort()` so all stale Piper/Kokoro prefetches are cancelled before requesting `N` in the new voice.
- **Update unit tests (`src/frontend/src/services/audioQueue.test.ts`):**
    - Verify `N` is synthesized first before `N+1`, and `N+1` completes before `N+2` starts (while still prefetching 2 sentences ahead during playback).
    - Verify switching voice or jumping paragraphs aborts the single in-flight prefetch and immediately prioritizes the newly selected sentence.

##### **Step 3 — Cancellable Kokoro Generation & Thread Tuning (`src/backend/PdfTts.Infrastructure/`)**

- **Cancellable ONNX synthesis (KokoroTtsEngine.cs):**
    - Switch from `_tts.Generate(...)` to `SherpaOnnx.OfflineTts.GenerateWithCallback(...)` (confirmed present in the installed `org.k2fsa.sherpa.onnx` `v1.12.40` assembly) with a callback returning `ct.IsCancellationRequested ? 0 : 1`.
    - When the browser aborts a prefetch on paragraph jump or voice switch, `HttpContext.RequestAborted` cancels `ct`, `sherpa-onnx` stops between internal chunks, and `_gate` is released immediately instead of blocking for 15–25s.
    - Keep a fallback/clean error handling path for `OperationCanceledException` so cancelled prefetches log at `Debug` level (not `Error`).
- **Bind & tune `NumThreads` (KokoroTtsEngine.cs, DependencyInjection.cs, appsettings.json):**
    - Default `KokoroOptions.NumThreads` to `Math.Clamp(Environment.ProcessorCount - 2, 2, 8)` (6 threads on an 8-core CPU instead of 4, leaving 2 cores free for UI/OS) and bind `Tts:Kokoro:NumThreads` from `appsettings.json` so users can tune it without recompiling.
- **Sanitize text for Kokoro too:** Reuse clean whitespace/invalid-char sanitization before calling `OfflineTts` so stray PDF characters never slow down or break Kokoro phonemization.

##### **Step 4 — Verification & Benchmarking**

- Run full suites: `npm test`, `npm run lint`, `npm run build`, and `dotnet test PdfTts.slnx`.
- Verify with real backend logs that:
    - Switching Piper → Kokoro only sends **1 immediate request** (`N`), never 3 piled-up requests.
    - Paragraph transitions with Kokoro no longer stack (`29s → 52s → 66s`), and jumping paragraphs aborts in-flight Kokoro prefetch cleanly.
    - Piper synthesis times also drop back to ~1.4–2.3s (no 3-process CPU contention).

---

#### **3. Expected Impact**

|Scenario|Before|After|
|---|---|---|
|Switch Piper → Kokoro (first sentence starts)|29–52s (blocked behind `N+1`/`N+2`)|~8–13s (active sentence runs immediately alone, with 6 threads)|
|Jump to another paragraph while Kokoro prefetches|Waits 15–66s for queued prefetches|Cancels active prefetch at next chunk & runs target immediately|
|Move from paragraph to paragraph during playback|Frequent gaps from lock pile-up|`N+1` synthesizes cleanly during `N` playback with no queue backlog|
|Piper paragraph transitions|4.8–6.3s (3 parallel `piper.exe` processes)|~1.4–2.3s (single process at a time)|
