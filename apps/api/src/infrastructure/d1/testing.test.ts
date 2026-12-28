import type { D1Database } from "@cloudflare/workers-types";
import { expect, test, type TestContext } from "vitest";
import { createWorkerdBindings } from "@/infrastructure/cloudflare/testing.ts";
import { createTestBindings } from "./testing.ts";

// The in-memory bindings stand in for D1 and R2 in the API tests, so every
// expectation here must hold for both. Correct the stand-in, not the test,
// when they differ.
type Create = (
  t: TestContext,
) => Promise<Awaited<ReturnType<typeof createTestBindings>>>;
const implementations: { name: string; create: Create }[] = [
  { name: "in memory", create: createTestBindings },
  { name: "workerd", create: createWorkerdBindings },
];

async function tables(t: TestContext, create: Create) {
  const { DB } = await create(t);
  await DB.batch(
    [
      "CREATE TABLE parents (id INTEGER PRIMARY KEY, name TEXT UNIQUE)",
      "CREATE TABLE children (parent_id INTEGER REFERENCES parents(id) ON DELETE CASCADE)",
      "CREATE TABLE renames (name TEXT)",
      "CREATE TRIGGER on_rename AFTER UPDATE ON parents BEGIN INSERT INTO renames VALUES (new.name); END",
      "INSERT INTO parents VALUES (1, 'a'), (2, 'b')",
      "INSERT INTO children VALUES (1), (1)",
    ].map((sql) => DB.prepare(sql)),
  );
  return DB;
}

const count = (db: D1Database, table: string) =>
  db.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>("n");

test.for(implementations)(
  "$name: applies the same schema",
  async ({ create }, t) => {
    const read = async (db: D1Database) =>
      (
        await db
          .prepare(
            "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type, name",
          )
          .all()
      ).results;
    const { DB } = await create(t);
    const { DB: reference } = await createTestBindings(t);
    const schema = await read(DB);
    expect(schema.length).toBeGreaterThan(0);
    expect(schema).toEqual(await read(reference));
  },
);

test.for(implementations)(
  "$name: counts the rows changed by a statement, its triggers and cascades",
  async ({ create }, t) => {
    const db = await tables(t, create);
    const changes = async (sql: string) =>
      (await db.prepare(sql).run()).meta.changes;
    expect(await changes("UPDATE parents SET name = 'c' WHERE id = 9")).toBe(0);
    expect(await changes("INSERT OR IGNORE INTO parents VALUES (1, 'x')")).toBe(
      0,
    );
    expect(await changes("UPDATE parents SET name = name || '2'")).toBe(4);
    expect(await changes("DELETE FROM parents WHERE id = 1")).toBe(3);
    expect(await changes("SELECT * FROM parents")).toBe(0);
    const returning = await db
      .prepare("INSERT INTO parents VALUES (3, 'd') RETURNING id, name")
      .all();
    expect(returning.results).toEqual([{ id: 3, name: "d" }]);
    expect(returning.meta).toMatchObject({ changes: 1, last_row_id: 3 });
  },
);

test.for(implementations)(
  "$name: rolls back the whole batch when one statement fails",
  async ({ create }, t) => {
    const db = await tables(t, create);
    await expect(
      db.batch([
        db.prepare("INSERT INTO parents VALUES (3, 'c')"),
        db.prepare("INSERT INTO parents VALUES (4, 'a')"),
      ]),
    ).rejects.toThrow(
      "D1_ERROR: UNIQUE constraint failed: parents.name: SQLITE_CONSTRAINT",
    );
    expect(await count(db, "parents")).toBe(2);
    const results = await db.batch<{ id: number }>([
      db.prepare("INSERT INTO parents VALUES (3, 'c')"),
      db.prepare("SELECT id FROM parents ORDER BY id"),
    ]);
    expect(results[1]?.results).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    await expect(db.batch([])).rejects.toThrow("No SQL statements detected");
  },
);

test.for(implementations)(
  "$name: enforces foreign keys and rejects invalid SQL",
  async ({ create }, t) => {
    const db = await tables(t, create);
    await expect(
      db.prepare("INSERT INTO children VALUES (9)").run(),
    ).rejects.toThrow("D1_ERROR: FOREIGN KEY constraint failed");
    await expect(db.prepare("SELECT * FROM missing").all()).rejects.toThrow(
      "D1_ERROR: no such table: missing",
    );
    // Nothing may follow the statement, not even a comment.
    await expect(db.prepare("SELECT 1 AS a; -- note").first()).rejects.toThrow(
      "D1_ERROR",
    );
    expect(await db.prepare("-- note\nSELECT 1 AS a").first("a")).toBe(1);
  },
);

test.for(implementations)(
  "$name: rejects transaction statements and keeps the batch atomic",
  async ({ create }, t) => {
    const db = await tables(t, create);
    for (const sql of [
      "BEGIN",
      "COMMIT",
      "END",
      "end transaction",
      "ROLLBACK",
      "SAVEPOINT s",
      "RELEASE s",
      "/* note */ COMMIT",
      "-- note\nEND",
      "; COMMIT",
    ]) {
      await expect(
        db.batch([
          db.prepare("INSERT INTO parents VALUES (3, 'c')"),
          db.prepare(sql),
          db.prepare("INSERT INTO parents VALUES (4, 'a')"),
        ]),
        sql,
      ).rejects.toThrow("D1_ERROR");
      expect(await count(db, "parents"), sql).toBe(2);
    }
    expect(
      await db.prepare("SELECT CASE WHEN 1 THEN 'commit' END AS a").first("a"),
    ).toBe("commit");
  },
);

test.for(implementations)(
  "$name: executes one statement per line",
  async ({ create }, t) => {
    const db = await tables(t, create);
    expect(
      await db.exec(
        "INSERT INTO parents VALUES (3, 'c')\nINSERT INTO parents VALUES (4, 'd');",
      ),
    ).toMatchObject({ count: 2 });
    expect(await count(db, "parents")).toBe(4);
    for (const sql of ["BEGIN", "END", "SAVEPOINT s"])
      await expect(db.exec(sql), sql).rejects.toThrow(
        `D1_EXEC_ERROR: Error in line 1: ${sql}: `,
      );
  },
);

test.for(implementations)(
  "$name: converts bound values and results",
  async ({ create }, t) => {
    const { DB } = await create(t);
    expect(
      await DB.prepare(
        "SELECT ?1 AS yes, ?2 AS blob, ?3 AS empty, ?4 AS text, typeof(?5) AS number, ?5 / 2 AS half",
      )
        .bind(true, new Uint8Array([1, 2]), null, "あ", 3)
        .first(),
    ).toEqual({
      yes: 1,
      blob: [1, 2],
      empty: null,
      text: "あ",
      number: "real",
      half: 1.5,
    });
    for (const value of [undefined, {}, new Date(0), 1n])
      await expect(
        (async () => DB.prepare("SELECT ?").bind(value).first())(),
      ).rejects.toThrow("D1_TYPE_ERROR");
  },
);

test.for(implementations)(
  "$name: rejects a wrong number of bindings",
  async ({ create }, t) => {
    const { DB } = await create(t);
    const select = DB.prepare("SELECT ? AS a, ? AS b");
    for (const statement of [select, select.bind(1), select.bind(1, 2, 3)])
      await expect(statement.first()).rejects.toThrow("D1_ERROR");
    const among = (size: number) =>
      DB.prepare(`SELECT 1 AS n WHERE 1 IN (${Array(size).fill("?")})`)
        .bind(...Array(size).fill(1))
        .first("n");
    expect(await among(100)).toBe(1);
    await expect(among(101)).rejects.toThrow("too many SQL variables");
  },
);

test.for(implementations)(
  "$name: reads single columns and raw rows",
  async ({ create }, t) => {
    const { DB } = await create(t);
    const row = DB.prepare("SELECT 1 AS a, 2 AS b");
    expect(await row.first("b")).toBe(2);
    await expect(row.first("c")).rejects.toThrow("D1_COLUMN_NOTFOUND");
    expect(await DB.prepare("SELECT 1 AS a WHERE 0").first("a")).toBeNull();
    expect(await row.raw()).toEqual([[1, 2]]);
    expect(await row.raw({ columnNames: true })).toEqual([
      ["a", "b"],
      [1, 2],
    ]);
  },
);

test.for(implementations)(
  "$name: stores, replaces and deletes artifacts",
  async ({ create }, t) => {
    const { RUN_ARTIFACTS } = await create(t);
    expect(await RUN_ARTIFACTS.get("key")).toBeNull();
    await RUN_ARTIFACTS.put("key", "old");
    await RUN_ARTIFACTS.put("key", "新しい");
    const object = await RUN_ARTIFACTS.get("key");
    expect(await object?.text()).toBe("新しい");
    await expect(object?.text()).rejects.toThrow(TypeError);
    const { body } = (await RUN_ARTIFACTS.get("key")) ?? {};
    expect(await new Response(body as BodyInit).text()).toBe("新しい");
    await RUN_ARTIFACTS.delete("key");
    await RUN_ARTIFACTS.delete("key");
    expect(await RUN_ARTIFACTS.get("key")).toBeNull();
  },
);

test.for(implementations)(
  "$name: keeps bytes and metadata, and lists artifacts in pages",
  async ({ create }, t) => {
    const { RUN_ARTIFACTS } = await create(t);
    const bytes = new Uint8Array([0, 255, 128]);
    await RUN_ARTIFACTS.put("images/b", bytes, {
      httpMetadata: { contentType: "image/png" },
      customMetadata: { runId: "run" },
    });
    await RUN_ARTIFACTS.put("images/a", "あ");
    await RUN_ARTIFACTS.put("other", "x");
    const image = await RUN_ARTIFACTS.get("images/b");
    expect(image).toMatchObject({
      size: 3,
      httpMetadata: { contentType: "image/png" },
    });
    expect(
      new Uint8Array(await new Response(image?.body as BodyInit).arrayBuffer()),
    ).toEqual(bytes);

    expect((await RUN_ARTIFACTS.list()).objects).toHaveLength(3);
    const first = await RUN_ARTIFACTS.list({ prefix: "images/", limit: 1 });
    expect(first).toMatchObject({
      objects: [{ key: "images/a", size: 3, uploaded: expect.any(Date) }],
      truncated: true,
    });
    const last = await RUN_ARTIFACTS.list({
      prefix: "images/",
      cursor: first.cursor,
      include: ["customMetadata"],
    });
    expect(last).toMatchObject({
      objects: [{ key: "images/b", customMetadata: { runId: "run" } }],
      truncated: false,
    });
  },
);
