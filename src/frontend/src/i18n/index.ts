import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import ar from './ar.json';

const STORAGE_KEY = 'pdftts.uiLanguage';

export type UiLanguage = 'en' | 'ar';

export function getInitialLanguage(): UiLanguage {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved === 'ar' ? 'ar' : 'en';
}

export function applyDocumentDirection(lang: UiLanguage): void {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  localStorage.setItem(STORAGE_KEY, lang);
}

const initialLang = getInitialLanguage();
applyDocumentDirection(initialLang);

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ar: { translation: ar },
  },
  lng: initialLang,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
