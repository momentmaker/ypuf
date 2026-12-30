import { Link } from 'react-router';
import { listOf } from '../../shared/format.ts';
import type { Signing } from '../../shared/signing.ts';
import { known, t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { signingWords } from '../signing.ts';
import { Section } from './Section.tsx';

/** The papers of one lease that went out to be signed. Nothing when there were none. */
export function OutToSign({ clusterId, leaseId }: { clusterId: string; leaseId: string }) {
  const { data } = useRead('list_signings', { clusterId, leaseId });
  const shown = data?.filter(({ status }) => status !== 'taken_back') ?? [];
  if (shown.length === 0) return null;
  return (
    <Section title={t`Signatures`}>
      <ul className="rows">
        {shown.map((signing) => (
          <SigningRow key={signing.id} signing={signing} />
        ))}
      </ul>
    </Section>
  );
}

function SigningRow({ signing }: { signing: Signing }) {
  const tenants = signing.signers.filter(({ role }) => role === 'Tenant').map(({ name }) => name);
  return (
    <li className="row">
      <span className="grow">
        <Link to={`/signings/${signing.id}`} className="name">
          {known(signing.title)}
        </Link>
        <span className="soft">{listOf(tenants)}</span>
      </span>
      <span className="soft">{signingWords(signing, new Date())}</span>
    </li>
  );
}
