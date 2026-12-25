import type { Paper, PaperFacts, PaperId, Question, Tip } from './paper.ts';

export interface PaperShelf {
  /** The day somebody read what the papers are and aren't. Null until they say so. */
  agreedOn: string | null;
  notice: string;
  papers: { id: PaperId; title: string; about: string }[];
}

export interface WrittenPaper {
  facts: PaperFacts;
  questions: Question[];
  problems: string[];
  tips: Tip[];
  paper: Paper;
  notice: string;
}
