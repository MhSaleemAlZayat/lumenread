import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  Calendar,
  FileUp,
  Globe,
  Layers,
  Library,
  Pencil,
  Search,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { deleteBook, listBooks, updateBookMetadata, uploadBook } from '../../services/libraryApi';
import type { BookDto } from '../../types/library';
import { BookMetadataModal, type BookMetadataSubmitData } from './BookMetadataModal';
import { DeleteConfirmModal } from './DeleteConfirmModal';

const UNCATEGORIZED_FILTER = '__uncategorized__';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function splitTags(tags?: string | null): string[] {
  if (!tags) return [];
  return tags
    .split(/[,،;]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 3);
}

interface LibraryViewProps {
  onOpenBook: (book: BookDto) => void;
}

export function LibraryView({ onOpenBook }: LibraryViewProps) {
  const { t } = useTranslation();
  const [books, setBooks] = useState<BookDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadErrorKey, setLoadErrorKey] = useState<string | null>(null);

  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [editingBook, setEditingBook] = useState<BookDto | null>(null);
  const [isSavingModal, setIsSavingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [bookToDelete, setBookToDelete] = useState<BookDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadBooks = useCallback(async (signal?: AbortSignal) => {
    try {
      setError(null);
      setLoadErrorKey(null);
      const data = await listBooks(signal);
      setBooks(data);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setLoadErrorKey('library.errorLoad');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadBooks(controller.signal);
    return () => controller.abort();
  }, [loadBooks]);

  const formatCategoryLabel = useCallback(
    (category: string): string => t(`library.categories.${category}`, { defaultValue: category }),
    [t],
  );

  const kpis = useMemo(() => {
    let totalPages = 0;
    let enCount = 0;
    let arCount = 0;
    const categoryCounts = new Map<string, number>();
    let uncategorizedCount = 0;

    for (const book of books) {
      totalPages += Math.max(0, book.pageCount);
      if (book.detectedLanguage === 1) {
        arCount += 1;
      } else {
        enCount += 1;
      }

      const cat = book.category?.trim();
      if (cat) {
        categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
      } else {
        uncategorizedCount += 1;
      }
    }

    const sortedCategories = Array.from(categoryCounts.entries()).sort((a, b) => b[1] - a[1]);
    return {
      totalBooks: books.length,
      totalPages,
      enCount,
      arCount,
      categoryCount: categoryCounts.size,
      topCategory: sortedCategories[0]?.[0] ?? null,
      sortedCategories,
      uncategorizedCount,
    };
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((book) => {
      if (selectedCategory === UNCATEGORIZED_FILTER) {
        if (book.category?.trim()) return false;
      } else if (selectedCategory !== 'ALL') {
        if ((book.category?.trim() ?? '') !== selectedCategory) return false;
      }

      if (!q) return true;
      const haystack = [
        book.title,
        book.author,
        book.category,
        book.category ? formatCategoryLabel(book.category) : '',
        book.publisher,
        book.publishedDate,
        book.edition,
        book.isbn,
        book.tags,
        book.description,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [books, searchQuery, selectedCategory, formatCategoryLabel]);

  const handleFileSelected = (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError(t('library.errorOnlyPdf'));
      return;
    }

    setError(null);
    setModalError(null);
    setStagedFile(file);
  };

  const handleUploadSubmit = async (data: BookMetadataSubmitData) => {
    if (!stagedFile) return;
    setIsSavingModal(true);
    setModalError(null);
    try {
      const created = await uploadBook(stagedFile, data.language, data.metadata);
      setBooks((prev) => [created, ...prev]);
      setStagedFile(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : t('library.errorUpload'));
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleEditSubmit = async (data: BookMetadataSubmitData) => {
    if (!editingBook) return;
    setIsSavingModal(true);
    setModalError(null);
    try {
      const updated = await updateBookMetadata(editingBook.id, {
        title: data.metadata.title ?? editingBook.title,
        language: data.language,
        pageCount: data.metadata.pageCount ?? editingBook.pageCount,
        category: data.metadata.category ?? null,
        author: data.metadata.author ?? null,
        publisher: data.metadata.publisher ?? null,
        publishedDate: data.metadata.publishedDate ?? null,
        edition: data.metadata.edition ?? null,
        isbn: data.metadata.isbn ?? null,
        description: data.metadata.description ?? null,
        tags: data.metadata.tags ?? null,
      });
      setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      setEditingBook(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : t('library.errorUpdate'));
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!bookToDelete) return;
    setIsDeleting(true);
    setError(null);
    try {
      await deleteBook(bookToDelete.id);
      setBooks((prev) => prev.filter((b) => b.id !== bookToDelete.id));
      setBookToDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('library.errorLoad'));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <section className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight text-slate-100">
          {t('library.heading')}
        </h2>
      </div>

      {/* Upload Dropzone (staging file opens Book Details modal) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const file = e.dataTransfer.files[0];
          if (file) handleFileSelected(file);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
          isDragging
            ? 'border-indigo-400 bg-indigo-950/30'
            : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFileSelected(file);
            e.target.value = '';
          }}
        />
        <FileUp className="mx-auto h-10 w-10 text-indigo-400" />
        <p className="mt-3 text-base font-medium text-slate-200">{t('library.uploadCta')}</p>
        <p className="mt-1 text-xs text-slate-400">{t('library.uploadHint')}</p>
      </div>

      {(error || loadErrorKey) && (
        <div className="mt-4 rounded-xl border border-rose-800 bg-rose-950/50 px-4 py-3 text-sm text-rose-200">
          {error ?? (loadErrorKey ? t(loadErrorKey) : '')}
        </div>
      )}

      {/* Library KPI Summary Bar */}
      {!loading && books.length > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Library className="h-4 w-4 text-indigo-400" />
              <span>{t('library.kpi.totalBooks')}</span>
            </div>
            <p className="mt-2 text-start text-2xl font-bold text-slate-100">
              {kpis.totalBooks.toLocaleString()}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Layers className="h-4 w-4 text-emerald-400" />
              <span>{t('library.kpi.totalPages')}</span>
            </div>
            <p className="mt-2 text-start text-2xl font-bold text-slate-100">
              {kpis.totalPages.toLocaleString()}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Tag className="h-4 w-4 text-amber-400" />
              <span>{t('library.kpi.categories')}</span>
            </div>
            <p className="mt-2 text-start text-2xl font-bold text-slate-100">
              {kpis.categoryCount}
            </p>
            <p className="mt-0.5 truncate text-start text-xs text-slate-400">
              {kpis.topCategory
                ? t('library.kpi.topCategory', { name: formatCategoryLabel(kpis.topCategory) })
                : t('library.kpi.noCategoriesYet')}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Globe className="h-4 w-4 text-sky-400" />
              <span>{t('library.kpi.languages')}</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200">
                EN: {kpis.enCount}
              </span>
              <span className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200">
                AR: {kpis.arCount}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Search & Category Filters */}
      {!loading && books.length > 0 && (
        <div className="mt-6 space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('library.filters.searchPlaceholder')}
              className="w-full rounded-xl border border-slate-800 bg-slate-900/80 py-2.5 pe-10 ps-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('library.filters.resetFilters')}
                className="absolute end-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {kpis.sortedCategories.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  selectedCategory === 'ALL'
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                }`}
              >
                {t('library.filters.allCategories')} ({books.length})
              </button>

              {kpis.sortedCategories.map(([cat, count]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    selectedCategory === cat
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {formatCategoryLabel(cat)} ({count})
                </button>
              ))}

              {kpis.uncategorizedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory(UNCATEGORIZED_FILTER)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    selectedCategory === UNCATEGORIZED_FILTER
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  {t('library.filters.uncategorized')} ({kpis.uncategorizedCount})
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Book Grid */}
      {loading ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 animate-pulse rounded-2xl bg-slate-900" />
          ))}
        </div>
      ) : books.length === 0 ? (
        <p className="mt-10 text-center text-sm text-slate-400">{t('library.empty')}</p>
      ) : filteredBooks.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center">
          <p className="text-sm text-slate-400">{t('library.filters.noMatches')}</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('ALL');
            }}
            className="mt-3 rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
          >
            {t('library.filters.resetFilters')}
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBooks.map((book) => {
            const tagChips = splitTags(book.tags);
            return (
              <article
                key={book.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-sm transition hover:border-slate-700"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="line-clamp-2 text-start text-base font-semibold text-slate-100">
                      {book.title}
                    </h3>
                    <span className="shrink-0 rounded-md bg-indigo-950 px-2 py-0.5 text-xs font-semibold text-indigo-300">
                      {book.detectedLanguage === 1 ? 'AR' : 'EN'}
                    </span>
                  </div>

                  {book.category && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-950/60 px-2.5 py-0.5 text-xs font-medium text-amber-300 ring-1 ring-amber-800/60">
                        <Tag className="h-3 w-3" />
                        <span>{formatCategoryLabel(book.category)}</span>
                      </span>
                    </div>
                  )}

                  {book.author && (
                    <p className="mt-2 flex items-center gap-1.5 truncate text-start text-xs text-slate-300">
                      <User className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      <span className="truncate">{book.author}</span>
                    </p>
                  )}

                  {(book.publishedDate || book.edition || book.publisher) && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-start text-xs text-slate-400">
                      {book.publishedDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3 text-slate-500" />
                          <span>{book.publishedDate}</span>
                        </span>
                      )}
                      {book.edition && <span>• {book.edition}</span>}
                      {book.publisher && <span className="truncate">• {book.publisher}</span>}
                    </p>
                  )}

                  {book.description && (
                    <p className="mt-2 line-clamp-2 text-start text-xs text-slate-400">
                      {book.description}
                    </p>
                  )}

                  {tagChips.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {tagChips.map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-slate-800/90 px-2 py-0.5 text-[11px] text-slate-300"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="mt-3 text-start text-xs text-slate-500">
                    {formatBytes(book.fileSizeBytes)}
                    {book.pageCount > 0 ? ` • ${t('library.pages', { count: book.pageCount })}` : ''}
                    {book.isbn ? ` • ISBN ${book.isbn}` : ''}
                  </p>
                </div>

                <div className="mt-5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenBook(book)}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>{t('library.open')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setEditingBook(book);
                    }}
                    aria-label={t('library.editDetails')}
                    title={t('library.editDetails')}
                    className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-indigo-500 hover:text-indigo-300"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookToDelete(book)}
                    aria-label={t('library.delete')}
                    title={t('library.delete')}
                    className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-rose-700 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {stagedFile && (
        <BookMetadataModal
          mode="upload"
          file={stagedFile}
          isSubmitting={isSavingModal}
          submitError={modalError}
          onSubmit={(data) => void handleUploadSubmit(data)}
          onCancel={() => {
            if (!isSavingModal) {
              setStagedFile(null);
              setModalError(null);
            }
          }}
        />
      )}

      {editingBook && (
        <BookMetadataModal
          mode="edit"
          book={editingBook}
          isSubmitting={isSavingModal}
          submitError={modalError}
          onSubmit={(data) => void handleEditSubmit(data)}
          onCancel={() => {
            if (!isSavingModal) {
              setEditingBook(null);
              setModalError(null);
            }
          }}
        />
      )}

      {bookToDelete && (
        <DeleteConfirmModal
          book={bookToDelete}
          isDeleting={isDeleting}
          onConfirm={() => void handleDeleteConfirm()}
          onCancel={() => setBookToDelete(null)}
        />
      )}
    </section>
  );
}
