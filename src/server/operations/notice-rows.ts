import { isSettled, type Notice } from '../../shared/notices.ts';
import type { Paper } from '../../shared/papers/paper.ts';

export type NoticeRow = Omit<Notice, 'paper' | 'files' | 'isOver'> & {
  paperJson: string | null;
  filesJson: string;
  openDays: number | null;
  wasRenewed: number;
};

/** For a row `n` of notices: whether the owner renewed the lease after noting it. */
export const WAS_RENEWED = `EXISTS (
  SELECT 1 FROM leases WHERE renews_id = n.lease_id AND created_at >= n.created_at)`;

/** A file that was deleted or moved somewhere else drops out, and comes back with it. */
export const SELECT_NOTICE = `
  SELECT n.id, n.lease_id AS leaseId, n.kind, n.title, n.paper_json AS paperJson, n.leave_by AS leaveBy,
         n.open_days AS openDays, n.given_on AS givenOn, n.given_at AS givenAt, n.how, n.details, n.given_by AS givenBy,
         (SELECT json_group_array(json_object('id', f.id, 'name', f.name, 'contentType', f.content_type))
          FROM json_each(n.files_json) one
          JOIN files f ON f.id = one.value AND f.cluster_id = n.cluster_id AND f.lease_id = n.lease_id) AS filesJson,
         ${WAS_RENEWED} AS wasRenewed
  FROM notices n`;

/** Whether it still counts, given the oldest rent that is open over all of their leases. */
export const isNoticeOver = (
  notice: Pick<NoticeRow, 'kind' | 'givenOn' | 'wasRenewed'>,
  unpaidSince: string | null,
): boolean => notice.wasRenewed === 1 || isSettled(notice, unpaidSince);

export function presentNotice(row: NoticeRow, unpaidSince: string | null): Notice {
  const { paperJson, filesJson, openDays: _openDays, wasRenewed: _wasRenewed, ...rest } = row;
  return {
    ...rest,
    paper: paperJson === null ? null : (JSON.parse(paperJson) as Paper),
    files: JSON.parse(filesJson) as Notice['files'],
    isOver: isNoticeOver(row, unpaidSince),
  };
}
