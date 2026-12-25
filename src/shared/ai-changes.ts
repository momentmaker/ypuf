/** How long a person can take back what their AI did. */
export const UNDO_DAYS = 90;

export interface AiChange {
  id: string;
  agent: string;
  /** Null when they left. */
  person: string | null;
  summary: string;
  createdAt: string;
  /** Null for what can't be taken back, such as a message that went out. */
  undo: 'possible' | 'done' | null;
}

export interface Undone {
  undone: number;
  /** What stayed, and why. */
  kept: { id: string; summary: string; why: string }[];
}
