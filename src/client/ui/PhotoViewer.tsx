import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { dayName, dayOf, localDate } from '../../shared/format.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { splitName } from '../file-names.ts';
import { Confirm } from './Confirm.tsx';
import { FileThumb, fileUrl, smallUrl } from './FileThumb.tsx';
import { Icon } from './Icon.tsx';
import { RenameFile } from './RenameFile.tsx';
import './photo-viewer.css';

export interface Photo {
  id: string;
  name: string;
  contentType: string;
  createdAt: string;
}

interface PhotoViewerProps {
  photos: readonly Photo[];
  startAt: string;
  canWrite: boolean;
  /** What a photo is called instead of its name, such as "Kitchen at move-in". Then there is no name to change. */
  titleOf?: (photo: Photo) => string;
  onClose: () => void;
}

/** One photo as large as the screen, and the others beside it: swipe, use the arrows, or tap one in the strip. */
export function PhotoViewer({ photos, startAt, canWrite, titleOf, onClose }: PhotoViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLUListElement>(null);
  const strip = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      photos.findIndex(({ id }) => id === startAt),
    ),
  );
  const [isRenaming, setRenaming] = useState(false);
  const at = Math.min(index, photos.length - 1);
  const photo = photos[at];

  const show = (next: number, behavior: ScrollBehavior = 'smooth') => {
    const slide = stage.current?.children[next];
    if (!(slide instanceof HTMLElement) || !stage.current) return;
    const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    stage.current.scrollTo({ left: slide.offsetLeft, behavior: isCalm ? 'instant' : behavior });
  };
  const opened = useRef(() => show(at, 'instant'));
  useEffect(() => {
    dialog.current?.showModal();
    opened.current();
  }, []);
  useEffect(() => {
    strip.current?.children[at]?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [at]);
  // An arrow at the end, or a finished rename, takes the focus with it, and then no key would get here.
  useEffect(() => {
    if (document.activeElement === document.body) stage.current?.focus({ preventScroll: true });
  });
  const count = photos.length;
  useEffect(() => {
    if (count === 0) dialog.current?.close();
  }, [count]);

  const notice = () => {
    const { current } = stage;
    if (!current || current.clientWidth === 0) return;
    const next = Math.round(current.scrollLeft / current.clientWidth);
    if (next === index) return;
    setIndex(next);
    setRenaming(false);
  };
  const press = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    show(at + step);
  };
  return createPortal(
    <dialog
      ref={dialog}
      className="viewer"
      data-theme="night"
      aria-label={t`Photos`}
      onClose={onClose}
      onKeyDown={press}
    >
      <div className="viewer-top">
        <span className="viewer-count">{count > 1 && t`Photo ${at + 1} of ${count}`}</span>
        <button type="button" className="viewer-button" onClick={() => dialog.current?.close()}>
          <Icon name="close" />
          <span className="unseen">{t`Close`}</span>
        </button>
      </div>
      <div className="viewer-middle">
        <ul className="viewer-stage" ref={stage} tabIndex={-1} onScroll={notice}>
          {photos.map((one, i) => (
            <Slide
              key={one.id}
              photo={one}
              title={titleOf?.(one) ?? one.name}
              isNear={Math.abs(i - at) <= 1}
            />
          ))}
        </ul>
        {at > 0 && (
          <button type="button" className="viewer-button before" onClick={() => show(at - 1)}>
            <Icon name="back" size={26} />
            <span className="unseen">{t`The photo before`}</span>
          </button>
        )}
        {at < count - 1 && (
          <button type="button" className="viewer-button after" onClick={() => show(at + 1)}>
            <Icon name="forward" size={26} />
            <span className="unseen">{t`The next photo`}</span>
          </button>
        )}
      </div>
      {photo && (
        <div className="viewer-below">
          {isRenaming ? (
            <RenameFile key={photo.id} file={photo} onDone={() => setRenaming(false)} />
          ) : (
            <About
              photo={photo}
              title={titleOf?.(photo) ?? splitName(photo.name).words}
              canWrite={canWrite}
              {...(titleOf ? {} : { onRename: () => setRenaming(true) })}
            />
          )}
        </div>
      )}
      {count > 1 && (
        <ul className="viewer-strip" ref={strip}>
          {photos.map((one, i) => (
            <li key={one.id}>
              <button
                type="button"
                aria-label={t`Show photo ${i + 1}`}
                aria-current={i === at || undefined}
                onClick={() => show(i)}
              >
                <FileThumb file={one} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </dialog>,
    document.body,
  );
}

/** Only the photo on the screen and the ones beside it load, because each is as large as the camera made it. */
function Slide({ photo: { id }, title, isNear }: { photo: Photo; title: string; isNear: boolean }) {
  // An iPhone's HEIC photo only shows in Safari as it is. The small one is a kind that every browser knows.
  const sources = [fileUrl(id), smallUrl(id)];
  const [failed, setFailed] = useState(0);
  const source = sources[failed];
  return (
    <li>
      {source === undefined ? (
        <p>{t`This browser can’t show this photo. Open the original to see it.`}</p>
      ) : (
        isNear && (
          <img
            src={source}
            alt={title}
            decoding="async"
            draggable={false}
            onError={() => setFailed(failed + 1)}
          />
        )
      )}
    </li>
  );
}

interface AboutProps {
  photo: Photo;
  title: string;
  canWrite: boolean;
  onRename?: () => void;
}

function About({ photo: { id, createdAt }, title, canWrite, onRename }: AboutProps) {
  return (
    <>
      <p className="viewer-title">
        <strong>{title}</strong>
        <span>{t`Added ${dayName(dayOf(createdAt), localDate(new Date()))}`}</span>
      </p>
      <div className="viewer-actions">
        <a href={fileUrl(id)} target="_blank" rel="noreferrer">{t`Open the original`}</a>
        {canWrite && onRename && (
          <button type="button" className="text-button" onClick={onRename}>{t`Rename`}</button>
        )}
        {canWrite && (
          <Confirm
            label={t`Delete`}
            isQuiet
            question={t`Delete this photo?`}
            yes={t`Delete it`}
            onYes={() => op('delete_file', { fileId: id })}
          >
            {t`${title} will be gone for good.`}
          </Confirm>
        )}
      </div>
    </>
  );
}
