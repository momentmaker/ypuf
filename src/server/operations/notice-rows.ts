import type { Notice } from '../../shared/notices.ts';
import type { Paper } from '../../shared/papers/paper.ts';

export type NoticeRow = Omit<Notice, 'paper' | 'files'> & { paperJson: string | null; filesJson: string };

/** A file that was deleted or moved somewhere else drops out, and comes back with it. */
export const SELECT_NOTICE = `
  SELECT n.id, n.lease_id AS leaseId, n.kind, n.title, n.paper_json AS paperJson, n.leave_by AS leaveBy,
         n.given_on AS givenOn, n.given_at AS givenAt, n.how, n.details, n.given_by AS givenBy,
         (SELECT json_group_array(json_object('id', f.id, 'name', f.name, 'contentType', f.content_type))
          FROM json_each(n.files_json) one JOIN files f ON f.id = one.value AND f.cluster_id = n.cluster_id AND f.lease_id = n.lease_id) AS filesJson
  FROM notices n`;

export const presentNotice = ({ paperJson, filesJson, ...row }: NoticeRow): Notice => ({
  ...row,
  paper: paperJson === null ? null : (JSON.parse(paperJson) as Paper),
  files: JSON.parse(filesJson) as Notice['files'],
});
