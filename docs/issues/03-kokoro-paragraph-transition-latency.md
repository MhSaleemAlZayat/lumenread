# Issue 03 — Kokoro Voice-Switch & Paragraph Transition Latency

**Status:** Resolved (Pending PR Merge)  
**Severity:** Medium–High (Degrades read-along flow on Kokoro voice switches and paragraph transitions)  
**Area:** Frontend playback queue (`audioQueue.ts`), TTS API/Application (`SynthesizeSentenceHandler.cs`), Kokoro & Piper engines (`KokoroTtsEngine.cs`, `PiperTtsEngine.cs`, `DependencyInjection.cs`)  
**GitHub Issue:** `#21`

---

## 1. Problem Statement

After switching the active voice from Piper to Kokoro—or moving between paragraphs while using Kokoro—playback can take tens of seconds before audio starts.

Although the app advertises two-sentence lookahead prefetching (`docs/features/03-bilingual-tts-playback.md`), `AudioQueueController.playFromIndex()` currently fires the active sentence `N` and two speculative lookahead requests (`N+1`, `N+2`) **simultaneously**, while `KokoroTtsEngine` serializes all synthesis behind a single `SemaphoreSlim _gate = new(1, 1)`.

### Observed Baseline Evidence (`src/backend/PdfTts.Api/logs/pdftts-20270101.log`)
From a real Piper → Kokoro voice-switch session on an 8-logical-core CPU (`models/kokoro/model.onnx`, 128 MB, `NumThreads = 4`):

```text
Piper (single request):        ~1.4s – 2.3s
Piper (3 concurrent requests): ~4.8s – 6.3s  (3 parallel piper.exe processes competing for CPU)
Kokoro (83 chars):             15.8s
Kokoro (63 chars):             29.1s         (queued behind 83-char request on _gate)
Kokoro (108 chars):            52.2s         (queued behind prior requests on _gate)
Kokoro (189 chars):            66.2s         (cascading head-of-line pile-up)
```

This shows **both** a throughput factor and an integration/scheduling bottleneck:
1. **Frontend 3-way race (`audioQueue.ts`):** Firing `N`, `N+1`, and `N+2` concurrently allows speculative lookahead work to grab Kokoro's `_gate` *ahead* of the active sentence `N` (and triggers 3-way CPU contention on Piper).
2. **Non-cancellable native generation (`KokoroTtsEngine.cs`):** `_tts.Generate(...)` runs synchronously inside `Task.Run(...)`. Aborting an HTTP prefetch on voice switch or paragraph jump does not stop an already-running native call, so stale work keeps holding `_gate` for 15–25s. (Inspection of the installed `org.k2fsa.sherpa.onnx` `v1.12.40` assembly confirms `OfflineTts.GenerateWithCallback` / `GenerateWithCallbackProgress` is exposed and supports stopping generation between chunks when the callback returns `0`.)
3. **Unbound thread configuration (`DependencyInjection.cs`):** `KokoroOptions.NumThreads` defaults to `ProcessorCount / 2` (4 of 8 cores) and is not currently bound from `appsettings.json`, preventing clean empirical tuning.
4. **Voice-switch restart cost:** `setVoice()` intentionally clears buffered/pending audio and re-synthesizes the active sentence in the new voice, so a single active-sentence synthesis delay after switching is expected—but it must not be multiplied by queued speculative lookaheads or stale native calls.

---

## 2. Relevant Implementation

- `src/frontend/src/services/audioQueue.ts`: `setVoice()` clears buffered and pending audio; `playFromIndex()` calls `ensureBuffered(sentence)` and `prefetchLookahead(index)` concurrently.
- `src/backend/PdfTts.Infrastructure/Tts/KokoroTtsEngine.cs`: synthesis is serialized via `SemaphoreSlim _gate = new(1, 1)` and invokes synchronous `_tts.Generate(...)` inside `Task.Run`.
- `src/backend/PdfTts.Infrastructure/DependencyInjection.cs`: binds `KokoroOptions` file paths from `Tts:Kokoro:*` but does not bind `NumThreads`.
- `src/backend/PdfTts.Infrastructure/Tts/PiperTtsEngine.cs`: spawns a separate `piper.exe` process per synthesis request (vulnerable to CPU contention when 3 requests fire simultaneously).
- `src/backend/PdfTts.Application/Features/Tts/SynthesizeSentenceHandler.cs`: records total synthesis latency and cache hit/miss metrics; logs requests exceeding 2000ms.
- `docs/features/03-bilingual-tts-playback.md`: defines two-sentence lookahead prefetching and gapless transitions.

---

## 3. Merged Execution Plan

### Phase 1 — Instrument & Measure by Phase (Privacy-Safe)
Before tuning thread counts or changing concurrency assumptions, separate queue wait from actual ONNX generation time (logging metadata only—never PDF text):

1. **Backend instrumentation (`KokoroTtsEngine.cs`):**
   - Measure and log `GateWaitMs` (time spent in `await _gate.WaitAsync(ct)`) separately from `GenerateMs` (native `OfflineTts` execution time) alongside `VoiceId`, `TextLength`, and `Cancelled` status.
   - Bind `Tts:Kokoro:NumThreads` in `DependencyInjection.cs` (and expose optional `NumThreads` in `appsettings.json`) so thread counts can be benchmarked cleanly without recompiling.
2. **Controlled baseline run (Piper vs Kokoro on identical text & speed):**
   - Record voice-change → active request start, request start → completion for `N`, `N+1`, `N+2`, `GateWaitMs` vs `GenerateMs`, cache hit/miss, and audio-end → next-audio-start transition gap.
   - Repeat with the same voice/speed to separate cold-start, cache hit, and steady-state behavior.

### Phase 2 — Confirm & Classify the Bottleneck
Use the Phase 1 breakdown to confirm the contribution of each factor:
- **Voice-switch restart latency:** First Kokoro request after switching is slow, while subsequent prefetched sentences are ready before the current sentence ends.
- **Queue / scheduling head-of-line blocking:** `GateWaitMs` is large because speculative lookaheads (`N+1`, `N+2`) or aborted requests occupy `_gate` ahead of active sentence `N`.
- **Steady-state single-session throughput limit (RTF > 1.0):** `GenerateMs` for a single sentence exceeds its spoken audio duration even with zero `GateWaitMs`.

### Phase 3 — Smallest Scheduling & Cancellation Fixes Supported by Measurements
Preserve Kokoro's single-session `_gate` safety while eliminating queue contention and stale-work blocking:

1. **Priority-first sequential prefetch (`src/frontend/src/services/audioQueue.ts`):**
   - In `playFromIndex(index)`, await `ensureBuffered(sentence)` for the active sentence `N` **first** and start audio playback before launching any speculative lookahead.
   - Run lookahead **sequentially** (`N+1` alone; only start `N+2` once `N+1` completes), tied to `playGeneration` so jumping paragraphs or switching voices aborts the single in-flight prefetch cleanly.
   - Keep `setVoice()` restart behavior explicit in queue state (buffering indicator visible; stale audio/responses from the previous voice are always discarded and can never become active).
2. **Safe mid-flight cancellation (`src/backend/PdfTts.Infrastructure/Tts/KokoroTtsEngine.cs`):**
   - Replace `_tts.Generate(...)` with `OfflineTts.GenerateWithCallback(...)`, returning `ct.IsCancellationRequested ? 0 : 1` from the callback so aborted prefetches stop between native chunks and release `_gate` promptly without ever disposing or reusing `_tts` while native work is active.
   - Log cancelled requests at `Debug` level (not `Error`).
3. **Empirical throughput ladder (only as needed based on Phase 1–2 measurements):**
   1. Benchmark `Tts:Kokoro:NumThreads` across `2 / 4 / 6 / 8` on this machine (measuring `GenerateMs` and CPU load; do not assume more threads are faster without data) and select the empirically fastest default.
   2. If Kokoro generation remains slower than real-time playback (`RTF > 1.0`), optionally reduce speculative lookahead to `1` sentence on slow engines so the nearest sentence stays prioritized without wasted work.
   3. Only if `SherpaOnnx.OfflineTts` thread-safety and runtime guarantees explicitly allow it, evaluate a bounded session pool (comparing CPU, RAM, latency, and stability). **Never** remove `_gate` on an unverified concurrency assumption.
   4. If hardware CPU throughput remains the hard ceiling after optimal scheduling and thread tuning, document the measured machine-specific Kokoro limit clearly while keeping Piper as the fast CPU default.

### Phase 4 — Regression Coverage
1. **Frontend queue unit tests (`src/frontend/src/services/audioQueue.test.ts` using a controllable synthesis stub):**
   - Switching voices aborts stale pending work, discards any late response from the old voice, and requests the active sentence with the new voice.
   - Active sentence `N` is requested and resolved **before** lookahead `N+1` starts, and `N+1` completes before `N+2` starts.
   - Slow lookahead (`N+1`) never delays playback of an already-ready active sentence `N`.
   - Playback advances immediately when `N+1` is buffered and accurately reports `isBuffering = true` when it is not.
2. **Backend tests (`tests/PdfTts.Api.IntegrationTests/Infrastructure/TtsInfrastructureTests.cs`):**
   - Cover `KokoroOptions.NumThreads` configuration binding, cancellation handling, and `_gate` serialization invariants.

### Phase 5 — Verification on Representative Hardware

#### Controlled Same-Text Benchmark (8-Logical-Core CPU, `speed = 1.0`)
Three representative English sentences (`short`: 61 chars, `medium`: 114 chars, `long`: 183 chars) measured sequentially with `GateWaitMs = 0`:

| Engine / Config | Short (61 chars) | Medium (114 chars) | Long (183 chars) | Steady-State RTF |
|---|---|---|---|---|
| **Piper** (`en_US-amy-medium`, sequential) | 5.00s (4.65s audio, cold) | 3.96s (7.36s audio) | 3.10s (10.77s audio) | **0.29–0.54** (faster than real-time) |
| **Kokoro** (`kokoro_af_bella`, `NumThreads=2`) | 12.16s (3.79s audio) | **18.27s** (6.30s audio) | **33.12s** (10.51s audio) | **2.90–3.20** |
| **Kokoro** (`kokoro_af_bella`, `NumThreads=4`) | 11.63s (3.79s audio) | 19.21s (6.30s audio) | 42.81s (10.51s audio) | 3.05–4.07 |
| **Kokoro** (`kokoro_af_bella`, `NumThreads=6`) | 35.96s (3.79s audio) | 73.94s (6.30s audio) | OOM (`Resize bad allocation`) | 9.48–11.74 (thrashing) |

#### Key Conclusions from Measurements
1. **Scheduling fix eliminated `_gate` pile-up:** Priority-first sequential prefetching in `audioQueue.ts` + `GenerateWithCallback` cancellation in `KokoroTtsEngine.cs` eliminates the cascading `29s → 52s → 66s` queue wait and prevents 3-way CPU contention on Piper (`4.8–6.3s` → `3.1–3.9s`).
2. **Thread tuning saved ~9.7s on long sentences & prevented OOM:** Defaulting `KokoroOptions.NumThreads` to `Math.Clamp(Environment.ProcessorCount / 4, 2, 4)` (`2` on 8-logical-core CPUs, configurable via `Tts:Kokoro:NumThreads`) outperformed `4` threads on medium/long sentences and avoided the severe 6-thread slowdown/OOM.
3. **Measured CPU hardware ceiling:** Kokoro (82M ONNX on CPU) runs at **RTF ≈ 2.9–3.2** even with `GateWaitMs = 0`. For truly gapless continuous reading on CPU-only laptops, **Piper** (`RTF 0.29–0.54`) remains the recommended real-time engine, while Kokoro now starts the active sentence immediately without queuing behind speculative lookaheads and cancels promptly when jumping paragraphs or switching voices.

---

## 4. Acceptance Criteria
- [ ] Delay is measured and attributed separately to `GateWaitMs`, `GenerateMs`, cache behavior, and voice-switch restart time (with zero PDF text logged).
- [ ] Active sentence `N` is never delayed behind speculative lookahead (`N+1`, `N+2`) on either Kokoro or Piper.
- [ ] Voice switching aborts stale work cleanly and never lets a previous voice's response become active audio or reuse stale cache entries.
- [ ] Aborting an in-flight Kokoro request cancels native generation cleanly via `GenerateWithCallback` and releases `_gate` without unsafe session disposal/reuse.
- [ ] `Tts:Kokoro:NumThreads` is bound from configuration and validated with measured benchmarks.
- [ ] Automated frontend & backend regression tests cover queue ordering, voice switching, buffering state, and Kokoro gate/cancellation behavior.
- [ ] Controlled Piper vs Kokoro before/after measurements are recorded, and all build/lint/test checks pass.

---

## 5. Risks & Constraints
- **Session thread safety:** Concurrent calls into a single `OfflineTts` instance may be unsafe; keep `_gate` serialization intact unless SherpaOnnx guarantees are verified.
- **Thread oversubscription:** Higher `NumThreads` can increase ONNX thread-sync overhead and hurt CPU latency; every thread-count change must be backed by measurements.
- **Native callback granularity:** `GenerateWithCallback` cancels between internal audio chunks (not mid-kernel), so cancellation latency is bounded by one chunk rather than strictly instantaneous; never dispose `_tts` while native code is running.
- **Privacy:** Keep all new timing logs strictly metadata-only (`VoiceId`, `Engine`, `TextLength`, `GateWaitMs`, `GenerateMs`, `Cancelled`).
