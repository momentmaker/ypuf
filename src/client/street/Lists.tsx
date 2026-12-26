import { Link } from 'react-router';
import { asDone, dayName, dayOf, timeOfDay } from '../../shared/format.ts';
import type { AskedBill, Home } from '../../shared/home.ts';
import { mailLines, needPath, needWords } from '../../shared/need-words.ts';
import type { AskedAt } from '../../shared/questions.ts';
import { t } from '../../shared/translate.ts';
import { nameOf } from '../properties.ts';
import { Sheet } from '../ui/Sheet.tsx';

interface ListProps {
  today: string;
  isOpen: boolean;
  onClose: () => void;
}

interface WaitingListProps extends ListProps {
  waiting: AskedAt[];
  /** Bills that cover all properties. */
  bills: AskedBill[];
  /** Only when the owner put it off. */
  mailbox: Home['mailbox'] | null;
}

/** What ypuf holds back, and the day it brings each one up. */
export function WaitingList({ waiting, bills, mailbox, ...list }: WaitingListProps) {
  // Never more than a year away, so the year says nothing.
  const comesUp = (day: string | null) => day && t`Comes up ${dayName(day, day)}`;
  return (
    <Sheet title={t`These can wait`} isOpen={list.isOpen} onClose={list.onClose}>
      <ul className="rows">
        {waiting.map(({ need, home }) => {
          const { what, when } = needWords(need, list.today);
          return (
            <li className="row" key={need.id}>
              <span className="grow">
                <Link className="name" to={needPath(need, home.id)}>
                  {what}
                </Link>
                <span className="soft">{[nameOf(home), when].filter(Boolean).join(', ')}</span>
              </span>
              <span className="soft">{comesUp(need.waitsUntil)}</span>
            </li>
          );
        })}
        {bills.map((bill) => {
          const { what, when } = needWords(bill, list.today);
          return (
            <li className="row" key={bill.id}>
              <span className="grow">
                <Link className="name" to="/mailbox">
                  {what}
                </Link>
                <span className="soft">{[t`All properties`, when].join(', ')}</span>
              </span>
              <span className="soft">{comesUp(bill.waitsUntil)}</span>
            </li>
          );
        })}
        {mailbox && (
          <li className="row">
            <span className="grow">
              <Link className="name" to="/mailbox">{t`Mailbox`}</Link>
              <span className="soft">{mailLines(mailbox).join(', ')}</span>
            </span>
            <span className="soft">{comesUp(mailbox.waitsUntil)}</span>
          </li>
        )}
      </ul>
    </Sheet>
  );
}

/** What happened without the owner, in the words of the change log. */
export function HandledList({ handled, ...list }: ListProps & { handled: Home['handled'] }) {
  return (
    <Sheet title={t`Since yesterday`} isOpen={list.isOpen} onClose={list.onClose}>
      <ul className="rows">
        {handled.map(({ id, summary, agent, at }) => (
          <li className="row" key={id}>
            <span className="grow">
              <span className="name">{asDone(summary)}</span>
              <span className="soft">{agent}</span>
            </span>
            <span className="soft">
              {dayOf(at) === list.today ? timeOfDay(at) : dayName(dayOf(at), list.today)}
            </span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
