import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Loader2, Sparkles, X } from 'lucide-react';
import { extractBookMetadataFromSource } from '../../services/pdfMetadataExtractor';
import {
  BOOK_CATEGORIES,
  type BookDto,
  type BookLanguageCode,
  type BookMetadataInput,
} from '../../types/library';

const CUSTOM_CATEGORY_SENTINEL = '__custom__';

function isPresetCategory(value: string): boolean {
  return (BOOK_CATEGORIES as readonly string[]).includes(value);
}

function stripPdfExtension(fileName: string): string {
  return fileName.replace(/\.pdf$/i, '').trim();
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface BookMetadataSubmitData {
  language: BookLanguageCode;
  metadata: BookMetadataInput;
}

interface BookMetadataModalProps {
  mode: 'upload' | 'edit';
  file?: File;
  book?: BookDto;
  isSubmitting: boolean;
  submitError: string | null;
  onSubmit: (data: BookMetadataSubmitData) => void;
  onCancel: () => void;
}

export function BookMetadataModal({
  mode,
  file,
  book,
  isSubmitting,
  submitError,
  onSubmit,
  onCancel,
}: BookMetadataModalProps) {
  const { t } = useTranslation();

  const initialCategory = book?.category ?? '';
  const initialIsCustom = Boolean(initialCategory && !isPresetCategory(initialCategory));

  const [language, setLanguage] = useState<BookLanguageCode | ''>(
    mode === 'edit' && book ? (book.detectedLanguage === 1 ? 'ar' : 'en') : '',
  );
  const [languageError, setLanguageError] = useState(false);

  const [title, setTitle] = useState(
    mode === 'edit' && book ? book.title : file ? stripPdfExtension(file.name) : '',
  );
  const [categorySelect, setCategorySelect] = useState<string>(
    initialIsCustom ? CUSTOM_CATEGORY_SENTINEL : initialCategory,
  );
  const [customCategory, setCustomCategory] = useState<string>(
    initialIsCustom ? initialCategory : '',
  );
  const [author, setAuthor] = useState(book?.author ?? '');
  const [publisher, setPublisher] = useState(book?.publisher ?? '');
  const [publishedDate, setPublishedDate] = useState(book?.publishedDate ?? '');
  const [edition, setEdition] = useState(book?.edition ?? '');
  const [isbn, setIsbn] = useState(book?.isbn ?? '');
  const [pageCount, setPageCount] = useState(
    book && book.pageCount > 0 ? String(book.pageCount) : '',
  );
  const [tags, setTags] = useState(book?.tags ?? '');
  const [description, setDescription] = useState(book?.description ?? '');

  const [isExtracting, setIsExtracting] = useState(false);
  const [extractMessage, setExtractMessage] = useState<{
    tone: 'success' | 'neutral' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting && !isExtracting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, isExtracting, onCancel]);

  const handleExtractFromBook = async () => {
    const source = mode === 'upload' ? file : book ? `/api/books/${book.id}/file` : undefined;
    if (!source) return;

    setIsExtracting(true);
    setExtractMessage(null);
    try {
      const extracted = await extractBookMetadataFromSource(
        source,
        file?.name ?? book?.originalFileName,
      );

      if (extracted.language) {
        setLanguage(extracted.language);
        setLanguageError(false);
      }
      if (extracted.title) setTitle(extracted.title);
      if (extracted.category) {
        if (isPresetCategory(extracted.category)) {
          setCategorySelect(extracted.category);
          setCustomCategory('');
        } else {
          setCategorySelect(CUSTOM_CATEGORY_SENTINEL);
          setCustomCategory(extracted.category);
        }
      }
      if (extracted.author) setAuthor(extracted.author);
      if (extracted.publisher) setPublisher(extracted.publisher);
      if (extracted.publishedDate) setPublishedDate(extracted.publishedDate);
      if (extracted.edition) setEdition(extracted.edition);
      if (extracted.isbn) setIsbn(extracted.isbn);
      if (typeof extracted.pageCount === 'number' && extracted.pageCount > 0) {
        setPageCount(String(extracted.pageCount));
      }
      if (extracted.tags) setTags(extracted.tags);
      if (extracted.description) setDescription(extracted.description);

      if (extracted.extractedFieldCount > 0) {
        setExtractMessage({
          tone: 'success',
          text: t('library.modal.extractSuccess', { count: extracted.extractedFieldCount }),
        });
      } else {
        setExtractMessage({
          tone: 'neutral',
          text: t('library.modal.extractNone'),
        });
      }
    } catch {
      setExtractMessage({
        tone: 'error',
        text: t('library.modal.extractError'),
      });
    } finally {
      setIsExtracting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!language) {
      setLanguageError(true);
      return;
    }

    const resolvedCategory =
      categorySelect === CUSTOM_CATEGORY_SENTINEL
        ? customCategory.trim()
        : categorySelect.trim();

    const parsedPageCount = pageCount.trim() ? Math.max(0, Number.parseInt(pageCount, 10) || 0) : 0;
    const fallbackTitle = file ? stripPdfExtension(file.name) : book?.title ?? '';

    onSubmit({
      language,
      metadata: {
        title: title.trim() || fallbackTitle,
        pageCount: parsedPageCount,
        category: resolvedCategory || undefined,
        author: author.trim() || undefined,
        publisher: publisher.trim() || undefined,
        publishedDate: publishedDate.trim() || undefined,
        edition: edition.trim() || undefined,
        isbn: isbn.trim() || undefined,
        tags: tags.trim() || undefined,
        description: description.trim() || undefined,
      },
    });
  };

  const fileLabel = file?.name ?? book?.originalFileName ?? '';
  const fileSize = file?.size ?? book?.fileSizeBytes ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-metadata-modal-title"
    >
      <form
        onSubmit={handleFormSubmit}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div className="min-w-0">
            <h3
              id="book-metadata-modal-title"
              className="text-start text-lg font-semibold text-slate-100"
            >
              {mode === 'upload' ? t('library.modal.uploadTitle') : t('library.modal.editTitle')}
            </h3>
            {fileLabel && (
              <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-slate-400">
                <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                <span className="truncate">{fileLabel}</span>
                {fileSize > 0 && (
                  <span className="shrink-0 text-slate-500">({formatFileSize(fileSize)})</span>
                )}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label={t('library.cancel')}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Mandatory Language Selection */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-200">
                {t('library.modal.languageSection')}
              </span>
              <span className="rounded-full bg-indigo-950 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
                {t('library.modal.required')}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              {(['en', 'ar'] as const).map((code) => {
                const selected = language === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setLanguage(code);
                      setLanguageError(false);
                    }}
                    className={`rounded-xl border px-4 py-2.5 text-sm font-medium transition ${
                      selected
                        ? 'border-indigo-500 bg-indigo-600/20 text-indigo-200 ring-1 ring-indigo-500'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600 hover:bg-slate-800'
                    }`}
                  >
                    {code === 'en' ? t('library.langEn') : t('library.langAr')}
                  </button>
                );
              })}
            </div>

            {languageError && (
              <p className="mt-2 text-start text-xs text-rose-400">
                {t('library.modal.languageRequiredError')}
              </p>
            )}
          </div>

          {/* On-Demand Local Extraction Card */}
          <div className="rounded-xl border border-indigo-900/50 bg-indigo-950/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex-1 text-start text-xs leading-relaxed text-slate-300">
                {t('library.modal.extractHint')}
              </p>
              <button
                type="button"
                onClick={() => void handleExtractFromBook()}
                disabled={isExtracting || isSubmitting}
                className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-indigo-500/60 bg-indigo-600/20 px-3.5 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-600/35 disabled:opacity-50"
              >
                {isExtracting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{t('library.modal.extracting')}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>{t('library.modal.extractButton')}</span>
                  </>
                )}
              </button>
            </div>

            {extractMessage && (
              <p
                className={`mt-2.5 text-start text-xs ${
                  extractMessage.tone === 'success'
                    ? 'text-emerald-300'
                    : extractMessage.tone === 'error'
                      ? 'text-rose-300'
                      : 'text-amber-300'
                }`}
              >
                {extractMessage.text}
              </p>
            )}
          </div>

          {/* Optional Book Properties */}
          <div>
            <h4 className="mb-3 text-start text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t('library.modal.optionalSection')}
            </h4>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                  {t('library.modal.titleLabel')}
                </span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={500}
                  placeholder={t('library.modal.titlePlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                  {t('library.modal.categoryLabel')}
                </span>
                <select
                  value={categorySelect}
                  onChange={(e) => setCategorySelect(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{t('library.modal.categoryNone')}</option>
                  {BOOK_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t(`library.categories.${cat}`, { defaultValue: cat })}
                    </option>
                  ))}
                  <option value={CUSTOM_CATEGORY_SENTINEL}>
                    {t('library.modal.categoryCustomOption')}
                  </option>
                </select>
              </label>

              {categorySelect === CUSTOM_CATEGORY_SENTINEL ? (
                <label className="block">
                  <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                    {t('library.modal.categoryCustomOption')}
                  </span>
                  <input
                    type="text"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    maxLength={100}
                    placeholder={t('library.modal.categoryCustomPlaceholder')}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </label>
              ) : (
                <label className="block">
                  <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                    {t('library.modal.authorLabel')}
                  </span>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    maxLength={300}
                    placeholder={t('library.modal.authorPlaceholder')}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </label>
              )}

              {categorySelect === CUSTOM_CATEGORY_SENTINEL && (
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                    {t('library.modal.authorLabel')}
                  </span>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    maxLength={300}
                    placeholder={t('library.modal.authorPlaceholder')}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </label>
              )}

              <label className="block">
                <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                  {t('library.modal.publisherLabel')}
                </span>
                <input
                  type="text"
                  value={publisher}
                  onChange={(e) => setPublisher(e.target.value)}
                  maxLength={200}
                  placeholder={t('library.modal.publisherPlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                  {t('library.modal.publishedDateLabel')}
                </span>
                <input
                  type="text"
                  value={publishedDate}
                  onChange={(e) => setPublishedDate(e.target.value)}
                  maxLength={50}
                  placeholder={t('library.modal.publishedDatePlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                  {t('library.modal.editionLabel')}
                </span>
                <input
                  type="text"
                  value={edition}
                  onChange={(e) => setEdition(e.target.value)}
                  maxLength={100}
                  placeholder={t('library.modal.editionPlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                  {t('library.modal.isbnLabel')}
                </span>
                <input
                  type="text"
                  value={isbn}
                  onChange={(e) => setIsbn(e.target.value)}
                  maxLength={40}
                  placeholder={t('library.modal.isbnPlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                  {t('library.modal.pageCountLabel')}
                </span>
                <input
                  type="number"
                  min={0}
                  value={pageCount}
                  onChange={(e) => setPageCount(e.target.value)}
                  placeholder={t('library.modal.pageCountPlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                  {t('library.modal.tagsLabel')}
                </span>
                <input
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  maxLength={500}
                  placeholder={t('library.modal.tagsPlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="mb-1 block text-start text-xs font-medium text-slate-300">
                  {t('library.modal.descriptionLabel')}
                </span>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={2000}
                  placeholder={t('library.modal.descriptionPlaceholder')}
                  className="w-full resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </label>
            </div>
          </div>

          {submitError && (
            <div className="rounded-xl border border-rose-800 bg-rose-950/50 px-4 py-2.5 text-start text-xs text-rose-200">
              {submitError}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-800 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
          >
            {t('library.cancel')}
          </button>
          <button
            type="submit"
            disabled={isSubmitting || isExtracting}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {isSubmitting
                ? mode === 'upload'
                  ? t('library.uploading')
                  : t('library.modal.saving')
                : mode === 'upload'
                  ? t('library.modal.saveAndUpload')
                  : t('library.modal.saveChanges')}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
