import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import type {
  InspectionStore,
  StoredText,
} from "@/application/inspection/inspection.ts";
import {
  decodePageCursor,
  encodePageCursor,
} from "@/application/pagination/cursor.ts";

/** What every tool reads from, and for whom. */
export type Inspection = {
  server: McpServer;
  store: InspectionStore;
  ownerId: string;
};

const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

class InvalidCursor extends Error {}

function result(value: object, isError = false): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
    structuredContent: { ...value },
    ...(isError && { isError: true }),
  };
}

/**
 * Registers a tool that only reads. Null means there is nothing with that ID
 * for this owner. SDK error handlers can expose thrown exception messages, so
 * storage errors are kept out of the model's context here.
 */
export function readTool<Shape extends z.ZodRawShape>(
  { server }: Inspection,
  name: string,
  description: string,
  shape: Shape,
  read: (
    input: z.output<z.ZodObject<Shape, z.core.$strict>>,
  ) => Promise<object | null>,
) {
  const inputSchema: z.ZodType<z.output<z.ZodObject<Shape, z.core.$strict>>> =
    z.strictObject(shape);
  server.registerTool(
    name,
    { description, inputSchema, annotations },
    async (input) => {
      try {
        const value = await read(input);
        return value ? result(value) : result({ error: "not_found" }, true);
      } catch (error) {
        return error instanceof InvalidCursor
          ? result({ error: "invalid_cursor" }, true)
          : result({ error: "read_failed", retryable: true }, true);
      }
    },
  );
}

export const id = z.uuid();
/** Trace and artifact IDs, which may contain slashes. */
export const diagnosticId = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-zA-Z0-9_./:-]+$/);
export const cursor = z
  .string()
  .min(1)
  .max(1000)
  .optional()
  .describe("nextCursor of the previous page. Omit it for the first page.");
export const pageLimit = (standard: number, most: number) =>
  z.number().int().min(1).max(most).default(standard);

/** Reads the position in a cursor that `page` or `encodePageCursor` made. */
export function position<Position>(
  value: string | undefined,
  schema: z.ZodType<Position>,
): Position | undefined {
  if (value === undefined) return undefined;
  try {
    return schema.parse(decodePageCursor(value));
  } catch {
    throw new InvalidCursor();
  }
}

const sequence = z.strictObject({ after: z.number().int().nonnegative() });
/** For lists whose rows have an ascending or descending number. */
export const sequencePosition = (value: string | undefined) =>
  position(value, sequence)?.after;
export const sequenceCursor = (after: number | null | undefined) =>
  after === null || after === undefined ? null : encodePageCursor({ after });

/** Cuts a page from rows read with one more than its limit. */
export function page<Row>(
  rows: Row[],
  limit: number,
  at: (last: Row) => object,
) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > limit && last !== undefined
        ? encodePageCursor(at(last))
        : null,
  };
}

/** The input of a tool that reads a long text in parts. */
export const textPart = {
  offset: z
    .number()
    .int()
    .nonnegative()
    .default(0)
    .describe("In Unicode code points. Pass nextOffset to continue."),
  limit: pageLimit(4000, 8000),
};

/** A part of a text, cut between code points so that no character breaks. */
export function part(
  text: string,
  { offset, limit }: { offset: number; limit: number },
) {
  const points = Array.from(text);
  return {
    text: points.slice(offset, offset + limit).join(""),
    totalLength: points.length,
    nextOffset: offset + limit < points.length ? offset + limit : null,
  };
}

export const storedPart = (
  stored: StoredText,
  range: { offset: number; limit: number },
) =>
  stored.state === "available"
    ? { state: stored.state, ...part(stored.text, range) }
    : stored;
