# Issue 02 — Active Sentence Focus Lost & Not Tracking After Reopening a Book

**Status:** Resolved (Pending PR Merge)  
**Severity:** High (Breaks read-along visual tracking after auto-resume)  
**Affected Layers:** `Frontend` (`PdfReader.tsx`, `audioQueue.ts`, `PdfPage.tsx`)  
**GitHub Issue:** `#19`

---

## 1. Problem Statement

When a user stops reading an e-book, navigates back to the Library, reopens the same e-book, and starts playing from the previously stopped paragraph, the visual highlight/focus on the active sentence disappears and fails to reappear or advance along the page as audio plays.

---

## 2. Root Causes

1. **`setTimeout(..., 0)` race between `handleSentencesExtracted` and `queue.setSentences` (`PdfReader.tsx`):**
   - On reopen, `handleSentencesExtracted` highlighted the saved sentence in React state (`setActiveSentence(target)`) and scheduled `window.setTimeout(() => queueRef.current?.setRestoredPosition(target.id), 0)`.
   - Because React's passive `useEffect([orderedSentences])` can commit *after* `setTimeout(..., 0)`, `setRestoredPosition` searched a stale `this.sentences` array (containing only pre-rendered Pages 1–2), got `idx = -1`, and left `AudioQueueController.currentIndex = -1`.
   - Pressing Play then started from `orderedSentences[0]` (`p1-s0` on Page 1 — scrolled off-screen), immediately clearing the highlight on the saved page and playing Page 1 invisibly.
2. **Context Rewind jumping across unextracted page gaps (`audioQueue.ts`):**
   - When resuming on sentence 0 of a deep page (e.g., Page 26) before Page 25 was extracted, Context Rewind (`currentIndex - 1`) stepped backward across the gap onto the last sentence of Page 2 (off-screen).
3. **Async race between `getReadingProgress` and PDF load (`PdfReader.tsx`):**
   - `pendingResumeRef` was a mutable `useRef` rather than reactive state. When a cached PDF finished loading (or extracted Page 1–2) before `getReadingProgress` resolved, the scroll-to-page effect and sentence restore never re-ran.
4. **Mid-playback `setSentences` resetting `currentIndex` to `-1` (`audioQueue.ts`):**
   - If the active sentence was excluded by `skipHeaders` when neighboring pages loaded, `setSentences` reset `currentIndex = -1`, causing `audio.onended` (`currentIndex + 1`) to jump to index `0`.
5. **Unrendered target page not scrolled into view (`PdfReader.tsx` & `PdfPage.tsx`):**
   - `onActiveSentenceChange` did not sync `currentPage` or scroll an unmounted `[data-page-number]` container into view, and `PdfPage`'s `scrollIntoView` effect did not re-run once `sentences` finished mounting.

---

## 3. Implemented Fix

- **`AudioQueueController` (`src/frontend/src/services/audioQueue.ts`):**
  - Track `activeSentenceId` and `pendingRestoredId` so `setRestoredPosition` applies deterministically even if called before `setSentences` contains the target sentence.
  - Add `syncIdlePosition(sentenceId)` so idle Play always starts from the highlighted `activeSentence`.
  - Guard Context Rewind so it only rewinds to a sentence on the same or immediately preceding page (`current.pageNumber - candidate.pageNumber <= 1`).
  - Preserve the active sentence in `setSentences` during playback so `onended` always advances to the true next sentence instead of restarting at index `0`.
- **`PdfReader` (`src/frontend/src/features/reader/PdfReader.tsx`):**
  - Replace `pendingResumeRef` with reactive `pendingResume` state and restore the saved page + sentence deterministically regardless of whether PDF loading or `getReadingProgress` resolves first.
  - Apply `setRestoredPosition` synchronously inside the `orderedSentences` effect immediately after `queue.setSentences(orderedSentences)` (removing `setTimeout(..., 0)`).
  - Sync `currentPage` / `pageInput` on `onActiveSentenceChange` and scroll `[data-page-number]` into view when the active sentence belongs to an unrendered page.
- **`PdfPage` (`src/frontend/src/features/reader/PdfPage.tsx`):**
  - Re-run `scrollIntoView` when `[activeSentenceId, sentences, shouldRender]` become available, guarded by `lastScrolledActiveIdRef` to avoid redundant scroll jitter.

---

## 4. Verification
- Regression unit tests in `src/frontend/src/services/audioQueue.test.ts`:
  - `setRestoredPosition` called before `setSentences` still resumes at the exact restored sentence on Play.
  - Context Rewind never jumps across an unextracted page gap (e.g. Page 26 sentence 0 → Page 2).
  - Updating `setSentences` mid-playback (even when the active sentence is filtered out) keeps advancing cleanly to the next sentence on that page instead of jumping to index `0`.
- `npm test`, `npm run lint`, `npm run build`, and `dotnet test PdfTts.slnx`.
