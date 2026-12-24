import { LANGUAGES } from '../../shared/translate.ts';
import { languageNow, pickBeforeSigningIn } from '../language.ts';

/** For pages that need no account. Written in the other language, for whoever can't read this one. */
export function LanguageSwitch() {
  const other = languageNow() === 'zh' ? 'en' : 'zh';
  return (
    <button
      type="button"
      className="language-switch on-sky"
      lang={other}
      onClick={() => pickBeforeSigningIn(other)}
    >
      {LANGUAGES[other]}
    </button>
  );
}
