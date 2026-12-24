import * as z from "zod";
import { encodePageCursor } from "@/application/pagination/cursor.ts";
import {
  cursor,
  diagnosticId,
  id,
  position,
  readTool,
  sequenceCursor,
  sequencePosition,
  storedPart,
  textPart,
  type Inspection,
} from "../read-tool.ts";

const tracePosition = z.strictObject({
  at: z.number().int().nonnegative(),
  id: diagnosticId,
});
/** The page size of the diagnostics reader. */
const eventPage = 100;

export function diagnosticTools(inspection: Inspection) {
  const { store, ownerId } = inspection;
  readTool(
    inspection,
    "list_traces",
    "Find diagnostic traces, newest first: a Run's own and the deliveries that led to it by runId, or deliveries such as GitHub webhooks by source and deliveryId.",
    {
      runId: id.optional(),
      source: z.string().min(1).max(200).optional(),
      deliveryId: z.string().min(1).max(200).optional(),
      cursor,
    },
    async ({ cursor: at, ...filter }) => {
      const { traces, nextCursor } = await store.diagnostics.traces(ownerId, {
        ...filter,
        before: position(at, tracePosition),
      });
      const last = traces.at(-1);
      return {
        items: traces,
        nextCursor:
          nextCursor && last
            ? encodePageCursor({ at: last.createdAt, id: last.id })
            : null,
      };
    },
  );
  readTool(
    inspection,
    "list_events",
    "List a trace's raw events in the order they arrived, up to 100 at a time. Includes the Agent's input and starting the container, which get_run_log leaves out. artifactId names the body.",
    { traceId: diagnosticId, cursor },
    async (input) => {
      const found = await store.diagnostics.events(
        ownerId,
        input.traceId,
        sequencePosition(input.cursor) ?? 0,
      );
      return (
        found && {
          items: found.events.map(({ cursor: _cursor, ...event }) => event),
          nextCursor:
            found.events.length < eventPage
              ? null
              : sequenceCursor(found.nextCursor),
        }
      );
    },
  );
  readTool(
    inspection,
    "list_artifacts",
    "List the saved bodies of a trace's events, with their sizes and when they expire, up to 100 at a time.",
    { traceId: diagnosticId, cursor },
    async (input) => {
      const found = await store.diagnostics.artifacts(
        ownerId,
        input.traceId,
        sequencePosition(input.cursor) ?? 0,
      );
      return (
        found && {
          items: found.artifacts.map(
            ({ cursor: _cursor, ...artifact }) => artifact,
          ),
          nextCursor:
            found.artifacts.length < eventPage
              ? null
              : sequenceCursor(found.nextCursor),
        }
      );
    },
  );
  readTool(
    inspection,
    "read_diagnostic_artifact",
    "Read a part of a saved body: a JSON batch of records, in which eventId finds the one of an event.",
    { artifactId: diagnosticId, ...textPart },
    async ({ artifactId, ...range }) => {
      const stored = await store.diagnostics.text(ownerId, artifactId);
      return stored && storedPart(stored, range);
    },
  );
}
