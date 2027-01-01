# Feature 10 — Book Metadata, On-Demand Local Extraction & Library KPIs

**Phase:** 2 (Library Intelligence & Organization)  
**Primary Layers:** `Domain`, `Application`, `Infrastructure`, `Api`, `Frontend`  
**Tracking Issue:** `#15`

---

## 1. Goal
Provide rich, optional book metadata (category, author, publisher, publishing date, edition/version, ISBN, tags, description, page count) and library-level KPIs while streamlining the upload workflow: instead of choosing the book language before selecting a file, users pick/drop a PDF and configure details in a post-select **Book Details** modal where **Book Language is the only mandatory field** and all other properties can be entered manually or populated on demand via 100% local PDF inspection.

---

## 2. Functional Requirements

### Staged Upload & Book Details Modal
- Remove the pre-upload language dropdown from the Library header.
- Selecting or dropping a `.pdf` file stages it locally and opens the **Book Details** modal before uploading to the backend.
- Cancelling the modal discards the staged file cleanly (no orphan PDF on disk or row in SQLite).
- **Mandatory field:**
  - `Language` (`en` | `ar`) — must be selected before saving.
- **Optional fields:**
  - `Title` (defaults to filename without `.pdf` when left blank)
  - `Category` (curated bilingual presets: `Philosophy`, `Medical`, `Science`, `Algorithms`, `Computer Science`, `Mathematics`, `Engineering`, `History`, `Literature`, `Psychology`, `Business`, `Law`, `Religion`, `Art`, `Self-Help`, `General`, plus freeform custom category input)
  - `Author`
  - `Publisher`
  - `PublishedDate` (flexible string supporting year `2024`, `YYYY-MM`, or full date)
  - `Edition` (Edition / Version Number, e.g., `3rd Edition`, `v2.1`, `الطبعة الثانية`)
  - `Isbn` (ISBN-10 / ISBN-13)
  - `Tags` (comma-separated keywords/topics)
  - `Description` (short book summary or notes)
  - `PageCount` (integer >= 0, auto-populated on extraction when available)

### On-Demand Local PDF Extraction
- Extraction **never runs automatically** unless the user explicitly clicks **"Extract from Book"**.
- Runs 100% locally in the browser using `pdfjs-dist` (zero external network/cloud calls):
  - Reads PDF Info Dictionary & XMP metadata (`Title`, `Author`, `Subject`, `Keywords`, `CreationDate`, `numPages`).
  - Scans front-matter pages (up to first 5 pages) with bilingual heuristics for:
    - Book language suggestion (`ar` vs `en` script ratio)
    - ISBN-10 / ISBN-13
    - Edition / Version number
    - Publishing year / date
    - Publisher & Author fallback patterns
    - Local bilingual keyword classifier to suggest a `Category`
- Extracted fields populate the form for user review; users can accept, edit, or clear any value before saving.

### Editing Existing Books & Library KPIs
- Each book card displays available metadata badges (Language, Category, Author, Publishing Date, Edition/Version, Page Count, File Size) and provides an **Edit Details** button that opens the same modal for existing books—including on-demand **"Extract from Book"** against `/api/books/{id}/file`.
- Display a **Library KPI summary bar** showing:
  - Total Books
  - Total Pages
  - Distinct Categories
  - Language Split (`EN` / `AR`)
- Provide **Category filter pills** and a **Search box** (matching title, author, category, tags, publisher, ISBN) to filter the library instantly.

---

## 3. API Contracts
- `POST /api/books` (`multipart/form-data`) — accepts `file` + `language` (required) + optional form fields: `title`, `pageCount`, `category`, `author`, `publisher`, `publishedDate`, `edition`, `isbn`, `description`, `tags` → `201 Created` returning `BookDto`.
- `PUT /api/books/{id}` (`application/json`) — updates `title`, `language`, `pageCount`, `category`, `author`, `publisher`, `publishedDate`, `edition`, `isbn`, `description`, `tags` → `200 OK` returning updated `BookDto` or `404 Not Found` / `400 Bad Request` (`ProblemDetails`).
- `GET /api/books` and `GET /api/books/{id}` return the enriched `BookDto` including all optional metadata properties.

---

## 4. Persistence & Backward Compatibility
- Add nullable metadata columns (`Category`, `Author`, `Publisher`, `PublishedDate`, `Edition`, `Isbn`, `Description`, `Tags`) to `Books` table in SQLite.
- `AppDbContext.EnsureSchemaUpToDateAsync` inspects `PRAGMA table_info("Books")` and issues idempotent `ALTER TABLE "Books" ADD COLUMN ...` statements so existing local SQLite databases upgrade seamlessly without data loss.

---

## 5. Bilingual (Arabic & English) Considerations
- All modal labels, curated category display names, KPI cards, filter controls, and status messages are fully localized in `en.json` and `ar.json`.
- Use Tailwind CSS logical properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`) so modal forms, badges, and KPI grids mirror cleanly in RTL (`ar`).
- Front-matter extraction heuristics and category keyword matching support both English and Arabic text (e.g., `تأليف`, `دار النشر`, `الطبعة`, Arabic-Indic digits).

---

## 6. Acceptance Criteria
- [ ] Pre-upload language selector is removed; selecting/dropping a PDF opens the Book Details modal without uploading until Save.
- [ ] Saving requires Book Language; all other metadata properties are optional.
- [ ] Clicking **"Extract from Book"** extracts available metadata locally via `PDF.js` without cloud calls and fills the modal for review.
- [ ] Cancelling the modal discards the staged file without creating a book record or storing the PDF on disk.
- [ ] Existing books can be edited (and re-extracted on demand) via `PUT /api/books/{id}`.
- [ ] Library view displays book metadata on cards, a Library KPI summary bar, and Category filtering/search.
- [ ] Existing SQLite databases upgrade cleanly via idempotent schema migration.
- [ ] Full EN/AR localization and RTL layout verified.
- [ ] `dotnet build`, `dotnet test`, `npm test`, `npm run lint`, and `npm run build` all pass.
