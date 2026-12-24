import { useState } from 'react';
import { dayName, localDate } from '../../shared/format.ts';
import { listingText, postingPrompt } from '../../shared/listings.ts';
import type { ListingDetail, PostingPackage } from '../../shared/records.ts';
import { say, t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { CopyText } from './CopyText.tsx';
import { Field, Problem } from './Field.tsx';
import { Section } from './Section.tsx';

const USUAL_SITE = 'zillow';

export function PostIt({ listing, isSaved }: { listing: ListingDetail; isSaved: boolean }) {
  const [playbook, setPlaybook] = useState(USUAL_SITE);
  const { data: playbooks } = useRead('list_playbooks');
  const { data: posting, error } = useRead('get_posting_package', { listingId: listing.id, playbook });
  const inOrder = playbooks?.toSorted((a, b) => Number(b.id === USUAL_SITE) - Number(a.id === USUAL_SITE));
  return (
    <Section id="post-it" title={t`Post it`}>
      <p>{t`ypuf doesn’t post anything itself. You sign in to the site, and nothing goes up until you say so.`}</p>
      <div className="one-line after">
        <Field label={t`Where?`} hint={say(posting?.playbook.summary ?? '')}>
          {(ids) => (
            <select {...ids} value={playbook} onChange={(event) => setPlaybook(event.target.value)}>
              {inOrder?.map(({ id, title }) => (
                <option key={id} value={id}>
                  {say(title)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Problem error={error} />
      {isSaved ? (
        posting && <Ways posting={posting} />
      ) : (
        <p className="after">{t`Save your changes first.`}</p>
      )}
    </Section>
  );
}

function Ways({ posting }: { posting: PostingPackage }) {
  const { playbook, photos, allPhotosUrl } = posting;
  const prompt = postingPrompt(posting);
  return (
    <div className="ways">
      <div>
        <h3>{t`With your AI`}</h3>
        <p>{t`Paste this into Claude, ChatGPT, Muse, or any other AI. If it’s connected to ypuf, it gets the photos by itself. If it isn’t, give it the photos too.`}</p>
        <p className="after">
          <CopyText text={prompt} label={t`Copy for your AI`} className="button" />
        </p>
        <details className="more">
          <summary>{t`See what it says`}</summary>
          <pre className="prompt">{prompt}</pre>
        </details>
      </div>
      <div>
        <h3>{t`By yourself`}</h3>
        <p>{t`Copy the words, save the photos, and fill in the form on the site.`}</p>
        <p className="row-actions after">
          <CopyText text={listingText(posting)} label={t`Copy the words`} />
          {photos.length > 0 && (
            <a className="text-button" href={allPhotosUrl} download>{t`Save the photos`}</a>
          )}
          {playbook.start && (
            <a
              className="text-button"
              href={playbook.start}
              target="_blank"
              rel="noreferrer"
            >{t`Open the site`}</a>
          )}
        </p>
        <details className="more">
          <summary>{t`Rules of the site`}</summary>
          <ul className="steps bulleted">
            {[...playbook.needs, ...playbook.rules].map((rule) => (
              <li key={rule}>{say(rule)}</li>
            ))}
          </ul>
          <p className="hint">{tx`Last checked ${dayName(playbook.checked, localDate(new Date()))}.`}</p>
        </details>
      </div>
    </div>
  );
}
