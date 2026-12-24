import { type FormEvent, useState } from 'react';
import type { ListingDetail } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { postDays } from '../listings.ts';
import { Field, Problem } from './Field.tsx';
import { Section } from './Section.tsx';

interface ListingPostsProps {
  listing: ListingDetail;
  canWrite: boolean;
  today: string;
}

export function ListingPosts({ listing, canWrite, today }: ListingPostsProps) {
  const [isAdding, setAdding] = useState(false);
  const takeDown = useAction((postId: string) => op('update_listing_post', { postId, takenDownOn: today }));
  const { posts } = listing;
  return (
    <Section
      id="listing-posts"
      title={t`Where it’s up`}
      action={
        canWrite &&
        !isAdding && (
          <button
            type="button"
            className="text-button"
            onClick={() => setAdding(true)}
          >{t`Add a post`}</button>
        )
      }
    >
      {isAdding && <PostForm listingId={listing.id} today={today} onClose={() => setAdding(false)} />}
      {posts.length === 0 && !isAdding && (
        <p className="nothing">{t`Nowhere yet. Once it’s up on a site, note it here so you remember to take it down.`}</p>
      )}
      <ul className="rows">
        {posts.map((post) => (
          <li key={post.id} className="row">
            <span className="grow">
              {post.url ? (
                <a className="name" href={post.url} target="_blank" rel="noreferrer">
                  {post.site}
                </a>
              ) : (
                <span className="name">{post.site}</span>
              )}
              <span className="soft">{postDays(post, today)}</span>
            </span>
            {canWrite && post.takenDownOn === null && (
              <button
                type="button"
                className="text-button"
                disabled={takeDown.isBusy}
                aria-label={t`It’s down from ${post.site}`}
                onClick={() => takeDown.run(post.id)}
              >{t`It’s down`}</button>
            )}
          </li>
        ))}
      </ul>
      <Problem error={takeDown.error} />
    </Section>
  );
}

function PostForm({ listingId, today, onClose }: { listingId: string; today: string; onClose: () => void }) {
  const [site, setSite] = useState('');
  const [url, setUrl] = useState('');
  const [postedOn, setPostedOn] = useState(today);
  const save = useAction(async () => {
    await op('record_listing_post', { listingId, site, url: url.trim() || null, postedOn });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label={t`Site`}>
        {(ids) => (
          <input
            {...ids}
            required
            maxLength={60}
            placeholder="Zillow"
            value={site}
            // biome-ignore lint/a11y/noAutofocus: the person just opened this form
            autoFocus
            onChange={(event) => setSite(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Address of the post`}>
        {(ids) => (
          <input
            {...ids}
            type="url"
            maxLength={2000}
            placeholder="https://"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Up since`}>
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            value={postedOn}
            onChange={(event) => setPostedOn(event.target.value)}
          />
        )}
      </Field>
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : t`Save`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}
