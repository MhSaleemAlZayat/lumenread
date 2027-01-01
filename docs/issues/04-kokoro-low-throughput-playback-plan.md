# Issue 04 — Kokoro Low-Throughput Playback Plan

**Status:** In progress
**Related issue:** `docs/issues/03-kokoro-paragraph-transition-latency.md`
**Goal:** Keep Kokoro available while reducing click-to-audio delay and determining whether this machine can support continuous Kokoro playback.

## Current evidence

The current branch fixes queue priority and serializes lookahead. Its queue unit tests pass. Fresh same-text API measurements on the development machine, using CPU inference and cache misses, still show Kokoro generation slower than the audio duration:

| Kokoro threads | Input | Generation | Returned WAV duration | RTF |
|---:|---:|---:|---:|---:|
| 2 | 94 chars | 12.22 s | 5.01 s | 2.44x |
| 2 | 155 chars | 17.17 s | 8.53 s | 2.01x |
| 4 | 155 chars | 21.46 s | 8.52 s | 2.52x |

The matching Piper requests took 1.76 s and 2.73 s for the two-thread comparison, producing 6.40 s and 9.59 s WAVs respectively. The tested machine has an Intel Core i7-8650U, 32 GB RAM, and Intel UHD 620 graphics. The current Kokoro configuration explicitly uses the CPU provider.

These results show that queue contention is no longer the main measured cost. Kokoro's CPU synthesis throughput is still below real time, so more lookahead alone can delay the first sound and postpone, rather than eliminate, later gaps.

## Execution update

- Corrected Kokoro output-duration logging to use `audio.Samples.Length / audio.SampleRate`; the prior `NumSamples` value overstated WAV duration by roughly 10x on the measured runs. Detailed per-sentence timing now logs at `Debug`.
- Verified the SherpaOnnx callback path. The first PCM arrived about 12.06 seconds into a 12.22-second synthesis in the short-sentence trial, so it did not reduce click-to-first-audio delay. The experimental streaming endpoint and player were removed.
- Implemented an opt-in **Prepare next 10** path. It synthesizes sequentially while playback is paused, persists Kokoro WAVs in a bounded IndexedDB cache, and uses prepared audio during normal queue playback. Keys include voice, speed, normalized text, and a cache-version marker; eviction is bounded by 120 entries and 128 MiB. Preparation cancels on sentence, voice, or speed changes and on playback actions, including keyboard and media-session controls.
- Automated verification: all 46 frontend tests pass, all 87 backend tests pass, and frontend build and lint pass. The build retains the existing large-chunk warning. A real-browser playback/timing check remains to be completed.

## Plan

### Phase 1 — Make timing measurements trustworthy

1. Fix Kokoro audio-duration logging. The current `NumSamples / SampleRate` value is roughly ten times the duration of the returned WAV in the measured runs. Derive duration from the actual sample array or encoded WAV data and add a test covering the calculation.
2. Log per-sentence timing at `Debug`; keep slow-request summaries at `Warning` and model initialization at `Information`.
3. Record fresh cache-miss measurements for a short, medium, and long input at speed 1.0 for Piper and Kokoro. Keep the text identical between engines and record end-to-end request time, WAV duration, RTF, thread count, and cache status.
4. Measure the frontend's click-to-first-audio and audio-end-to-next-audio gaps separately. API generation time alone does not capture browser playback and queue behavior.

### Phase 2 — Prototype early audio delivery from Kokoro (evaluated)

1. Verify the installed SherpaOnnx `GenerateWithCallback` callback contract, its chunk cadence, and its cancellation behavior with the exact package version in this repository.
2. Prototype a cancellable streaming path that forwards generated audio chunks as they become available instead of waiting for a complete sentence WAV. Keep the existing full-WAV path as a fallback during the prototype.
3. Use a bounded channel or equivalent backpressure between native generation and HTTP response writing. Propagate request cancellation, keep the Kokoro session protected while native work is active, and ensure errors/cancellation terminate the response cleanly.
4. Add frontend playback support for streamed chunks only if the browser can play the returned format incrementally without accumulating the entire sentence first. Measure first-audio delay and sustained underruns in the real browser.

**Result:** the callback endpoint's first PCM arrived at 12.06 s for a 12.22 s complete sentence. This does not meet the plan's goal of reducing first-audio latency. The streaming prototype was removed; do not ship this path unless a different model or SherpaOnnx version demonstrates early chunk delivery on the target hardware.

### Phase 3 — Prepared-audio mode (initial path implemented; browser validation pending)

1. Let a reader request preparation for the next ten sentences while paused. Show progress and allow cancellation. **Implemented** in the player bar.
2. Store generated sentence audio in a bounded browser IndexedDB cache keyed by normalized text hash, voice ID, speed, and model/version marker. No PDF text or audio leaves the device. **Implemented**.
3. Let the existing queue use prepared audio immediately on a cache hit; unprepared sentences continue using the regular API path. **Implemented**.
4. Confirm real-browser persistence across reload, cache hit behavior, cancellation, and cache eviction. **Pending**.
5. Consider a background refill control for later sentences only after the first prepared batch is verified. Do not synthesize during playback on this CPU by default because it competes with playback and is slower than real time.

Prepared mode can provide smooth playback after its preparation cost. It must not be presented as zero-wait playback when audio is not ready.

### Phase 4 — Benchmark acceleration options

1. Keep CPU thread tuning configurable and benchmark 1, 2, and 4 threads on the target machine with repeated, identical inputs. Do not increase the default based on core count alone; the measured 4-thread sample was slower than 2 threads.
2. Check whether the installed SherpaOnnx package and model support a faster execution provider on this machine. Treat Intel UHD 620 acceleration as unverified until a working provider is demonstrated end to end.
3. Evaluate a smaller or quantized Kokoro-compatible model only when a compatible, authorized local artifact is available. Compare output quality, voice support, memory use, and RTF against the current model.
4. Do not remove the single-session gate or create multiple Kokoro sessions unless SherpaOnnx thread-safety is established and a benchmark shows a net benefit without destabilizing Piper or the UI.

### Phase 5 — Decide how Kokoro is offered

Keep Piper as the default voice for interactive, gapless reading. Keep Kokoro selectable as a high-naturalness voice during this trial, with clear buffering state.

After the prototype, choose one Kokoro experience based on measured results:

- **Live mode:** offer it for continuous playback only if sustained RTF is at or below `1.0` and the p95 transition gap is at most `500 ms` on the supported machine.
- **Prepared mode:** offer it when pre-generated audio has enough coverage to avoid underruns; show the preparation step and remaining wait.
- **Optional slow mode:** retain Kokoro as a user-selected voice with honest buffering indicators if it improves first-audio delay but cannot meet sustained real-time playback.
- **Remove Kokoro from this deployment:** if streaming/preparation is too costly or complex and users do not accept slow starts or preparation waits. Keep the backend code only if another supported machine or deployment target demonstrates real-time performance.

## Regression and verification

- Extend queue tests for chunk arrival, cancellation during voice switch/jump, stale chunk rejection, and buffering state.
- Add backend tests for callback cancellation, channel completion/error behavior, bounded buffering, and corrected WAV-duration calculation.
- Benchmark short, medium, and long same-text cache misses in the actual browser at the target machine's normal CPU load.
- Run a continuous playback trial of at least ten minutes and record first-audio delay, p50/p95 transition gap, generated-audio coverage, and memory/cache growth.
- Verify that Piper performance and playback remain unchanged when Kokoro work is cancelled or prepared in the background.

## Exit criteria

The trial is successful if at least one honest Kokoro mode is useful on the target machine: live mode meets the RTF/gap targets, or prepared mode reliably plays without underruns after preparation. If neither mode is acceptable to the user, remove Kokoro from the supported voice choices for this CPU-only deployment and keep Piper as the supported default.
