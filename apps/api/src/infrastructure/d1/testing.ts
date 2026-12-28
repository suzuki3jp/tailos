/**
 * In-process stand-ins for D1 and R2, so that API tests run the real SQL and
 * migrations without starting workerd. testing.test.ts runs the same cases
 * against Miniflare: extend both when a test needs more of the D1 behavior.
 */
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { D1Database } from "@cloudflare/workers-types";
import type { TestContext } from "vitest";
import type { RunArtifactsBucket } from "@/bindings.ts";

const directory = new URL("../../../migrations/", import.meta.url);
const migrations = readdirSync(directory)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => ({
    file,
    statements: readFileSync(new URL(file, directory), "utf8").split(
      "--> statement-breakpoint",
    ),
  }));

export type MigrationOptions = {
  migrationsThrough?: string;
  beforeMigration?: (db: D1Database, file: string) => Promise<void>;
};

export async function applyMigrations(
  db: D1Database,
  options: MigrationOptions = {},
): Promise<void> {
  for (const { file, statements } of migrations) {
    if (options.migrationsThrough && file > options.migrationsThrough) break;
    await options.beforeMigration?.(db, file);
    await db.batch(statements.map((statement) => db.prepare(statement)));
  }
}

const maxBindings = 100;

function d1Error(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (message.startsWith("D1_")) return error as Error;
  const code = message.includes("constraint failed")
    ? "SQLITE_CONSTRAINT"
    : "SQLITE_ERROR";
  return new Error(`D1_ERROR: ${message}: ${code}`, { cause: error });
}

function toSqlite(value: unknown): SQLInputValue {
  if (value === null || typeof value === "number" || typeof value === "string")
    return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value))
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  throw new Error(
    `D1_TYPE_ERROR: Type '${typeof value}' not supported for value '${String(value)}'`,
  );
}

function fromSqlite(value: unknown): unknown {
  return value instanceof Uint8Array ? [...value] : value;
}

class MemoryStatement {
  readonly #db: DatabaseSync;
  readonly #sql: string;
  readonly #values: SQLInputValue[];

  constructor(db: DatabaseSync, sql: string, values: SQLInputValue[] = []) {
    this.#db = db;
    this.#sql = sql;
    this.#values = values;
  }

  bind(...values: unknown[]) {
    return new MemoryStatement(this.#db, this.#sql, values.map(toSqlite));
  }

  /** Reports what node:sqlite would accept silently and D1 would not. */
  #prepare() {
    if (this.#controlsTransaction())
      throw new Error("D1_ERROR: Use batch() instead of SQL transactions.");
    const statement = this.#db.prepare(this.#sql);
    if (this.#sql.trim().length > statement.sourceSQL.trim().length)
      throw new Error("D1_ERROR: Prepare one statement at a time in tests.");
    if (this.#values.length > maxBindings)
      throw new Error("D1_ERROR: too many SQL variables: SQLITE_ERROR");
    if (this.#sql.includes("?") && this.#acceptsAnotherBinding())
      throw new Error(
        "D1_ERROR: Wrong number of parameter bindings for SQL query.",
      );
    return statement;
  }

  /** Asks SQLite, since comments can precede the keyword and triggers use it. */
  #controlsTransaction() {
    if (!/\b(?:begin|commit|end|rollback|savepoint|release)\b/i.test(this.#sql))
      return false;
    return this.#db
      .prepare(`EXPLAIN ${this.#sql}`)
      .all()
      .some(({ opcode }) => opcode === "AutoCommit" || opcode === "Savepoint");
  }

  /** node:sqlite binds NULL to missing parameters. EXPLAIN runs nothing. */
  #acceptsAnotherBinding() {
    const explain = this.#db.prepare(`EXPLAIN ${this.#sql}`);
    try {
      explain.all(...this.#values, null);
      return true;
    } catch {
      return false;
    }
  }

  execute() {
    try {
      const statement = this.#prepare();
      const before = this.#totals().changes;
      const results = statement
        .all(...this.#values)
        .map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([key, value]) => [key, fromSqlite(value)]),
          ),
        );
      const { changes, rowId } = this.#totals();
      return {
        success: true,
        results,
        // Like D1, changes include the rows written by triggers and cascades.
        meta: { changes: changes - before, last_row_id: rowId, duration: 0 },
      };
    } catch (error) {
      throw d1Error(error);
    }
  }

  #totals() {
    return this.#db
      .prepare(
        "SELECT total_changes() AS changes, last_insert_rowid() AS rowId",
      )
      .get() as { changes: number; rowId: number };
  }

  async all() {
    return this.execute();
  }

  async run() {
    return this.execute();
  }

  async first(column?: string) {
    const row = this.execute().results[0];
    if (!row) return null;
    if (column === undefined) return row;
    if (!(column in row))
      throw new Error(`D1_COLUMN_NOTFOUND: Column not found (${column})`);
    return row[column];
  }

  async raw(options?: { columnNames?: boolean }) {
    try {
      const statement = this.#prepare();
      const names = statement.columns().map(({ name }) => name);
      statement.setReturnArrays(true);
      const rows = (
        statement.all(...this.#values) as unknown as unknown[][]
      ).map((row) => row.map(fromSqlite));
      return options?.columnNames ? [names, ...rows] : rows;
    } catch (error) {
      throw d1Error(error);
    }
  }
}

function memoryD1(db: DatabaseSync): D1Database {
  const d1 = {
    prepare: (sql: string) => new MemoryStatement(db, sql),
    async batch(statements: MemoryStatement[]) {
      if (statements.length === 0)
        throw new Error("D1_ERROR: No SQL statements detected.");
      db.exec("BEGIN");
      try {
        const results = statements.map((statement) => statement.execute());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        if (db.isTransaction) db.exec("ROLLBACK");
        throw d1Error(error);
      }
    },
    async exec(sql: string) {
      // Like D1, each line is a statement.
      const lines = sql.trim().split("\n");
      for (const [index, line] of lines.entries())
        try {
          new MemoryStatement(db, line).execute();
        } catch (error) {
          throw new Error(
            `D1_EXEC_ERROR: Error in line ${index + 1}: ${line}: ${(error as Error).message}`,
            { cause: error },
          );
        }
      return { count: lines.length, duration: 0 };
    },
  };
  return d1 as unknown as D1Database;
}

type TestBucket = Required<
  Pick<RunArtifactsBucket, "get" | "put" | "delete">
> & {
  list(options?: {
    prefix?: string;
    limit?: number;
    cursor?: string;
    include?: ("customMetadata" | "httpMetadata")[];
  }): Promise<{
    objects: {
      key: string;
      size: number;
      uploaded: Date;
      customMetadata?: Record<string, string>;
    }[];
    truncated: boolean;
    cursor?: string;
  }>;
};

function memoryR2(): TestBucket {
  type Metadata = Parameters<TestBucket["put"]>[2];
  const objects = new Map<
    string,
    { bytes: Uint8Array<ArrayBuffer>; uploaded: Date; metadata: Metadata }
  >();
  return {
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      const response = new Response(object.bytes);
      return {
        text: () => response.text(),
        body: response.body,
        size: object.bytes.length,
        httpMetadata: { ...object.metadata?.httpMetadata },
      };
    },
    async put(key, contents, metadata) {
      const bytes =
        typeof contents === "string"
          ? new TextEncoder().encode(contents)
          : new Uint8Array(contents);
      objects.set(key, { bytes, uploaded: new Date(), metadata });
      return { key };
    },
    async delete(key) {
      objects.delete(key);
    },
    async list({ prefix = "", limit = 1000, cursor = "", include } = {}) {
      const keys = [...objects.keys()]
        .filter((key) => key.startsWith(prefix) && key > cursor)
        .sort();
      const page = keys.slice(0, limit);
      const truncated = keys.length > page.length;
      return {
        objects: page.map((key) => {
          const { bytes, uploaded, metadata } = objects.get(key)!;
          return {
            key,
            size: bytes.length,
            uploaded,
            ...(include?.includes("customMetadata") && {
              customMetadata: { ...metadata?.customMetadata },
            }),
          };
        }),
        truncated,
        ...(truncated && { cursor: page.at(-1) }),
      };
    },
  };
}

export async function createTestBindings(
  t: TestContext,
  options: MigrationOptions = {},
): Promise<{ DB: D1Database; RUN_ARTIFACTS: TestBucket }> {
  const sqlite = new DatabaseSync(":memory:");
  t.onTestFinished(() => sqlite.close());
  const DB = memoryD1(sqlite);
  await applyMigrations(DB, options);
  return { DB, RUN_ARTIFACTS: memoryR2() };
}

export async function createTestDb(t: TestContext): Promise<D1Database> {
  return (await createTestBindings(t)).DB;
}
