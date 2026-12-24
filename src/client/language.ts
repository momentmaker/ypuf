import { chooseLanguage, type Language, speak } from '../shared/translate.ts';

const LANGUAGE_KEY = 'ypuf.language';
/** Set when someone picks a language before they sign in. Their account hears about it then. */
const IS_NEW_KEY = 'ypuf.language.new';

export const languageNow = (): Language =>
  chooseLanguage(localStorage.getItem(LANGUAGE_KEY), navigator.languages);

/** Call this before anything else loads, because many words are looked up only once. */
export async function learnWords(): Promise<void> {
  if (languageNow() !== 'zh') return;
  try {
    const { zh } = await import('../shared/zh.ts');
    speak(zh);
    document.documentElement.lang = 'zh-Hans';
  } catch (error) {
    // English beats an empty page for someone who is looking for the water shutoff.
    console.error(error);
  }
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

const isNewlyPicked = (): boolean => localStorage.getItem(IS_NEW_KEY) !== null;

/** What an account says goes on every device, unless this one was just told otherwise. */
export function followAccount(theirs: Language | null, save: (language: Language) => void): void {
  const here = languageNow();
  if (theirs === null || isNewlyPicked()) {
    localStorage.removeItem(IS_NEW_KEY);
    if (theirs !== here) save(here);
  } else if (theirs !== here) {
    switchLanguage(theirs);
  }
}
