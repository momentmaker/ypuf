import { useState } from 'react';
import type { CategoryId } from '../../shared/categories.ts';
import type { AssetKind } from '../../shared/depreciation.ts';
import { readAmount } from '../../shared/format.ts';
import { toCents } from '../../shared/money.ts';
import {
  type Advice,
  adviseOnWork,
  mayBeOther,
  WORK_FACT_IDS,
  WORK_FACTS,
  type WorkFact,
} from '../../shared/repair-or-improvement.ts';
import { say, t } from '../../shared/translate.ts';
import { useAction, useRead } from '../data.ts';
import { type Draft, toPropertyId } from '../draft.ts';
import { tx } from '../rich.tsx';
import { DialogButton } from './DialogButton.tsx';
import { Problem } from './Field.tsx';

export interface WorkChoice {
  category: CategoryId;
  depreciatesAs: AssetKind;
}

export interface WorkCost {
  clusterId: string;
  propertyId: string | null;
  spentOn: string;
  amount: string;
  category: CategoryId;
  /** Whether what was spent on the building this year already has this in it. */
  isRecorded: boolean;
}

interface WorkAdviceProps {
  cost: WorkCost;
  /** Puts the cost where the owner decides. */
  onChoose: (choice: WorkChoice) => Promise<unknown> | undefined;
}

const LABEL = t`Repair or improvement?`;

/** Plain questions about a bigger cost, and what the IRS makes of the answers. The owner decides. */
export function WorkAdvice({ cost, onChoose }: WorkAdviceProps) {
  return (
    <DialogButton label={LABEL} title={LABEL} dialogClass="roomy">
      {(close) => <Questions cost={cost} onChoose={onChoose} onClose={close} />}
    </DialogButton>
  );
}

const CHOICES: Record<Advice['leansTo'], { isAlready: string; change: string }> = {
  repair: { isAlready: t`Keep it as a repair`, change: t`Make it a repair` },
  improvement: { isAlready: t`Keep it as an improvement`, change: t`Make it an improvement` },
  own_item: { isAlready: t`Keep it as an improvement`, change: t`Make it an improvement` },
};

const UPKEEP: CategoryId[] = ['repairs', 'cleaning_maintenance'];

function Questions({ cost, onChoose, onClose }: WorkAdviceProps & { onClose: () => void }) {
  const { clusterId, propertyId, spentOn, amount, category, isRecorded } = cost;
  const [facts, setFacts] = useState<WorkFact[]>([]);
  const cents = toCents(amount);
  const { data } = useRead(
    'advise_on_work',
    propertyId === null || cents < 0
      ? null
      : { clusterId, propertyId, year: Number(spentOn.slice(0, 4)), amount, facts: [] },
  );
  const building = data?.building && {
    ...data.building,
    spentCents: data.building.spentCents + (isRecorded ? 0 : cents),
  };
  const advice = adviseOnWork(facts, cents, building ?? null);
  const isRepair = advice.leansTo === 'repair';
  const isAlready = isRepair ? UPKEEP.includes(category) : category === advice.category;
  const choose = useAction(async () => {
    await onChoose({
      category: isAlready ? category : advice.category,
      depreciatesAs: advice.depreciatesAs ?? 'building',
    });
    onClose();
  });
  return (
    <>
      <p>{t`A repair is deducted this year. An improvement is spread over years. Tick what’s true.`}</p>
      <ul className="ticks">
        {WORK_FACT_IDS.map((fact) => (
          <li key={fact}>
            <label className="check">
              <input
                type="checkbox"
                checked={facts.includes(fact)}
                onChange={(event) =>
                  setFacts(event.target.checked ? [...facts, fact] : facts.filter((one) => one !== fact))
                }
              />
              {WORK_FACTS[fact]}
            </label>
          </li>
        ))}
      </ul>
      <div className="advice" role="status">
        <p className="advice-what">{say(advice.headline)}</p>
        <p>
          {say(advice.because)}
          {advice.rule && t` The IRS’s word for it is ${say(advice.rule)}.`}
        </p>
        {advice.waysToDeductNow.length > 0 && (
          <>
            <p>{t`You may still be able to deduct it now:`}</p>
            <ul className="outcomes">
              {advice.waysToDeductNow.map(({ title, words }) => (
                <li key={title}>
                  <strong>{t`${say(title)}.`}</strong> {say(words)}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="soft">
          {tx`You decide, and your tax preparer has the last word. ${<a href={advice.page.url} target="_blank" rel="noreferrer">{t`What the IRS says`}</a>}`}
        </p>
      </div>
      <Problem error={choose.error} />
      <div className="choices">
        <button type="button" className="button" disabled={choose.isBusy} onClick={() => choose.run()}>
          {CHOICES[advice.leansTo][isAlready ? 'isAlready' : 'change']}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Close`}</button>
      </div>
    </>
  );
}

interface OfferProps {
  clusterId: string;
  draft: Draft;
  isRecorded: boolean;
  onChange: (draft: Draft) => void;
}

/** Shows up beside a cost that may be under the wrong name, and never stands in the way of adding it. */
export function OfferWorkAdvice({ clusterId, draft, isRecorded, onChange }: OfferProps) {
  const amount = readAmount(draft.amount);
  const { category, name, vendor, description } = draft;
  if (amount === null || category === '') return null;
  const words = `${name} ${vendor} ${description}`;
  if (mayBeOther({ category, cents: toCents(amount), words }) === null) return null;
  const propertyId = draft.propertyId === '' ? null : toPropertyId(draft.propertyId);
  return (
    <WorkAdvice
      cost={{ clusterId, propertyId, spentOn: draft.spentOn, amount, category, isRecorded }}
      onChoose={(choice) => {
        onChange({ ...draft, ...choice, isCategoryGuessed: false });
        return undefined;
      }}
    />
  );
}
