import { Link } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { listOf } from '../../shared/format.ts';
import type { Signing } from '../../shared/signing.ts';
import { known, t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { signingWords } from '../signing.ts';
import { Section } from './Section.tsx';

interface OutToSignProps {
  clusterId: string;
  /** All papers of one lease. Without it, the ones that somebody still has to do something about. */
  leaseId?: string;
}

/** Papers that went out to be signed. Nothing when there were none. */
export function OutToSign({ clusterId, leaseId }: OutToSignProps) {
  const { data } = useRead('list_signings', { clusterId, leaseId });
  const shown =
    data?.filter(({ status }) => status !== 'taken_back' && (leaseId !== undefined || status !== 'done')) ??
    [];
  if (shown.length === 0) return null;
  return (
    <Section title={leaseId === undefined ? t`Out to sign` : t`Signatures`}>
      <ul className="rows">
        {shown.map((signing) => (
          <SigningRow key={signing.id} signing={signing} hasPlace={leaseId === undefined} />
        ))}
      </ul>
    </Section>
  );
}

function SigningRow({ signing, hasPlace }: { signing: Signing; hasPlace: boolean }) {
  const tenants = signing.signers.filter(({ role }) => role === 'Tenant').map(({ name }) => name);
  return (
    <li className="row">
      <span className="grow">
        <Link to={`/signings/${signing.id}`} className="name">
          {known(signing.title)}
        </Link>
        <span className="soft">
          {hasPlace ? t`${listOf(tenants)}, ${placeWords(signing.place)}` : listOf(tenants)}
        </span>
      </span>
      <span className="soft">{signingWords(signing, new Date())}</span>
    </li>
  );
}
