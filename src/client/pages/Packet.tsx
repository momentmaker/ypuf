import { Link, useParams, useSearchParams } from 'react-router';
import { localDate } from '../../shared/format.ts';
import { type Packet, perSquareFoot, placeOf, wholeDollars } from '../../shared/packet.ts';
import { useRead } from '../data.ts';
import { nameOf, useHomes } from '../properties.ts';
import { isWorthProtesting } from '../tax-words.ts';
import { Problem } from '../ui/Field.tsx';
import { Page } from '../ui/Shell.tsx';
import './taxes.css';
import { t } from '../../shared/translate.ts';

function PrintButton() {
  return (
    <button type="button" className="button" onClick={() => window.print()}>{t`Print or save as PDF`}</button>
  );
}

export function PacketPage() {
  const { propertyId = '' } = useParams();
  const today = localDate(new Date());
  const { data: packet, error } = useRead('get_protest_packet', { propertyId, today });
  return (
    <Page title={t`Your packet`} back={{ to: `/taxes/${propertyId}`, label: t`The case` }}>
      <Problem error={error} />
      {packet && (
        <>
          <PacketNote isPractice={packet.isPractice} taxYear={packet.taxYear} />
          <PacketPaper packet={packet} />
        </>
      )}
    </Page>
  );
}

function PacketNote({ isPractice, taxYear }: { isPractice: boolean; taxYear: number }) {
  return (
    <div className="tax-summary no-print">
      <p>
        {isPractice
          ? t`This one is for practice. The ${taxYear} deadline has passed, so make a new one when your next notice comes.`
          : t`Read it, print it, and sign the first page. You send it, not ypuf.`}
      </p>
      <PrintButton />
    </div>
  );
}

/** Everything worth protesting in one go, each on its own pages. */
export function PacketsPage() {
  const [params] = useSearchParams();
  const clusterId = params.get('cluster');
  const today = localDate(new Date());
  const { data, error } = useRead('list_tax_cases', clusterId === null ? null : { clusterId, today });
  const worth = data?.properties.filter(isWorthProtesting) ?? [];
  const isOpen = worth.some(({ season }) => season?.isOpen);
  return (
    <Page title={t`Every packet`} back={{ to: `/taxes?${params}`, label: t`Property tax` }}>
      <Problem error={error} />
      {data && worth.length === 0 && <p className="nothing">{t`Nothing here is worth protesting.`}</p>}
      {worth.length > 0 && <PacketNote isPractice={!isOpen} taxYear={worth[0]?.season?.taxYear ?? 0} />}
      {worth.map(({ propertyId }) => (
        <OnePacket key={propertyId} propertyId={propertyId} today={today} />
      ))}
    </Page>
  );
}

function OnePacket({ propertyId, today }: { propertyId: string; today: string }) {
  const { data: packet, error } = useRead('get_protest_packet', { propertyId, today });
  const { homes } = useHomes();
  const home = homes?.find(({ id }) => id === propertyId);
  return (
    <>
      {home && (
        <h2 className="no-print packet-name">
          <Link to={`/taxes/${propertyId}`}>{nameOf(home)}</Link>
        </h2>
      )}
      <Problem error={error} />
      {packet && <PacketPaper packet={packet} />}
    </>
  );
}

function PacketPaper({ packet }: { packet: Packet }) {
  const { home, owners, sendTo, comparables } = packet;
  return (
    <article className="packet">
      <section>
        <h3>Notice of protest, tax year {packet.taxYear}</h3>
        <address>
          {sendTo.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </address>
        <dl className="facts">
          <PaperFact label="Property" value={placeOf(home)} />
          <PaperFact label="Account" value={home.account} />
          <PaperFact label="Owner" value={owners.join(', ')} />
          <PaperFact label="District’s value" value={wholeDollars(home.marketValue)} />
          <PaperFact label="My opinion of value" value={wholeDollars(packet.asking)} />
        </dl>
        {packet.reasons.map((reason) => (
          <p key={reason}>{reason}</p>
        ))}
        <div className="signature">
          {['Signature', 'Date', 'Phone or email', 'Mailing address'].map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
      </section>
      <section className="evidence">
        <h3>How I worked it out: {home.address}</h3>
        {packet.method.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        <table>
          <thead>
            <tr>
              <th scope="col">Property</th>
              <th scope="col">Account</th>
              <th scope="col">Sq ft</th>
              <th scope="col">Built</th>
              <th scope="col">Land</th>
              <th scope="col">Building</th>
              <th scope="col">Per sq ft</th>
              <th scope="col">Adjusted</th>
            </tr>
          </thead>
          <tbody>
            {comparables.map((other) => (
              <tr key={other.account}>
                <th scope="row">{other.address}</th>
                <td>{other.account}</td>
                <td>{other.livingArea.toLocaleString('en-US')}</td>
                <td>{other.yearBuilt}</td>
                <td>{wholeDollars(other.landValue)}</td>
                <td>{wholeDollars(other.buildingValue)}</td>
                <td>{perSquareFoot(other.buildingRate)}</td>
                <td>{wholeDollars(other.adjustedValue)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={7}>
                Median adjusted value
              </th>
              <td>{wholeDollars(packet.opinion)}</td>
            </tr>
            <tr>
              <th scope="row" colSpan={7}>
                District’s value of this property
              </th>
              <td>{wholeDollars(home.marketValue)}</td>
            </tr>
          </tfoot>
        </table>
      </section>
    </article>
  );
}

function PaperFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value || <span className="write-here" />}</dd>
    </div>
  );
}
