import { type Playbook, parsePlaybook } from '../shared/playbook.ts';

const files = import.meta.glob<string>('/playbooks/*.md', { query: '?raw', import: 'default', eager: true });

/** The one to use when nobody chose. */
export const USUAL_PLAYBOOK = 'zillow';

/** Every file in the playbooks folder, by its name. A file that doesn't follow the format stops the build's tests. */
export const playbooks: ReadonlyMap<string, Playbook> = new Map(
  Object.entries(files).map(([path, markdown]) => {
    const id = path.slice('/playbooks/'.length, -'.md'.length);
    return [id, parsePlaybook(id, markdown)];
  }),
);
