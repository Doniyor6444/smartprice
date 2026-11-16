import { createContext, useContext, type ReactNode } from 'react';
import { uz, type Dictionary } from '@/i18n';

/** Interfeys faqat o'zbekcha. Backendga ham `Accept-Language: uz` yuboriladi (api/locale.ts). */
const LanguageContext = createContext<{ t: Dictionary; language: 'uz' }>({ t: uz, language: 'uz' });

export function LanguageProvider({ children }: { children: ReactNode }) {
  return <LanguageContext.Provider value={{ t: uz, language: 'uz' }}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);
