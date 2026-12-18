import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { previewSeed } from "./seed.mjs";

test("seeds existing GitHub reviewers once and preserves shared data", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const migrations = new URL("../../apps/api/migrations/", import.meta.url);
  for (const file of readdirSync(migrations).sort()) {
    if (file.endsWith(".sql"))
      db.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
  db.exec(previewSeed);
  db.exec(`
    INSERT INTO users VALUES ('a','A','a@example.test',1,NULL,1,1), ('b','B','b@example.test',1,NULL,1,1);
    INSERT INTO auth_accounts (id,user_id,provider_id,account_id,created_at,updated_at)
    VALUES ('1','a','github','123',1,1), ('2','b','other','456',1,1);
    INSERT INTO sessions (id,owner_id,title,created_at) VALUES ('manual','a','Other PR',1);
  `);
  db.exec(previewSeed);
  assert.equal(db.prepare("SELECT owner_id FROM projects").get().owner_id, "a");
  db.exec(
    "UPDATE projects SET name = 'Edited'; UPDATE auth_accounts SET provider_id = 'github' WHERE id = '2'",
  );
  db.exec(previewSeed);
  db.exec(previewSeed);
  assert.deepEqual(
    db
      .prepare(`
    SELECT p.name, s.owner_id, r.status, json_extract(rt.config,'$.enabled') enabled, count(m.id) messages
    FROM projects p JOIN sessions s ON s.project_id=p.id AND s.owner_id=p.owner_id
    JOIN routines rt ON rt.project_id=p.id JOIN runs r ON r.session_id=s.id
    JOIN session_messages m ON m.session_id=s.id GROUP BY s.id ORDER BY s.owner_id
  `)
      .all()
      .map((row) => ({ ...row })),
    [
      {
        name: "Edited",
        owner_id: "a",
        status: "succeeded",
        enabled: 0,
        messages: 2,
      },
      {
        name: "Preview project",
        owner_id: "b",
        status: "succeeded",
        enabled: 0,
        messages: 2,
      },
    ],
  );
  assert.equal(
    db.prepare("SELECT title FROM sessions WHERE id='manual'").get().title,
    "Other PR",
  );
});
