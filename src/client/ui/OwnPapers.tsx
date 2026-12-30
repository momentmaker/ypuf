import { Link, useNavigate } from 'react-router';
import type { Cluster } from '../../shared/records.ts';
import { roleAllows } from '../../shared/roles.ts';
import { plural, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { upload } from '../uploads.ts';
import { Problem } from './Field.tsx';
import { FilePicker } from './FilePicker.tsx';
import { Section } from './Section.tsx';
import './own-papers.css';
import { Shelf, Standing } from './Shelf.tsx';
import './shelf.css';

interface OwnPapersProps {
  cluster: Cluster;
  /** Which rental the next one is for, as it is in the address. */
  about: string;
  /** Says whose these are when somebody has more than one group of rentals. */
  hasOthers: boolean;
}

/** The PDFs that the owner uses again and again, such as a lease from their lawyer. */
export function OwnPapers({ cluster: { id: clusterId, name, role }, about, hasOthers }: OwnPapersProps) {
  const { data: papers } = useRead('list_own_papers', { clusterId });
  const navigate = useNavigate();
  const add = useAction(async ([file]: File[]) => {
    if (!file) return;
    const { id: fileId } = await upload(file, { clusterId, kind: 'document' });
    try {
      const called = file.name.replace(/\.pdf$/i, '').slice(0, 100) || t`My paper`;
      const input = { clusterId, fileId, name: called };
      const { id, isLocked } = await op<{ id: string; isLocked: boolean }>('add_own_paper', input);
      navigate(`/papers/own/${id}/boxes${about}`, { state: { isLocked } });
    } catch (thrown) {
      await op('delete_file', { fileId }).catch(console.error);
      throw thrown;
    }
  });
  const canAdd = roleAllows(role, 'manager');
  if (!papers || (papers.length === 0 && !canAdd)) return null;
  return (
    <div className="own-papers">
      <Section title={hasOthers ? t`Your own papers, ${name}` : t`Your own papers`}>
        {papers.length === 0 ? (
          <p className="own-papers-why">
            {t`Does your lawyer have a better lease? Add the PDF, say once what goes where, and ypuf fills it in for every tenant and sends it to sign.`}
          </p>
        ) : (
          <Shelf>
            {papers.map((paper) => (
              <li key={paper.id}>
                <Link to={`/papers/own/${paper.id}${about}`} className="on-shelf">
                  <Standing
                    thing="papers"
                    label={paper.name}
                    note={
                      paper.boxCount === 0 ? t`Nothing placed yet` : plural(paper.boxCount, 'box', 'boxes')
                    }
                  />
                </Link>
              </li>
            ))}
          </Shelf>
        )}
        {canAdd && (
          <p className="own-papers-add">
            <FilePicker
              className="button quiet"
              accept="application/pdf"
              isBusy={add.isBusy}
              onPick={(files) => add.run(files)}
            >
              {t`Add a PDF`}
            </FilePicker>
          </p>
        )}
        <Problem error={add.error} />
      </Section>
    </div>
  );
}
