import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bookmark, Check, Highlighter, Pencil, Trash2, X } from 'lucide-react';
import type { BookmarkDto } from '../../types/bookmark';

interface BookmarksSidebarProps {
  bookmarks: BookmarkDto[];
  onJumpTo: (bookmark: BookmarkDto) => void;
  onUpdateNote: (bookmarkId: string, note: string) => Promise<void>;
  onDelete: (bookmarkId: string) => Promise<void>;
  onClose: () => void;
}

export function BookmarksSidebar({
  bookmarks,
  onJumpTo,
  onUpdateNote,
  onDelete,
  onClose,
}: BookmarksSidebarProps) {
  const { t } = useTranslation();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');
  const [saving, setSaving] = useState(false);

  const startEdit = (item: BookmarkDto) => {
    setEditingId(item.id);
    setDraftNote(item.note ?? '');
  };

  const commitEdit = async (bookmarkId: string) => {
    setSaving(true);
    try {
      await onUpdateNote(bookmarkId, draftNote);
      setEditingId(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside className="flex w-80 shrink-0 flex-col border-s border-slate-800 bg-slate-900/95">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-100">
          {t('bookmarks.title')} ({bookmarks.length})
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('bookmarks.close')}
          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="border-b border-slate-800/80 bg-slate-950/50 px-4 py-2 text-xs text-slate-400">
        {t('bookmarks.shortcutHint')}
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {bookmarks.length === 0 ? (
          <p className="mt-8 text-center text-xs text-slate-500">{t('bookmarks.empty')}</p>
        ) : (
          <ul className="space-y-2.5">
            {bookmarks.map((item) => {
              const isHighlight = item.kind === 1;
              const isEditing = editingId === item.id;

              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 transition hover:border-slate-700"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onJumpTo(item)}
                      className="flex items-center gap-1.5 text-xs font-medium text-indigo-300 hover:underline"
                    >
                      {isHighlight ? (
                        <Highlighter className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      <span>{t('bookmarks.pageLabel', { page: item.pageNumber })}</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        aria-label={t('bookmarks.editNote')}
                        className="rounded p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDelete(item.id)}
                        aria-label={t('bookmarks.delete')}
                        className="rounded p-1 text-slate-400 transition hover:bg-slate-800 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onJumpTo(item)}
                    className="mt-1.5 block w-full text-start text-xs leading-relaxed text-slate-200 line-clamp-3"
                  >
                    {item.textSnippet}
                  </button>

                  {isEditing ? (
                    <div className="mt-2 space-y-1.5">
                      <textarea
                        rows={2}
                        value={draftNote}
                        onChange={(e) => setDraftNote(e.target.value)}
                        placeholder={t('bookmarks.notePlaceholder')}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 p-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          disabled={saving}
                          className="rounded px-2 py-1 text-xs text-slate-400 hover:bg-slate-800"
                        >
                          {t('library.cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void commitEdit(item.id)}
                          disabled={saving}
                          className="flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" />
                          <span>{t('bookmarks.saveNote')}</span>
                        </button>
                      </div>
                    </div>
                  ) : item.note ? (
                    <p className="mt-2 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-300">
                      {item.note}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
