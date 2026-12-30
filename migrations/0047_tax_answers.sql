-- What the owner said is fine before the year goes to a tax preparer, such as "there was no bill in March". The
-- question is the id from src/shared/year-end.ts. It holds what the question says, so a new fact asks again.
CREATE TABLE tax_answers (
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  question TEXT NOT NULL,
  answered_at TEXT NOT NULL,
  PRIMARY KEY (cluster_id, year, question)
);
