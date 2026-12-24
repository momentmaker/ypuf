import { Link } from 'react-router';
import { listOf, localDate, recordWords } from '../../shared/format.ts';
import { useWritableClusters } from '../account.tsx';
import { useRead } from '../data.ts';
import { AgentAddress, SayToAi } from '../ui/CopyText.tsx';
import { Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { TextYourAi } from '../ui/TextYourAi.tsx';

const REQUEST =
  'Look through my spreadsheets, email, and folders for my rental properties and everything I’ve spent on them. Draft each property and expense in ypuf, and say where you found it. Don’t guess: if something is unclear, ask me. When you’re done, give me the link to check it all.';

export function BringInPage() {
  const { data: agents, error } = useRead('list_agents');
  const { data: home } = useRead('get_home', { today: localDate(new Date()) });
  const clusters = useWritableClusters();
  const waiting = home?.mailbox.drafts ?? [];
  const writers = agents?.filter(({ canWrite }) => canWrite) ?? [];
  return (
    <Page title="Bring in your records" back={{ to: '/', label: 'Home' }}>
      <div className="settings">
        <p>
          Spreadsheets, old emails, a folder of receipts: your own AI can go through all of it and type it in
          for you. You check everything before it counts.
        </p>
        <Problem error={error} />
        <Section title="1. Connect your AI">
          {writers.length > 0 ? (
            <p>
              Done. {listOf(writers.map(({ name }) => name ?? 'An app with no name'))} can add records here.
            </p>
          ) : (
            <>
              <p>In Claude, ChatGPT, Muse, or any AI that takes connectors, add this address.</p>
              <AgentAddress />
              <TextYourAi />
            </>
          )}
        </Section>
        <Section title="2. Ask it">
          <SayToAi text={REQUEST}>Give it your files, or let it read your email and drive. Then say:</SayToAi>
        </Section>
        <Section title="3. Check what it found">
          {waiting.length === 0 && (
            <p>It shows up here and in your mailbox. Nothing counts until you add it.</p>
          )}
          {waiting.length > 0 && (
            <ul className="rows">
              {waiting.map((drafts) => (
                <li key={drafts.clusterId} className="row">
                  <span className="grow">
                    <span className="name">{recordWords(drafts)}</span>
                    {clusters.length > 1 && (
                      <span className="soft">{clusters.find(({ id }) => id === drafts.clusterId)?.name}</span>
                    )}
                  </span>
                  <Link className="button do" to={`/drafts/${drafts.clusterId}`}>
                    Check them
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </Page>
  );
}
