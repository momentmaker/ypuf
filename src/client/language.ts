import { chooseLanguage, type Language, speak } from '../shared/translate.ts';

const LANGUAGE_KEY = 'ypuf.language';
/** Set when someone picks a language before they sign in. Their account hears about it then. */
const IS_NEW_KEY = 'ypuf.language.new';

export const languageNow = (): Language =>
  chooseLanguage(localStorage.getItem(LANGUAGE_KEY), navigator.languages);

/** Call this before anything else loads, because many words are looked up only once. */
export async function learnWords(): Promise<void> {
  if (languageNow() !== 'zh') return;
  const { zh } = await import('../shared/zh.ts');
  speak(zh);
  document.documentElement.lang = 'zh-Hans';
}

/** The page loads again, so that every word on it changes. */
export function switchLanguage(to: Language): void {
  localStorage.setItem(LANGUAGE_KEY, to);
  window.location.reload();
}

export function pickBeforeSigningIn(to: Language): void {
  localStorage.setItem(IS_NEW_KEY, 'yes');
  switchLanguage(to);
}

export const isNewlyPicked = (): boolean => localStorage.getItem(IS_NEW_KEY) !== null;

export const forgetNewlyPicked = (): void => localStorage.removeItem(IS_NEW_KEY);
