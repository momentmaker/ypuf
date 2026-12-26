import { z } from 'zod';
import { bookletFor } from '../../shared/lead.ts';
import {
  type Box,
  filledBoxes,
  knownFacts,
  MOST_BOXES,
  MOST_OWN_BYTES,
  MOST_OWN_PAPERS,
  marksFor,
  type OwnPaper,
  type OwnPaperDetail,
  type OwnQuestion,
  ownQuestions,
  PEOPLE_QUESTIONS,
  peopleOn,
  signaturePage,
} from '../../shared/own-papers.ts';
import type { PdfCheck } from '../../shared/papers/own-pdf.ts';
import { SIGNING_LIFETIME_DAYS } from '../../shared/signing.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { boxesInput } from '../own-boxes.ts';
import { expiryFrom } from '../signing.ts';
import { date, id, line } from './fields.ts';
import { fileIfAny } from './files.ts';
import { dayFor, findLease } from './leases.ts';
import { factsAbout } from './papers.ts';
import { sendOut, withEmails } from './sending.ts';
import { emails } from './signing.ts';
import { clusterOf } from './sql.ts';

interface OwnRow {
  id: string;
  clusterId: string;
  name: string;
  fileId: string | null;
  boxesJson: string;
  updatedAt: string;
}

const SELECT_OWN = `
  SELECT id, cluster_id AS clusterId, name, file_id AS fileId, boxes_json AS boxesJson, updated_at AS updatedAt
  FROM own_papers`;

async function findOwn(ctx: ClusterContext, ownPaperId: string): Promise<OwnRow> {
  const row = await ctx.db
    .prepare(`${SELECT_OWN} WHERE id = ? AND cluster_id = ?`)
    .bind(ownPaperId, ctx.clusterId)
    .first<OwnRow>();
  if (!row) throw notFound('paper');
  return row;
}

const boxesOf = ({ boxesJson }: OwnRow): Box[] => JSON.parse(boxesJson) as Box[];

const about = {
  leaseId: id.optional(),
  propertyId: id.optional(),
  unitId: id.optional(),
};

/** One for each box at most. The id of a question has the words that the owner gave it. */
const ownAnswers = z
  .record(z.string().max(120), z.string().max(4000))
  .refine((all) => Object.keys(all).length <= MOST_BOXES + PEOPLE_QUESTIONS.length, 'Too many answers');

const ownInput = z.strictObject({
  clusterId: id,
  ownPaperId: id,
  ...about,
  answers: ownAnswers
    .optional()
    .describe(
      'By the id of each question. tenants and landlords are names, one on each line. A tick is "yes"',
    ),
  emails,
});

export type SendOwnInput = z.infer<typeof ownInput>;

/** The paper with these answers, as it would go out now. */
export async function writeOwn(
  ctx: ClusterContext,
  { ownPaperId, answers: typed = {}, emails: _, clusterId: __, ...where }: SendOwnInput,
) {
  const own = await findOwn(ctx, ownPaperId);
  const facts = await factsAbout(ctx, null, where, dayFor(ctx, undefined));
  const people = peopleOn(facts, typed);
  const boxes = boxesOf(own);
  const marks = marksFor(boxes, people);
  const filled = filledBoxes(boxes, knownFacts(facts, people), typed);
  return { own, facts, people, marks, filled, content: signaturePage(own.name, people, marks) };
}

async function bytesOf(ctx: ClusterContext, fileId: string | null): Promise<Uint8Array> {
  const file = fileId === null ? null : await ctx.files.get(fileId);
  if (!file) throw new AppError('conflict', 'The PDF of this paper isn’t back from the backup yet.');
  return new Uint8Array(await file.arrayBuffer());
}

export const ownPaperOperations = [
  clusterRead({
    name: 'list_own_papers',
    description:
      'List the owner’s own PDFs, such as a lease from their lawyer. ypuf can fill them in and send them out to sign.',
    input: z.strictObject({ clusterId: id }),
    role: 'viewer',
    findCluster: async (_, input) => input.clusterId,
    async read(ctx): Promise<OwnPaper[]> {
      const { results } = await ctx.db
        .prepare(`${SELECT_OWN} WHERE cluster_id = ? ORDER BY name COLLATE NOCASE, id`)
        .bind(ctx.clusterId)
        .all<OwnRow>();
      return results.map(({ boxesJson, ...row }) => ({
        ...row,
        boxCount: (JSON.parse(boxesJson) as Box[]).length,
      }));
    },
  }),

  clusterRead({
    name: 'get_own_paper',
    description:
      'See what one of the owner’s own PDFs asks for. With a lease or a rental, also what ypuf knows. read_file has the PDF itself, by its fileId.',
    input: z.strictObject({ ownPaperId: id, ...about, today: date.optional() }),
    role: 'viewer',
    findCluster: (db, input) => clusterOf(db, 'own_papers', input.ownPaperId),
    async read(ctx, { ownPaperId, today, ...where }): Promise<OwnPaperDetail & { questions: OwnQuestion[] }> {
      const { boxesJson: _, ...own } = await findOwn(ctx, ownPaperId);
      const boxes = boxesOf({ boxesJson: _, ...own });
      const facts = await factsAbout(ctx, null, where, dayFor(ctx, today));
      return { ...own, boxes, facts, questions: ownQuestions(boxes, knownFacts(facts, peopleOn(facts, {}))) };
    },
  }),

  clusterChange({
    name: 'add_own_paper',
    description: 'Make a PDF that was just uploaded one of the owner’s own papers.',
    input: z.strictObject({
      clusterId: id,
      fileId: id,
      name: line(100).describe(
        'With “lease” in it when it is one, because some leases need more to go along',
      ),
    }),
    role: 'manager',
    findCluster: async (_, input) => input.clusterId,
    access: 'person',
    async change(ctx, { fileId, name }) {
      const file = await fileIfAny(ctx, fileId);
      if (!file) throw notFound('file');
      if (file.contentType !== 'application/pdf') {
        throw new AppError('invalid_input', 'This isn’t a PDF. Save it as one first.');
      }
      if (file.sizeBytes > MOST_OWN_BYTES) {
        throw new AppError(
          'invalid_input',
          `This PDF is over ${MOST_OWN_BYTES / 1024 ** 2} MB. Make it smaller first.`,
        );
      }
      const bytes = await bytesOf(ctx, fileId);
      const { pages, isLocked }: PdfCheck = await ctx.ownPdf.check(bytes);
      // Fills in nothing, to find out now whether everything that is on it can stay.
      await ctx.ownPdf.fill(bytes, []);
      const ownPaperId = crypto.randomUUID();
      const now = ctx.now.toISOString();
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO own_papers (id, cluster_id, name, file_id, boxes_json, created_at, updated_at)
               SELECT ?1, cluster_id, ?2, id, '[]', ?3, ?3 FROM files
               WHERE id = ?4 AND cluster_id = ?5 AND property_id IS NULL AND expense_id IS NULL
                 AND NOT EXISTS (SELECT 1 FROM own_papers WHERE file_id = ?4)
                 AND (SELECT count(*) FROM own_papers WHERE cluster_id = ?5) < ${MOST_OWN_PAPERS}`,
            )
            .bind(ownPaperId, name, now, fileId, ctx.clusterId),
        ],
        refused: new AppError(
          'limit_reached',
          `There’s room for ${MOST_OWN_PAPERS} papers of your own. Delete one that you don’t use anymore.`,
        ),
        summary: `Add the paper “${name}”`,
        targetId: ownPaperId,
        result: { id: ownPaperId, pages, isLocked },
      };
    },
  }),

  clusterChange({
    name: 'save_own_paper',
    description: 'Rename one of the owner’s own papers, or change what goes where on it.',
    input: z.strictObject({ ownPaperId: id, name: line(100).optional(), boxes: boxesInput.optional() }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'own_papers', input.ownPaperId),
    access: 'person',
    async change(ctx, { ownPaperId, name, boxes }) {
      const before = await findOwn(ctx, ownPaperId);
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE own_papers SET name = COALESCE(?1, name), boxes_json = COALESCE(?2, boxes_json), updated_at = ?3
               WHERE id = ?4 AND cluster_id = ?5`,
            )
            .bind(
              name ?? null,
              boxes ? JSON.stringify(boxes) : null,
              ctx.now.toISOString(),
              ownPaperId,
              ctx.clusterId,
            ),
        ],
        refused: notFound('paper'),
        // Boxes are saved every time one moves, which is not worth a line in the log.
        summary: name === undefined ? null : `Rename the paper “${before.name}” to “${name}”`,
        targetId: ownPaperId,
        result: { id: ownPaperId },
      };
    },
  }),

  clusterChange({
    name: 'delete_own_paper',
    description: 'Delete one of the owner’s own PDFs. What went out to be signed stays.',
    input: z.strictObject({ ownPaperId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'own_papers', input.ownPaperId),
    access: 'approval',
    async change(ctx, { ownPaperId }) {
      const { name, fileId } = await findOwn(ctx, ownPaperId);
      return {
        statements: [
          ctx.db
            .prepare('DELETE FROM own_papers WHERE id = ? AND cluster_id = ?')
            .bind(ownPaperId, ctx.clusterId),
          ctx.db.prepare('DELETE FROM files WHERE id = ? AND cluster_id = ?').bind(fileId, ctx.clusterId),
        ],
        refused: notFound('paper'),
        summary: `Delete the paper “${name}”`,
        targetId: ownPaperId,
        result: { id: ownPaperId },
      };
    },
  }),

  clusterChange({
    name: 'send_own_paper',
    description:
      'Send one of the owner’s own PDFs out to be signed. ypuf fills it in with what it knows and your answers to the questions of get_own_paper. Each tenant gets a link by email, and the landlord signs last.',
    input: ownInput,
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'own_papers', input.ownPaperId),
    access: 'approval',
    async change(ctx, input) {
      const { own, facts, people, marks, filled, content } = await writeOwn(ctx, input);
      const lease = input.leaseId === undefined ? null : await findLease(ctx, input.leaseId);
      const propertyId = lease?.propertyId ?? input.propertyId;
      if (propertyId === undefined) {
        throw new AppError('invalid_input', 'Pick the rental that it’s for first.');
      }
      if (people.tenants.length === 0) {
        throw new AppError('invalid_input', 'Say who the tenants are, because they sign it.');
      }
      if (people.landlords.length === 0) {
        throw new AppError('invalid_input', 'Say who the landlord is, because they sign last.');
      }
      const signers = withEmails(
        [
          ...people.tenants.map((name) => ({ name, role: 'Tenant' as const })),
          ...people.landlords.map((name) => ({ name, role: 'Landlord' as const })),
        ],
        input.emails,
      );
      // Finds out now whether the last page can show all of it, because afterwards it would be too late.
      await ctx.drawPaper(
        {
          title: own.name,
          blocks: [facts.address, ...signers.map(({ name }) => name)].map((text) => ({ kind: 'text', text })),
        },
        [],
      );
      return sendOut(ctx, {
        operation: 'send_own_paper',
        paper: 'own',
        content,
        signers,
        propertyId,
        leaseId: lease?.id ?? null,
        terms: null,
        expiresAt: expiryFrom(ctx.now, SIGNING_LIFETIME_DAYS),
        booklet: bookletFor({ paper: 'own', title: own.name }, facts),
        own: { bytes: await ctx.ownPdf.fill(await bytesOf(ctx, own.fileId), filled), marks },
      });
    },
  }),
];
