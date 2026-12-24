import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { auth } from '../api.ts';
import { useAction } from '../data.ts';
import { placeName, safeReturn } from '../links.ts';
import { Backdrop, Words } from '../street/Backdrop.tsx';
import { Problem } from '../ui/Field.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import { Neighbors } from './Neighbors.tsx';
import './sign-in.css';

/** Where an owner lets an AI agent in. Better Auth sends them here with a signed request. */
export function ConnectPage() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const clientId = params.get('client_id');
  const canWrite = params.get('scope')?.split(' ').includes('ypuf:write') ?? false;
  const place = placeName(params.get('redirect_uri'));
  const [name, setName] = useState<string | null>(null);
  useDocumentTitle('Connect your AI');
  useEffect(() => {
    if (!clientId) return;
    auth.agentName(clientId).then(
      (client) => setName(client.client_name ?? null),
      () => setName(null),
    );
  }, [clientId]);

  const answer = useAction(async (accept: boolean) => {
    const { url } = await auth.answerAgent(accept, search.slice(1));
    window.location.assign(safeReturn(url, window.location.href));
  });

  if (!clientId || !params.has('sig')) {
    return (
      <Backdrop className="sign-in">
        <main>
          <section className="say">
            <Words as="h1">Start from your AI.</Words>
            <Words>Add ypuf there first, and it will bring you back here.</Words>
          </section>
          <Neighbors />
        </main>
      </Backdrop>
    );
  }
  return (
    <Backdrop className="sign-in">
      <main>
        <section className="say">
          <Words as="h1">Let {name ?? 'this app'} in?</Words>
          <Words>
            {canWrite
              ? 'It will see what you see, and add and change things for you. Deleting and inviting always wait for your yes.'
              : 'It will see what you see. It can’t change anything.'}
          </Words>
          <Words>
            Anyone can give an app any name, so only say yes if you started this
            {place && ` from ${place}`}.
          </Words>
          <div className="form-actions answer">
            <button
              type="button"
              className="button"
              disabled={answer.isBusy}
              onClick={() => answer.run(true)}
            >
              {answer.isBusy ? 'One moment…' : 'Let it in'}
            </button>
            <Words>
              <button type="button" disabled={answer.isBusy} onClick={() => answer.run(false)}>
                No
              </button>
            </Words>
          </div>
          <Problem error={answer.error} />
        </section>
        <Neighbors />
      </main>
    </Backdrop>
  );
}
