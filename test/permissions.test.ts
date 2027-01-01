import { beforeAll, describe, expect, it } from 'vitest';
import { operations } from '../src/server/operations/index.ts';
import type { Role } from '../src/shared/roles.ts';
import { buildFixture, CLUSTER_RULES } from './every-operation.ts';
import { asAgent, asPerson, createUser, errorCode, type TestUser } from './support.ts';
import { seedCounty } from './taxes/homes.ts';

const RANK: Record<Role, number> = { viewer: 1, manager: 2, admin: 3 };

const ACCOUNT_OPERATIONS = [
  'search',
  'get_account',
  'get_home',
  'put_off_needs',
  'get_report',
  'get_year',
  'get_weather',
  'set_report_email',
  'get_notifications',
  'turn_on_notifications',
  'turn_off_notifications',
  'create_cluster',
  'accept_invitation',
  'export_everything',
  'list_agents',
  'set_language',
  'create_agent_login',
  'disconnect_agent',
  'delete_account',
  'get_backup',
  'connect_backup',
  'run_backup',
  'disconnect_backup',
  'look_at_backup',
  'restore_backup',
  'list_files_to_come',
  'forget_files_to_come',
  'get_receipt_reading',
  'set_receipt_reading',
  'list_papers',
  'agree_to_papers',
  'look_up_address',
  'look_up_price',
  'set_price_sharing',
  'list_playbooks',
  'check_wording',
];
const PERSON_ONLY = [
  'accept_invitation',
  'add_own_paper',
  'agree_to_papers',
  'answer_offer',
  'answer_tax_question',
  'connect_backup',
  'create_agent_login',
  'decide_approval',
  'decide_drafts',
  'delete_account',
  'delete_files_for_good',
  'disconnect_agent',
  'disconnect_backup',
  'forget_files_to_come',
  'get_habits',
  'get_notifications',
  'get_receipt_reading',
  'list_deleted_files',
  'list_files_to_come',
  'look_at_backup',
  'look_up_rents',
  'put_back_files',
  'read_deleted_file',
  'read_label',
  'read_receipt',
  'read_signing_photo',
  'restore_backup',
  'save_own_paper',
  'set_house_rules',
  'set_message_rules',
  'set_price_sharing',
  'set_receipt_reading',
  'set_store_habit',
  'sign_paper',
  'take_back_answer',
  'take_back_bill',
  'turn_off_notifications',
  'turn_on_notifications',
  'undo_changes',
];

describe('permissions', () => {
  beforeAll(() => seedCounty());

  it('has a rule for every operation', () => {
    const listed = [...Object.keys(CLUSTER_RULES), ...ACCOUNT_OPERATIONS].sort();
    expect([...operations.keys()].sort()).toEqual(listed);
  });

  it('keeps identity, approval decisions, and where backups go away from agents', () => {
    const personOnly = [...operations.values()].filter((o) => o.access === 'person').map((o) => o.name);
    expect(personOnly.sort()).toEqual(PERSON_ONLY);
  });

  describe.each(Object.entries(CLUSTER_RULES))('%s', (name, rule) => {
    let outsider: TestUser;
    beforeAll(async () => {
      outsider = await createUser('Outsider');
    });

    it('looks nonexistent to someone outside the cluster', async () => {
      const fixture = await buildFixture(null);
      expect(await errorCode(asPerson(outsider)(name, rule.input(fixture)))).toBe('not_found');
    });

    it.each(['viewer', 'manager', 'admin'] as const)('applies the role rule to a %s', async (role) => {
      const user = await createUser('Member');
      const fixture = await buildFixture({ user, role });
      const code = await errorCode(asPerson(user)(name, rule.input(fixture)));
      expect(code).toBe(RANK[role] >= RANK[rule.role] ? 'no error' : 'forbidden');
    });

    it('gives an agent no more access than its person', async () => {
      const user = await createUser('Member');
      const fixture = await buildFixture({ user, role: 'viewer' });
      const code = await errorCode(asAgent(user)(name, rule.input(fixture)));
      const allowed = rule.role === 'viewer' && !PERSON_ONLY.includes(name);
      expect(code).toBe(allowed ? 'no error' : 'forbidden');
    });

    it('refuses changes from a read-only agent', async () => {
      const user = await createUser('Member');
      const fixture = await buildFixture({ user, role: 'admin' });
      const code = await errorCode(asAgent(user, { canWrite: false })(name, rule.input(fixture)));
      expect(code).toBe(operations.get(name)?.access === 'read' ? 'no error' : 'forbidden');
    });
  });
});
