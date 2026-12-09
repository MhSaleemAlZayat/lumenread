# Feature 08 — 1-Key Bookmarks, Highlights & Quick Notes

**Phase:** 2 (Focus Enhancements)  
**Primary Layers:** `Domain`, `Application`, `Infrastructure`, `Api`, `Frontend`

---

## 1. Goal
Let the reader save important passages and thoughts with a single keypress while listening—without breaking focus or reaching for the mouse.

## 2. Functional Requirements
- **1-Key Actions during Playback:**
  - Press `B` to bookmark the currently spoken sentence (shows a brief non-intrusive toast confirmation).
  - Press `H` to permanently highlight the currently spoken sentence on the PDF page.
- **Quick Notes:** Clicking a saved bookmark or highlight in the sidebar lets the user attach or edit a short text note (supporting both Arabic and English).
- **Bookmarks & Highlights Sidebar:**
  - Collapsible side panel listing all bookmarks/highlights for the current book ordered by page & sentence.
  - Shows page number, sentence snippet, optional note, and color badge.
  - Clicking any item jumps the PDF viewer and playback directly to that exact sentence.
  - Supports deleting items.

## 3. API Contracts
- `GET /api/books/{bookId}/bookmarks` → `200 OK` returning `IReadOnlyList<BookmarkDto>`
- `POST /api/books/{bookId}/bookmarks` (`{ pageNumber, sentenceIndex, textSnippet, kind: "Bookmark"|"Highlight", color?, note? }`) → `201 Created`
- `PATCH /api/books/{bookId}/bookmarks/{bookmarkId}` (`{ note?, color? }`) → `200 OK`
- `DELETE /api/books/{bookId}/bookmarks/{bookmarkId}` → `204 No Content`

## 4. Recommended PR Slices
1. `feat/bookmarks-domain-app`: `Bookmark` entity, `IBookmarkRepository`, CRUD handlers, validators, and unit tests.
2. `feat/bookmarks-infra-api`: EF Core configuration, SQLite migration, `BookmarkEndpoints`, and integration tests.
3. `feat/bookmarks-sidebar-ui`: `B`/`H` keyboard shortcuts, persistent highlight layer on `PdfPage`, collapsible sidebar, and `en`/`ar` translations.

## 5. Acceptance Criteria
- [ ] Pressing `B` or `H` saves the current sentence immediately without interrupting audio playback.
- [ ] Highlights render persistently when revisiting a page.
- [ ] Clicking a bookmark in the sidebar scrolls to the page and jumps playback to that sentence.
