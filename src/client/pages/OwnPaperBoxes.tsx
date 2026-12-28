import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import {
  type Box,
  FACT_IDS,
  FACTS,
  type FactId,
  MOST_BOXES,
  type OwnPaperDetail,
  PAGE_PARTS,
  SIGNER_PLACES,
  type SignerPlace,
} from '../../shared/own-papers.ts';
import { plural, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { type ApiError, op } from '../api.ts';
import { asApiError, freshen, useAction, useRead } from '../data.ts';
import { LatestSaver } from '../latest-saver.ts';
import { copyOf, movedBy, nameOfBox, newBox, SIGNERS, sizedBy, TOOLS, type Tool } from '../own-boxes.ts';
import type { OpenPdf, PdfPage } from '../pdf-viewer.ts';
import { canRead, looksSigned, suggestBoxes } from '../suggest-boxes.ts';
import { Confirm } from '../ui/Confirm.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { fileUrl } from '../ui/FileThumb.tsx';
import { PdfPages } from '../ui/PdfPages.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';
import './own-paper.css';

/** Where the owner says once what goes where on a PDF of their own. */
export function OwnPaperBoxesPage() {
  const { ownPaperId = '' } = useParams();
  const { search } = useLocation();
  const { data: own, error, reload } = useRead('get_own_paper', { ownPaperId });
  const { canWrite } = useRole(own?.clusterId);
  if (error && !own) return <Failed error={error} onRetry={reload} />;
  return (
    <Page
      title={t`What goes where`}
      {...(own && { subtitle: own.name })}
      back={{ to: `/papers/own/${ownPaperId}${search}`, label: own?.name ?? t`Papers` }}
    >
      {own &&
        (canWrite ? (
          <Editor key={own.id} own={own} />
        ) : (
          <p>{t`You can look at this paper, but not change what goes where.`}</p>
        ))}
    </Page>
  );
}

/** These pass by themselves. Anything else would only fail again. */
const PASSES = ['unreachable', 'timeout', 'unavailable', 'internal', 'too_many_tries'];

/** One for each paper, so that whoever leaves and comes back can't have two that save over each other. */
const savers = new Map<string, LatestSaver<Box[]>>();

function saverFor(ownPaperId: string): LatestSaver<Box[]> {
  const known = savers.get(ownPaperId);
  if (known) return known;
  const saver = new LatestSaver<Box[]>(
    async (boxes) => {
      await op('save_own_paper', { ownPaperId, boxes });
      freshen('get_own_paper', (input) => input.ownPaperId === ownPaperId);
    },
    (error) => PASSES.includes(asApiError(error).code),
  );
  savers.set(ownPaperId, saver);
  return saver;
}

/** Saves by itself, and says how that is going. */
function useSaver(ownPaperId: string) {
  const saver = saverFor(ownPaperId);
  const [error, setError] = useState<ApiError | null>(null);
  const [isSaved, setSaved] = useState(saver.unsaved === null);
  useEffect(() => {
    const stop = saver.listen((failure) => {
      setSaved(saver.unsaved === null);
      setError(failure === null ? null : asApiError(failure));
    });
    return () => {
      stop();
      saver.flush().catch(console.error);
    };
  }, [saver]);
  return { saver, error, isSaved };
}

const ruler = () => {
  const context = document.createElement('canvas').getContext('2d');
  if (context) context.font = '100px "Times New Roman", serif';
  return (words: string) => context?.measureText(words).width ?? words.length;
};

function Editor({ own }: { own: OwnPaperDetail }) {
  const { id: ownPaperId, fileId } = own;
  const { state, search } = useLocation();
  const isLocked = (state as { isLocked?: boolean } | null)?.isLocked === true;
  const [found, setFound] = useState<Found | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { saver, error, isSaved } = useSaver(ownPaperId);
  const [boxes, setBoxes] = useState<Box[]>(() => saver.unsaved ?? own.boxes);
  const navigate = useNavigate();
  const latest = useRef(boxes);
  const change = (next: Box[]) => {
    latest.current = next;
    setBoxes(next);
    saver.change(next);
  };
  const selected = boxes.find(({ id }) => id === selectedId);
  const isFull = boxes.length >= MOST_BOXES;
  const changeOne = (next: Box) => change(latest.current.map((one) => (one.id === next.id ? next : one)));
  const add = (box: Box) => {
    if (isFull) return;
    change([...latest.current, box]);
    setSelectedId(box.id);
    setTool(null);
  };
  const leave = useAction(async () => {
    await saver.flush();
    navigate(`/papers/own/${ownPaperId}${search}`);
  });
  const remove = (id: string) => {
    change(latest.current.filter((one) => one.id !== id));
    setSelectedId(null);
  };
  const guess = async (pdf: OpenPdf) => {
    if (latest.current.length > 0) return;
    const pages = await Promise.all(pdf.pages.map((page) => page.content()));
    const guesses = suggestBoxes(pages, ruler());
    setFound({ count: guesses.length, canRead: canRead(pages), isSigned: looksSigned(pages) });
    // Whoever was quicker than the guessing keeps what they placed.
    if (latest.current.length === 0 && guesses.length > 0) change(guesses);
  };
  if (fileId === null) {
    return <p>{t`The PDF of this paper isn’t back from the backup yet.`}</p>;
  }
  return (
    <>
      <div className="own-intro">
        {isLocked && (
          <p>{t`Whoever made this PDF locked it against changes. Make sure that you may fill it in and use it.`}</p>
        )}
        {found && <WhatWasFound found={found} />}
      </div>
      <div className="own-tools">
        <div className="own-tool-row" role="toolbar" aria-label={t`Put something on the page`}>
          {(Object.keys(TOOLS) as Tool[]).map((one) => (
            <button
              key={one}
              type="button"
              className="own-tool"
              aria-pressed={tool === one}
              disabled={isFull}
              onClick={() => setTool(tool === one ? null : one)}
            >
              {TOOLS[one]}
            </button>
          ))}
        </div>
        <span className="own-saved soft" role="status">
          {tool ? t`Tap where it goes` : isSaved ? t`Saved` : t`Saving…`}
        </span>
        <button type="button" className="button" disabled={leave.isBusy} onClick={() => leave.run()}>
          {t`Done`}
        </button>
      </div>
      <Problem error={error} />
      <div className="own-editor">
        <PdfPages startsBig url={fileUrl(fileId)} onOpen={(pdf) => void guess(pdf).catch(console.error)}>
          {(index, page) => (
            <Boxes
              index={index}
              page={page}
              boxes={boxes.filter((box) => box.page === index)}
              tool={tool}
              selectedId={selectedId}
              onAdd={add}
              onSelect={setSelectedId}
              onChange={changeOne}
              onRemove={remove}
            />
          )}
        </PdfPages>
        <aside className={`own-side ${selected ? 'open' : ''}`}>
          {selected ? (
            <Inspector
              key={selected.id}
              box={selected}
              onChange={changeOne}
              {...(!isFull && { onCopy: () => add(copyOf(selected)) })}
              onRemove={() => remove(selected.id)}
              onClose={() => setSelectedId(null)}
            />
          ) : (
            <Overall own={own} count={boxes.length} onClear={() => change([])} />
          )}
        </aside>
      </div>
    </>
  );
}

interface Found {
  count: number;
  canRead: boolean;
  isSigned: boolean;
}

function WhatWasFound({ found: { count, canRead, isSigned } }: { found: Found }) {
  const places = plural(count, 'place');
  return (
    <div role="status">
      {isSigned && (
        <p>
          <strong>{t`This PDF looks like it’s signed already. For the next tenant, add an empty one.`}</strong>
        </p>
      )}
      <p>
        {count === 0
          ? t`ypuf didn’t find any lines to fill in, maybe because this is a scan. Pick something below, then tap where it goes.`
          : canRead
            ? t`ypuf found ${places} to fill in and guessed what goes there. Guesses can be wrong, so check each one.`
            : t`ypuf found ${places} to fill in, but this PDF doesn’t let anyone read its words, so tap each one and say what goes there.`}
      </p>
    </div>
  );
}

function Overall({ own, count, onClear }: { own: OwnPaperDetail; count: number; onClear: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState(own.name);
  const rename = useAction((to: string) => op('save_own_paper', { ownPaperId: own.id, name: to }));
  const saveName = () => {
    if (name.trim() !== '' && name.trim() !== own.name) void rename.run(name.trim());
  };
  const saveLatest = useRef(saveName);
  useEffect(() => {
    saveLatest.current = saveName;
  });
  // Tapping a box takes this form away before the name loses the focus.
  useEffect(() => () => saveLatest.current(), []);
  return (
    <div className="own-overall">
      <p>{t`Tap a box to change what goes in it. Drag it to move it, and drag its corner to make it bigger.`}</p>
      <p className="soft">{t`Each tenant and landlord can have boxes to sign in. Whoever has none signs on a page at the end.`}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          saveName();
        }}
      >
        <Field label={t`What you call it`}>
          {(ids) => (
            <input
              {...ids}
              required
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
              onBlur={saveName}
            />
          )}
        </Field>
        <Problem error={rename.error} />
      </form>
      <div className="own-last">
        {count > 0 && (
          <Confirm
            label={t`Remove all boxes`}
            question={t`Remove all ${count} boxes?`}
            yes={t`Remove them`}
            isQuiet
            onYes={async () => onClear()}
          >
            {t`The PDF itself stays.`}
          </Confirm>
        )}
        <Confirm
          label={t`Delete this paper`}
          question={t`Delete “${own.name}”?`}
          yes={t`Delete it`}
          onYes={async () => {
            await op('delete_own_paper', { ownPaperId: own.id });
            navigate('/papers', { replace: true });
          }}
        >
          {t`The PDF and its boxes are gone for good. What went out to be signed stays.`}
        </Confirm>
      </div>
    </div>
  );
}

interface BoxesProps {
  index: number;
  page: PdfPage;
  boxes: Box[];
  tool: Tool | null;
  selectedId: string | null;
  onAdd: (box: Box) => void;
  onSelect: (id: string) => void;
  onChange: (box: Box) => void;
  onRemove: (id: string) => void;
}

function Boxes({ index, page, boxes, tool, selectedId, onAdd, onSelect, onChange, onRemove }: BoxesProps) {
  return (
    <div className="own-boxes">
      {boxes.map((box) => (
        <OneBox
          key={box.id}
          box={box}
          isSelected={box.id === selectedId}
          onSelect={() => onSelect(box.id)}
          onChange={onChange}
          onRemove={() => onRemove(box.id)}
        />
      ))}
      {tool && (
        <button
          type="button"
          className="own-target"
          aria-label={t`Put it on page ${index + 1}`}
          onClick={({ currentTarget, clientX, clientY, detail }) => {
            const { left, top, width, height } = currentTarget.getBoundingClientRect();
            // From the keyboard there is no place, so it goes in the middle and moves with the arrows.
            const [x, y] = detail === 0 ? [0.4, 0.5] : [(clientX - left) / width, (clientY - top) / height];
            onAdd(newBox(tool, index, { x: x * PAGE_PARTS, y: y * PAGE_PARTS }, page));
          }}
        />
      )}
    </div>
  );
}

const ARROWS: Record<string, { x: number; y: number }> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
const [SMALL_STEP, BIG_STEP] = [15, 150];

interface OneBoxProps {
  box: Box;
  isSelected: boolean;
  onSelect: () => void;
  onChange: (box: Box) => void;
  onRemove: () => void;
}

interface Drag {
  x: number;
  y: number;
  box: Box;
  by: typeof movedBy;
}

function OneBox({ box, isSelected, onSelect, onChange, onRemove }: OneBoxProps) {
  const drag = useRef<Drag | null>(null);
  const start = (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const isCorner = event.target instanceof Element && event.target.classList.contains('own-corner');
    drag.current = { x: event.clientX, y: event.clientY, box, by: isCorner ? sizedBy : movedBy };
    onSelect();
  };
  const move = ({ currentTarget, clientX, clientY }: PointerEvent<HTMLButtonElement>) => {
    const from = drag.current;
    const page = currentTarget.parentElement?.getBoundingClientRect();
    if (!from || !page) return;
    const x = ((clientX - from.x) / page.width) * PAGE_PARTS;
    const y = ((clientY - from.y) / page.height) * PAGE_PARTS;
    onChange(from.by(from.box, { x, y }));
  };
  const stop = () => {
    drag.current = null;
  };
  const press = (event: KeyboardEvent) => {
    if (event.key === 'Delete' || event.key === 'Backspace') return onRemove();
    const arrow = ARROWS[event.key];
    if (!arrow) return;
    event.preventDefault();
    const step = event.shiftKey ? BIG_STEP : SMALL_STEP;
    onChange(movedBy(box, { x: arrow.x * step, y: arrow.y * step }));
  };
  const place = (parts: number) => `${(parts / PAGE_PARTS) * 100}%`;
  const kind = box.goes.kind === 'text' || box.goes.kind === 'tick' ? box.goes.kind : 'mark';
  return (
    <button
      type="button"
      className={`own-box ${kind}`}
      aria-pressed={isSelected}
      aria-label={nameOfBox(box)}
      title={nameOfBox(box)}
      style={{ left: place(box.x), top: place(box.y), width: place(box.w), height: place(box.h) }}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={stop}
      onPointerCancel={stop}
      onFocus={onSelect}
      onKeyDown={press}
    >
      {kind !== 'tick' && <span className="own-name">{nameOfBox(box)}</span>}
      {isSelected && <span className="own-corner" />}
    </button>
  );
}

interface InspectorProps {
  box: Box;
  onChange: (box: Box) => void;
  /** Left out when there is no room for another. */
  onCopy?: () => void;
  onRemove: () => void;
  onClose: () => void;
}

const ASKS = '';

/** What goes in the box that somebody tapped. */
function Inspector({ box, onChange, onCopy, onRemove, onClose }: InspectorProps) {
  const { goes } = box;
  return (
    <div className="own-inspector">
      {goes.kind === 'text' && (
        <>
          <Field label={t`What goes here`}>
            {(ids) => (
              <select
                {...ids}
                value={goes.fact ?? ASKS}
                onChange={({ target }) =>
                  onChange({
                    ...box,
                    goes: { ...goes, fact: target.value === ASKS ? null : (target.value as FactId) },
                  })
                }
              >
                <option value={ASKS}>{t`Something you type each time`}</option>
                <optgroup label={t`ypuf fills it in`}>
                  {FACT_IDS.map((fact) => (
                    <option key={fact} value={fact}>
                      {FACTS[fact]}
                    </option>
                  ))}
                </optgroup>
              </select>
            )}
          </Field>
          {goes.fact === null && (
            <Field label={t`What it asks you for`} hint={t`Boxes with the same words share one answer.`}>
              {(ids) => (
                <input
                  {...ids}
                  maxLength={100}
                  placeholder={t`Such as “Pool code”`}
                  value={goes.label}
                  onChange={({ target }) => onChange({ ...box, goes: { ...goes, label: target.value } })}
                />
              )}
            </Field>
          )}
        </>
      )}
      {goes.kind === 'tick' && (
        <Field label={t`What a tick here means`}>
          {(ids) => (
            <input
              {...ids}
              maxLength={100}
              placeholder={t`Such as “Pets are allowed”`}
              value={goes.label}
              onChange={({ target }) => onChange({ ...box, goes: { ...goes, label: target.value } })}
            />
          )}
        </Field>
      )}
      {goes.kind !== 'text' && goes.kind !== 'tick' && (
        <Field label={t`${TOOLS[goes.kind]} of`}>
          {(ids) => (
            <select
              {...ids}
              value={goes.who}
              onChange={({ target }) =>
                onChange({ ...box, goes: { ...goes, who: target.value as SignerPlace } })
              }
            >
              {SIGNER_PLACES.map((who) => (
                <option key={who} value={who}>
                  {SIGNERS[who]}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <div className="form-actions">
        {onCopy && <button type="button" className="text-button" onClick={onCopy}>{t`Copy it`}</button>}
        <button type="button" className="text-button danger" onClick={onRemove}>{t`Remove it`}</button>
        <button
          type="button"
          className="text-button own-close"
          onClick={onClose}
        >{t`Done with this one`}</button>
      </div>
    </div>
  );
}
