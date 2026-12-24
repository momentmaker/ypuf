import type { Role } from '../shared/roles.ts';
import type { Settings } from './settings.ts';

export interface Actor {
  userId: string;
  /** Set when an AI agent is acting for this person. */
  agentName: string | null;
  canWrite: boolean;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface AccountContext {
  db: D1Database;
  files: R2Bucket;
  settings: Settings;
  actor: Actor;
  now: Date;
  sendEmail: (message: EmailMessage) => Promise<void>;
}

export interface ClusterContext extends AccountContext {
  clusterId: string;
  role: Role;
}
