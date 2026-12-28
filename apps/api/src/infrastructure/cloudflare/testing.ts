/**
 * Runs a bundled Worker in workerd, a separate process per test. Use it only
 * to verify the Workers runtime itself. Tests of SQL, handlers and use cases
 * use @/infrastructure/d1/testing.ts, which stays in the test process.
 */
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import type { TestContext } from "vitest";
import { applyMigrations } from "@/infrastructure/d1/testing.ts";

export async function createWorkerdBindings(
  t: TestContext,
  options: {
    script?: string;
    durableObjects?: Record<string, { className: string; useSQLite: boolean }>;
    bindings?: Record<string, string>;
  } = {},
): Promise<{
  DB: Awaited<ReturnType<Miniflare["getD1Database"]>>;
  RUN_ARTIFACTS: Awaited<ReturnType<Miniflare["getR2Bucket"]>>;
  worker: Miniflare;
}> {
  const worker = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script:
        options.script ?? "export default { fetch: () => new Response(null) }",
      durableObjects: options.durableObjects,
      bindings: options.bindings,
      compatibilityDate: "2026-10-06",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: ["DB"],
      r2Buckets: ["RUN_ARTIFACTS"],
    }),
  );
  t.onTestFinished(() => worker.dispose());
  const DB = await worker.getD1Database("DB");
  await applyMigrations(DB);
  return {
    DB,
    RUN_ARTIFACTS: await worker.getR2Bucket("RUN_ARTIFACTS"),
    worker,
  };
}
