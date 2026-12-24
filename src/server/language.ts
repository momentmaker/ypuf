import { chooseLanguage, type Dictionary, type Language, speak } from '../shared/translate.ts';
import { zh } from '../shared/zh.ts';

const DICTIONARIES: Record<Language, Dictionary | null> = { en: null, zh };

/**
 * Writes something in somebody's language, such as an email. `write` can't wait for anything, because the server
 * writes for many people at once and they all share the dictionary.
 */
export function inLanguage<Words>(
  language: Language,
  write: () => Words extends Promise<unknown> ? never : Words,
): Words {
  speak(DICTIONARIES[language]);
  try {
    return write();
  } finally {
    speak(null);
  }
}

/** Our own pages say which language they are in. Anything else says what its browser is set to. */
export function languageOf(headers: Headers): Language {
  const wanted = (headers.get('accept-language') ?? '').split(',').map((one) => one.split(';')[0]?.trim());
  return chooseLanguage(
    null,
    wanted.filter((tag) => tag !== undefined),
  );
}

/** English for whoever hasn't said. */
export async function languageOfAccount(db: D1Database, userId: string): Promise<Language> {
  const language = await db
    .prepare('SELECT language FROM account_languages WHERE user_id = ?')
    .bind(userId)
    .first<Language>('language');
  return language ?? 'en';
}
