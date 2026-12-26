import type { OfferNeed } from '../../shared/home.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { Problem } from './Field.tsx';
import type { Finished } from './NeedAction.tsx';

interface AnswerOfferProps {
  need: OfferNeed;
  clusterId: string;
  onFinish: (finished: Finished) => void;
}

/** Yes, and ypuf does it from now on. No, and it never asks about this again. */
export function AnswerOffer({ need, clusterId, onFinish }: AnswerOfferProps) {
  const answer = useAction(async (isYes: boolean) => {
    const { habitId } = await op<{ habitId: string }>('answer_offer', { clusterId, offerId: need.id, isYes });
    onFinish({
      words: isYes ? t`ypuf does it from now on` : t`It won’t ask again`,
      undo: () => op('take_back_answer', { clusterId, habitId }),
    });
  });
  return (
    <>
      <button type="button" className="do" disabled={answer.isBusy} onClick={() => answer.run(true)}>
        {answer.isBusy ? t`Saving…` : t`Yes, from now on`}
      </button>
      <button
        type="button"
        className="text-button"
        disabled={answer.isBusy}
        onClick={() => answer.run(false)}
      >{t`No, I’ll do it`}</button>
      <Problem error={answer.error} />
    </>
  );
}
