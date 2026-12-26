import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { PublicAd, ScannedSign } from '../../shared/applying.ts';
import { t } from '../../shared/translate.ts';
import { yardSign } from '../api.ts';
import {
  dropDraft,
  emptyGroup,
  emptyPart,
  groupToSend,
  keepDraft,
  keptDraft,
  newLink,
  partToSend,
  seenIn,
} from '../applicant-draft.ts';
import { asApiError } from '../data.ts';
import { houseOf } from '../properties.ts';
import { tx } from '../rich.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { ApplicantForm } from '../ui/ApplicantForm.tsx';
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { PublicPage } from '../ui/PublicPage.tsx';
import { useLoaded } from '../ui/useLoaded.ts';
import { homeName } from './HomeForRent.tsx';

export function ApplyPage() {
  const { code = '', listingId = '' } = useParams();
  const { standAt } = useSky();
  const { value: sign, problem, setValue } = useLoaded(code, yardSign.read);
  useEffect(() => {
    if (sign) standAt(sign.state, sign.zip);
  }, [sign, standAt]);
  const ad = sign?.ads.find(({ id }) => id === listingId);
  if (sign && ad) return <Apply sign={sign} ad={ad} code={code} onChanged={setValue} />;
  if (problem === null && !sign) return <PublicPage title={t`One moment`}>{null}</PublicPage>;
  return (
    <PublicPage title={t`Not for rent now`}>
      <p>{problem ?? t`This home isn’t for rent right now.`}</p>
    </PublicPage>
  );
}

interface ApplyProps {
  sign: ScannedSign;
  ad: PublicAd;
  code: string;
  /** The owner changed the ad while they typed. */
  onChanged: (sign: ScannedSign) => void;
}

function Apply({ sign, ad, code, onChanged }: ApplyProps) {
  const navigate = useNavigate();
  const key = `${code} ${ad.id}`;
  const [draft, setDraft] = useState(() =>
    keptDraft(key, { token: newLink(), part: emptyPart(), group: emptyGroup() }),
  );
  const change = (next: Partial<typeof draft>) => {
    const all = { ...draft, ...next };
    setDraft(all);
    keepDraft(key, all);
  };
  const { token, part, group } = draft;
  return (
    <PublicPage title={t`Your application`} subtitle={homeName(ad)} house={houseOf(sign.home)}>
      <p className="lead">
        {tx`It goes to ${ad.rules.landlord}. ${<Link to={`/home/${code}/${ad.id}`}>{t`See the home again`}</Link>}`}
      </p>
      <ApplicantForm
        rules={seenIn(ad)}
        contact={ad.contact}
        part={part}
        onPart={(next) => change({ part: next })}
        group={group}
        onGroup={(next) => change({ group: next })}
        onSend={async (signature) => {
          const application = {
            token,
            me: partToSend(part, signature),
            seen: seenIn(ad),
            ...groupToSend(group),
          };
          try {
            await yardSign.apply(code, ad.id, application);
          } catch (error) {
            if (asApiError(error).code === 'conflict') onChanged(await yardSign.read(code));
            throw error;
          }
          dropDraft(key);
          navigate(`/application/${token}`, { replace: true });
        }}
      />
      <PolicyLinks className="after-list" />
    </PublicPage>
  );
}
