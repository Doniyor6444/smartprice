import type { ApiLocale } from './types';

/**
 * The API layer reads the current locale from here, so it does not depend on React.
 * LanguageContext keeps it in sync with the UI language.
 */
let current: ApiLocale = 'uz';

export const getApiLocale = (): ApiLocale => current;
export const setApiLocale = (locale: ApiLocale) => {
  current = locale;
};
