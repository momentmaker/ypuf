import { type FormEvent, useState } from 'react';
import { Link, useParams } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { dayName, localDate, photoDays } from '../../shared/format.ts';
import type { LeaseDetail, Moment } from '../../shared/records.ts';
import { walkMoment } from '../../shared/signing.ts';
import { known, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { namesOf } from '../rent.ts';
import { tx } from '../rich.tsx';
import { notesAbout } from '../rooms.ts';
import { signingWords } from '../signing.ts';
import { CameraOrFile } from '../ui/CameraOrFile.tsx';
import { DeleteFile } from '../ui/DeleteFile.tsx';
import { Problem } from '../ui/Field.tsx';
import { ACCEPTED_PHOTOS } from '../ui/FilePicker.tsx';
import { FileThumb } from '../ui/FileThumb.tsx';
import { PhotoViewer } from '../ui/PhotoViewer.tsx';
import { Section } from '../ui/Section.tsx';
import { SendToSign } from '../ui/SendToSign.tsx';
import { Page } from '../ui/Shell.tsx';
import { useUploads } from '../uploads.ts';
import { Failed } from './Failed.tsx';

const USUAL_ROOMS = ['Outside', 'Living room', 'Kitchen', 'Bathroom', 'Bedroom 1', 'Bedroom 2'];
const MOMENT_WORDS: Record<Moment, string> = { in: t`Move-in`, out: t`Move-out` };

export function RoomsPage() {
  const { leaseId = '' } = useParams();
  const { data: lease, error, reload } = useRead('get_lease', { leaseId, today: localDate(new Date()) });
  if (lease) return <Rooms key={leaseId} lease={lease} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title={t`Rooms`}>{null}</Page>;
}

function Rooms({ lease }: { lease: LeaseDetail }) {
  const { canWrite } = useRole(lease.clusterId);
  const [added, setAdded] = useState<string[]>([]);
  const { notes, photos } = lease.condition;
  const inUse = [...new Set([...notes, ...photos].map(({ room }) => room))];
  const suggested = canWrite ? USUAL_ROOMS : [];
  const rooms = [...suggested, ...[...inUse, ...added].filter((room) => !suggested.includes(room))].filter(
    (room, i, all) => all.indexOf(room) === i,
  );
  return (
    <Page
      title={t`Move-in and move-out`}
      subtitle={`${namesOf(lease.tenants)}, ${placeWords(lease.place)}`}
      back={{ to: `/leases/${lease.id}`, label: t`The lease` }}
    >
      <div className="toolbar">
        <p className="soft">{t`Photos keep the day they were added. Side by side, they show what changed and what didn’t.`}</p>
        <button
          type="button"
          className="button quiet last no-print"
          onClick={() => window.print()}
        >{t`Print it`}</button>
      </div>
      <table className="sheet rooms">
        <thead>
          <tr>
            <th scope="col">{t`Room`}</th>
            <th scope="col">{t`Move-in`}</th>
            <th scope="col">{t`Move-out`}</th>
          </tr>
        </thead>
        <tbody>
          {rooms.map((room) => (
            <tr key={room} className={inUse.includes(room) ? '' : 'untouched'}>
              <th scope="row">{known(room)}</th>
              {(['in', 'out'] as const).map((moment) => (
                <td key={moment}>
                  <RoomThen lease={lease} room={room} moment={moment} canWrite={canWrite} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {canWrite && <AddRoom onAdd={(room) => setAdded((all) => [...all, room])} />}
      <SignTheWalk lease={lease} canWrite={canWrite} moment="in" />
      <SignTheWalk lease={lease} canWrite={canWrite} moment="out" />
    </Page>
  );
}

const SIGN_TITLES: Record<Moment, string> = { in: t`Signed at move-in`, out: t`Signed at move-out` };
const SIGN_WHY: Record<Moment, string> = {
  in: t`They look at the move-in photos and notes, add what you missed, and sign. If something is broken when they leave, nobody has to argue about how it was.`,
  out: t`They see the photos and notes of both days next to each other, add what they see differently, and sign. It says nothing about who pays. If you hold a deposit, it asks for their new address, too.`,
};

const hasStarted = ({ condition: { notes, photos } }: LeaseDetail, moment: Moment): boolean =>
  [...notes, ...photos].some((one) => one.moment === moment);

/** What has to happen before the tenants can sign. */
function whatIsMissing(lease: LeaseDetail, moment: Moment): string | null {
  if (!hasStarted(lease, moment)) return t`Add a photo or a note of at least one room first.`;
  if (moment === 'in') return null;
  const { movedOutOn } = lease;
  const today = localDate(new Date());
  if (movedOutOn === null) return t`Note on the lease page that they moved out first.`;
  return movedOutOn > today ? t`They leave on ${dayName(movedOutOn, today)}. Send it then, or later.` : null;
}

/** Nobody signs for the first day once they renewed or left, and for the last one only on their newest lease. */
function isTimeFor(moment: Moment, lease: LeaseDetail): boolean {
  const { movedOutOn, renewsId, renewedById } = lease;
  if (moment === 'in') return renewsId === null && movedOutOn === null;
  return renewedById === null && (movedOutOn !== null || hasStarted(lease, 'out'));
}

/** The tenants agree to what it looks like on that day, so that nobody argues about it later. */
function SignTheWalk({ lease, canWrite, moment }: { lease: LeaseDetail; canWrite: boolean; moment: Moment }) {
  const { id: leaseId, clusterId, tenants } = lease;
  const { data: signings } = useRead('list_signings', { clusterId, leaseId });
  const walk = signings?.find(({ paper, status }) => walkMoment(paper) === moment && status !== 'taken_back');
  if (!signings || (!walk && !(canWrite && isTimeFor(moment, lease)))) return null;
  return (
    <Section title={SIGN_TITLES[moment]} className="no-print">
      {walk ? (
        <p>
          {signingWords(walk, new Date())}. <Link to={`/signings/${walk.id}`}>{t`Open it`}</Link>
        </p>
      ) : (
        <>
          <p>{SIGN_WHY[moment]}</p>
          <SendToSign
            people={tenants.map(({ name }) => ({ name, role: 'Tenant' }))}
            tenants={tenants}
            missing={whatIsMissing(lease, moment)}
            onSend={(emails) => op('send_walk_through', { leaseId, moment, emails })}
          />
        </>
      )}
    </Section>
  );
}

interface RoomThenProps {
  lease: LeaseDetail;
  room: string;
  moment: Moment;
  canWrite: boolean;
}

function RoomThen({ lease, room, moment, canWrite }: RoomThenProps) {
  const { id: leaseId, clusterId, condition } = lease;
  const today = localDate(new Date());
  const isHere = (one: { room: string; moment: Moment }) => one.room === room && one.moment === moment;
  const { own: saved, earlier } = notesAbout({ notes: condition.notes, leaseId, room, moment });
  const photos = condition.photos.filter(isHere);
  const [note, setNote] = useState(saved);
  const [openId, setOpenId] = useState<string | null>(null);
  const add = useUploads(() => ({ clusterId, leaseId, moment, room, kind: 'photo' }));
  const save = useAction(() =>
    op('note_condition', {
      leaseId,
      moment,
      room,
      note: note.trim() === '' ? null : note,
    }),
  );
  const saveIfChanged = () => {
    if (note.trim() !== saved) void save.run();
  };
  const label = t`${known(room)} at ${MOMENT_WORDS[moment].toLowerCase()}`;
  const ofRoom = <span className="unseen"> {tx`of ${label}`}</span>;
  return (
    <div className="room-then">
      <p className="moment">{MOMENT_WORDS[moment]}</p>
      {photos.length > 0 && (
        <ul className="room-photos">
          {photos.map((photo) => (
            <li key={photo.id}>
              <button type="button" onClick={() => setOpenId(photo.id)}>
                <FileThumb file={photo} alt={label} />
              </button>
              <span className="soft">{photoDays(photo, today)}</span>
              {canWrite && <DeleteFile file={photo} />}
            </li>
          ))}
        </ul>
      )}
      {openId !== null && (
        <PhotoViewer
          photos={photos}
          startAt={openId}
          canWrite={canWrite}
          titleOf={() => label}
          onClose={() => setOpenId(null)}
        />
      )}
      {earlier.map((words) => (
        <p key={words}>{words}</p>
      ))}
      {canWrite ? (
        <>
          <textarea
            className="input"
            aria-label={t`What ${label} looks like`}
            placeholder={t`Clean, marks, what’s broken`}
            maxLength={5000}
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onBlur={saveIfChanged}
          />
          <div className="camera-or-file">
            <CameraOrFile
              className="text-button"
              camera={tx`Take a photo${ofRoom}`}
              saved={tx`Pick saved ones${ofRoom}`}
              accept={ACCEPTED_PHOTOS}
              isBusy={add.isBusy}
              busyWords={add.words}
              isMultiple
              onPick={add.run}
            >
              {tx`Add photos${ofRoom}`}
            </CameraOrFile>
          </div>
        </>
      ) : (
        <p>{saved}</p>
      )}
      <Problem error={add.error ?? save.error} />
    </div>
  );
}

function AddRoom({ onAdd }: { onAdd: (room: string) => void }) {
  const [room, setRoom] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onAdd(room.trim());
    setRoom('');
  };
  return (
    <form className="one-line after no-print" onSubmit={submit}>
      <input
        className="input room-name"
        aria-label={t`Another room`}
        placeholder={t`Another room, such as Garage`}
        required
        maxLength={60}
        value={room}
        onChange={(event) => setRoom(event.target.value)}
      />
      <button type="submit" className="button quiet">{t`Add it`}</button>
    </form>
  );
}
