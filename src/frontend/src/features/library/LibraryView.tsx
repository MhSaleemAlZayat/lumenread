import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, FileUp, Trash2 } from 'lucide-react';
import { deleteBook, listBooks, uploadBook } from '../../services/libraryApi';
import type { BookDto } from '../../types/library';
import { DeleteConfirmModal } from './DeleteConfirmModal';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function LibraryView() {
  const { t, i18n } = useTranslation();
  const [books, setBooks] = useState<BookDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadLanguage, setUploadLanguage] = useState<'en' | 'ar'>(
    i18n.language === 'ar' ? 'ar' : 'en',
  );
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [bookToDelete, setBookToDelete] = useState<BookDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadBooks = useCallback(async (signal?: AbortSignal) => {
    try {
      setError(null);
      const data = await listBooks(signal);
      setBooks(data);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(t('library.errorLoad'));
      }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const controller = new AbortController();
    void loadBooks(controller.signal);
    return () => controller.abort();
  }, [loadBooks]);

  const handleFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError(t('library.errorOnlyPdf'));
      return;
    }

    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const created = await uploadBook(file, uploadLanguage);
      setBooks((prev) => [created, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('library.errorUpload'));
    } finally {
      setUploading(false);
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
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <span>{t('library.bookLanguage')}:</span>
          <select
            value={uploadLanguage}
            onChange={(e) => setUploadLanguage(e.target.value === 'ar' ? 'ar' : 'en')}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
          >
            <option value="en">{t('library.langEn')}</option>
            <option value="ar">{t('library.langAr')}</option>
          </select>
        </label>
      </div>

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
          if (file) void handleFile(file);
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
            if (file) void handleFile(file);
            e.target.value = '';
          }}
        />
        <FileUp className="mx-auto h-10 w-10 text-indigo-400" />
        <p className="mt-3 text-base font-medium text-slate-200">
          {uploading ? t('library.uploading') : t('library.uploadCta')}
        </p>
        <p className="mt-1 text-xs text-slate-400">{t('library.uploadHint')}</p>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-800 bg-rose-950/50 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {notice && (
        <div className="mt-4 rounded-xl border border-indigo-800 bg-indigo-950/50 px-4 py-3 text-sm text-indigo-200">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-36 animate-pulse rounded-2xl bg-slate-900" />
          ))}
        </div>
      ) : books.length === 0 ? (
        <p className="mt-10 text-center text-sm text-slate-400">{t('library.empty')}</p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((book) => (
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
                <p className="mt-2 text-xs text-slate-400">
                  {formatBytes(book.fileSizeBytes)}
                  {book.pageCount > 0 ? ` • ${t('library.pages', { count: book.pageCount })}` : ''}
                </p>
              </div>

              <div className="mt-5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNotice(t('library.readerComingSoon', { title: book.title }))}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>{t('library.open')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBookToDelete(book)}
                  aria-label={t('library.delete')}
                  className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-rose-700 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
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
