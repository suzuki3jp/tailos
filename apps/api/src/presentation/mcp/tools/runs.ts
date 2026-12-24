import type { TimelineItem } from "@tailos/core/timeline";
import { runStatuses } from "@tailos/core/run-status";
import * as z from "zod";
import type { RunSummary } from "@/application/inspection/inspection.ts";
import {
  cursor,
  id,
  page,
  pageLimit,
  part,
  position,
  readTool,
  sequenceCursor,
  sequencePosition,
  storedPart,
  textPart,
  type Inspection,
} from "../read-tool.ts";

const runPosition = z.strictObject({
  createdAt: z.number().int().nonnegative(),
  id: z.string().min(1),
});
/** The most of a label or text shown in the log. */
const logTextLength = 1000;

function runListing({ settings, ...run }: RunSummary) {
  if (!settings) return { ...run, settings };
  const { instructions: _instructions, ...shown } = settings;
  return { ...run, settings: shown };
}

/** A published result is stored as JSON; an unreadable one is shown as is. */
function storedResult(value: string | null): unknown {
  if (value === null) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function shorten(text: string | null) {
  if (text === null) return { text, shortened: false };
  const { text: start, nextOffset } = part(text, {
    offset: 0,
    limit: logTextLength,
  });
  return { text: start, shortened: nextOffset !== null };
}

function logEntry(item: TimelineItem) {
  const label = shorten(item.label);
  const text = shorten(item.text);
  return {
    itemId: item.id,
    kind: item.kind,
    label: label.text,
    text: text.text,
    shortened: label.shortened || text.shortened,
    status: item.status,
    startedAt: item.startedAt,
    finishedAt: item.finishedAt,
    durationMs: item.durationMs,
    exitCode: item.exitCode,
    hasInput: item.hasInput,
    hasOutput: item.hasOutput,
  };
}

export function runTools(inspection: Inspection) {
  const { store, ownerId } = inspection;
  readTool(
    inspection,
    "list_runs",
    "List your Runs, newest first, with their status, errorCode, model and trigger. Use status=failed to find failures; filter by Session or Project.",
    {
      sessionId: id.optional(),
      projectId: id.optional(),
      status: z.enum(runStatuses).optional(),
      cursor,
      limit: pageLimit(20, 50),
    },
    async ({ cursor: at, limit, ...filter }) => {
      const { items, nextCursor } = page(
        await store.runs.list(ownerId, limit + 1, {
          ...filter,
          before: position(at, runPosition),
        }),
        limit,
        ({ createdAt, id: runId }) => ({ createdAt, id: runId }),
      );
      return { items: items.map(runListing), nextCursor };
    },
  );
  readTool(
    inspection,
    "get_run",
    "Get a Run's outcome, errorCode, times and published result, the settings and Routine prompt it started with, what triggered it, and its GitHub issue comment.",
    { runId: id },
    async ({ runId }) => {
      const run = await store.runs.find(ownerId, runId);
      return run && { ...run, result: storedResult(run.result) };
    },
  );
  readTool(
    inspection,
    "get_run_log",
    "Read what a Run's Agent did, oldest first: commands with exit codes, tool calls, file changes, progress messages and stages, each with its outcome and duration. Start here to find why a Run failed. captureState and dropped tell whether the record is complete.",
    { runId: id, cursor, limit: pageLimit(30, 100) },
    async (input) => {
      const [log, traces] = await Promise.all([
        store.runs.log(
          ownerId,
          input.runId,
          sequencePosition(input.cursor) ?? 0,
          input.limit,
        ),
        store.diagnostics.traces(ownerId, { runId: input.runId }),
      ]);
      if (!log) return null;
      const trace = traces.traces.find(({ runId }) => runId === input.runId);
      return {
        capture: trace
          ? {
              traceId: trace.id,
              captureState: trace.captureState,
              dropped: trace.dropped,
            }
          : null,
        items: log.items.map(logEntry),
        nextCursor: sequenceCursor(log.next),
      };
    },
  );
  readTool(
    inspection,
    "read_run_log_item",
    "Read a part of the full input or output of a get_run_log item, such as a command's output.",
    {
      itemId: z.string().min(1).max(300),
      part: z.enum(["input", "output"]).default("output"),
      ...textPart,
    },
    async ({ itemId, part: side, ...range }) => {
      const item = await store.runs.logItem(ownerId, itemId);
      if (!item) return null;
      if (item.expired) return { state: "expired" };
      const text = item[side];
      return text === null
        ? { state: "not_recorded" }
        : storedPart({ state: "available", text }, range);
    },
  );
  readTool(
    inspection,
    "read_run_artifact",
    "Read the lifecycle events or result file saved when a Run ended. Useful for Runs from before diagnostics; get_run_log shows more.",
    {
      runId: id,
      file: z.enum(["events.ndjson", "result.json"]),
    },
    ({ runId, file }) => store.runs.artifact(ownerId, runId, file),
  );
}
