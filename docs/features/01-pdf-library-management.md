# Feature 01 — Local PDF Library Management

**Phase:** 1 (MVP)  
**Primary Layers:** `Domain`, `Application`, `Infrastructure`, `Api`, `Frontend`

---

## 1. Goal
Allow users to upload, organize, open, and delete PDF e-books stored locally on disk with persistent metadata in SQLite—so clearing browser cache never loses books or reading progress.

## 2. Functional Requirements
- Upload a PDF via drag-and-drop or file picker.
- Validate file before saving:
  - Extension must be `.pdf`.
  - File header must start with PDF magic bytes (`%PDF-`).
  - Maximum file size: `150 MB`.
  - Reject empty or corrupted files with RFC 7807 `ProblemDetails`.
- Store raw PDF binary on local disk using a generated `Guid` filename (never trust user-supplied filenames on disk).
- Persist book metadata in SQLite: `Id`, `Title`, `OriginalFileName`, `StorageKey`, `FileSizeBytes`, `PageCount`, `DetectedLanguage` (`en` | `ar`), `CreatedAtUtc`, `LastOpenedAtUtc`.
- Display a clean bookshelf grid/list showing: title, language badge (`EN`/`AR`), page count, reading progress percentage, and quick actions (Open, Delete).
- Deleting a book removes both the SQLite record (and cascaded progress/bookmarks) and the PDF file on disk.

## 3. API Contracts
- `POST /api/books` (`multipart/form-data`) → `201 Created` returning `BookDto`
- `GET /api/books` → `200 OK` returning `IReadOnlyList<BookSummaryDto>` (ordered by `LastOpenedAtUtc desc`)
- `GET /api/books/{id}` → `200 OK` returning `BookDto` or `404 Not Found`
- `GET /api/books/{id}/file` → `200 OK` streaming `application/pdf` (with `EnableRangeProcessing: true` for fast PDF.js loading)
- `DELETE /api/books/{id}` → `204 No Content` or `404 Not Found`

## 4. Bilingual (Arabic & English) Considerations
- Preserve Arabic book titles in UTF-8 without mojibake.
- Render bookshelf cards cleanly in both LTR (`en`) and RTL (`ar`) layouts using Tailwind logical spacing.

## 5. Recommended PR Slices
1. `feat/library-domain-app`: `Book` entity, `IBookRepository`, `IFileStorageService`, upload/list/delete handlers, `FluentValidation` rules, and unit tests.
2. `feat/library-infra-persistence`: EF Core `BookConfiguration`, SQLite migration, `BookRepository`, `LocalFileStorageService`, and tests.
3. `feat/library-api-endpoints`: `LibraryEndpoints` + `WebApplicationFactory` integration tests.
4. `feat/library-ui`: React `LibraryView`, upload dropzone, delete confirmation modal, and `en`/`ar` translations.

## 6. Acceptance Criteria
- [ ] Uploading a valid English or Arabic PDF persists the file on disk and metadata in SQLite.
- [ ] Uploading a non-PDF or oversized file returns `400 Bad Request` with `ProblemDetails`.
- [ ] Streaming `/api/books/{id}/file` supports byte-range requests.
- [ ] Deleting a book removes both database rows and the physical file cleanly.
