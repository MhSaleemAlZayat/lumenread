import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Headphones, Languages } from 'lucide-react';
import { applyDocumentDirection, type UiLanguage } from './i18n';
import { LibraryView } from './features/library/LibraryView';
import { PdfReader } from './features/reader/PdfReader';
import { getUserPreferences, saveUserPreferences } from './services/progressApi';
import type { BookDto } from './types/library';
import type { ThemeMode, UserPreferenceDto } from './types/progress';

export function App() {
  const { t, i18n } = useTranslation();
  const [activeBook, setActiveBook] = useState<BookDto | null>(null);
  const [themeMode, setThemeMode] = useState<ThemeMode>(0);
  const prefsRef = useRef<UserPreferenceDto | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void getUserPreferences(controller.signal)
      .then((prefs) => {
        prefsRef.current = prefs;
        setThemeMode(prefs.themeMode);
        const serverLang: UiLanguage = prefs.uiLanguage === 1 ? 'ar' : 'en';
        if (i18n.language !== serverLang) {
          applyDocumentDirection(serverLang);
          void i18n.changeLanguage(serverLang);
        }
      })
      .catch(() => {
        // Keep local defaults when backend is offline
      });
    return () => controller.abort();
  }, [i18n]);

  const persistPreferences = (nextLang: UiLanguage, nextTheme: ThemeMode) => {
    const current = prefsRef.current;
    const payload = {
      uiLanguage: (nextLang === 'ar' ? 1 : 0) as 0 | 1,
      defaultEnglishVoiceId: current?.defaultEnglishVoiceId ?? null,
      defaultArabicVoiceId: current?.defaultArabicVoiceId ?? null,
      defaultSpeed: current?.defaultSpeed ?? 1.0,
      themeMode: nextTheme,
    };
    prefsRef.current = {
      ...payload,
      updatedAtUtc: new Date().toISOString(),
    };
    void saveUserPreferences(payload);
  };

  const toggleLanguage = () => {
    const next: UiLanguage = i18n.language === 'ar' ? 'en' : 'ar';
    applyDocumentDirection(next);
    void i18n.changeLanguage(next);
    persistPreferences(next, themeMode);
  };

  const handleThemeModeChange = (nextTheme: ThemeMode) => {
    setThemeMode(nextTheme);
    const currentLang: UiLanguage = i18n.language === 'ar' ? 'ar' : 'en';
    persistPreferences(currentLang, nextTheme);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/20 text-indigo-400">
              <Headphones className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight text-slate-100">
                {t('app.title')}
              </h1>
              <p className="text-xs text-slate-400">{t('app.subtitle')}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleLanguage}
            className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-200 transition hover:border-indigo-500"
          >
            <Languages className="h-4 w-4 text-indigo-400" />
            <span>{t('app.switchLanguage')}</span>
          </button>
        </div>
      </header>

      <main>
        {activeBook ? (
          <PdfReader
            book={activeBook}
            themeMode={themeMode}
            onThemeModeChange={handleThemeModeChange}
            onBack={() => setActiveBook(null)}
          />
        ) : (
          <LibraryView onOpenBook={setActiveBook} />
        )}
      </main>
    </div>
  );
}
