import { type FormEvent, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import type { Cluster } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { ApiError } from '../api.ts';
import { refreshSoon, useAction } from '../data.ts';
import { noteDone } from '../just-done.ts';
import { Problem } from '../ui/Field.tsx';
import { Asking } from './Asking.tsx';
import './box.css';
import type { Books, Picked } from './heard.ts';
import { save } from './save.ts';
import type { Reading } from './understand.ts';

interface AnswerProps {
  readings: Reading[];
  /** Which of them is the one that's meant. */
  chosen: number;
  onChoose: (i: number) => void;
  books: Books;
  clusters: Cluster[];
  picked: Picked;
  onPick: (picked: Picked) => void;
  onClose: () => void;
}

/** Says what the words mean and what follows, and writes it down once somebody says so. */
export function Answer({ readings, chosen, onChoose, onClose, ...asking }: AnswerProps) {
  const navigate = useNavigate();
  const reading = readings[chosen] ?? readings[0];
  const add = useAction(async ({ change, done }: Reading) => {
    if (!change) throw new ApiError('invalid_input', t`Something is still missing.`);
    noteDone({ words: done, ...(await save(change)) });
  }, refreshSoon);
  /** False once somebody closed the box, or typed on, while it was still saving. */
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  if (!reading) return null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await add.run(reading)) onClose();
    else if (!isHere.current) noteDone({ words: t`${reading.title} wasn’t saved. Try it again.` });
  };
  const { draft } = reading;
  const openForm = () => {
    const { propertyId } = draft ?? {};
    const home = asking.books.places.find((place) => place.propertyId === propertyId);
    const cluster = home?.clusterId ?? asking.picked.where?.clusterId ?? asking.clusters[0]?.id ?? '';
    onClose();
    navigate(`/expenses?${new URLSearchParams({ add: '', cluster })}`, { state: { draft } });
  };
  return (
    <>
      <form onSubmit={submit}>
        <div role="status">
          <p className="box-title">{reading.title}</p>
          <p className="soft">{reading.about}</p>
        </div>
        <Asking {...asking} reading={reading} />
        <div className="box-do">
          <button type="submit" className="button" disabled={add.isBusy}>
            {add.isBusy ? t`Saving…` : reading.save}
          </button>
          {draft && (
            <button type="button" className="text-button" onClick={openForm}>{t`Open the whole form`}</button>
          )}
        </div>
        <Problem error={add.error} />
      </form>
      {readings.length > 1 && (
        <section className="box-more" aria-label={t`Or did you mean`}>
          <h3>{t`Or did you mean`}</h3>
          <ul className="rows">
            {readings.map(
              (other, i) =>
                other !== reading && (
                  <li key={`${other.kind} ${other.title} ${other.about}`} className="row">
                    <span className="grow">
                      <button type="button" className="name box-other" onClick={() => onChoose(i)}>
                        {other.title}
                      </button>
                      <span className="soft">{other.about}</span>
                    </span>
                  </li>
                ),
            )}
          </ul>
        </section>
      )}
    </>
  );
}
