import * as z from "zod";
import {
  cursor,
  id,
  page,
  pageLimit,
  part,
  position,
  readTool,
  sequencePosition,
  textPart,
  type Inspection,
} from "../read-tool.ts";

const sessionPosition = z.strictObject({
  updatedAt: z.number().int().nonnegative(),
  id: z.string().min(1),
});
/** The most of a waiting message shown: it can be a whole GitHub comment. */
const queuedLength = 4000;

export function sessionTools(inspection: Inspection) {
  const { store, ownerId } = inspection;
  readTool(
    inspection,
    "list_sessions",
    "List your Sessions, last updated first, with their title, the GitHub issue or pull request that started them, and their latest Run. Filter by Project, or by Routine.",
    {
      projectId: id.optional(),
      routineId: id
        .optional()
        .describe("Only Sessions this Routine keeps for issues or schedules."),
      cursor,
      limit: pageLimit(20, 50),
    },
    async (input) =>
      page(
        await store.sessions.list(
          ownerId,
          input.limit + 1,
          position(input.cursor, sessionPosition),
          input.projectId,
          input.routineId,
        ),
        input.limit,
        ({ updatedAt, id: sessionId }) => ({ updatedAt, id: sessionId }),
      ),
  );
  readTool(
    inspection,
    "get_session",
    "Get a Session and the beginning of each message, in order. read_message returns a full message, list_runs the Session's Runs.",
    { sessionId: id, cursor, limit: pageLimit(10, 20) },
    async (input) => {
      const after = sequencePosition(input.cursor) ?? 0;
      const [session, messages] = await Promise.all([
        store.sessions.find(ownerId, input.sessionId),
        store.sessions.messages(
          ownerId,
          input.sessionId,
          after,
          input.limit + 1,
        ),
      ]);
      if (!session) return null;
      const { items, nextCursor } = page(messages, input.limit, ({ seq }) => ({
        after: seq,
      }));
      return { session, messages: items, nextCursor };
    },
  );
  readTool(
    inspection,
    "read_message",
    "Read a part of a Session message.",
    { messageId: id, ...textPart },
    async ({ messageId, ...range }) => {
      const body = await store.sessions.messageBody(ownerId, messageId);
      return body === null ? null : part(body, range);
    },
  );
  readTool(
    inspection,
    "list_queued_messages",
    "List messages that wait for a Session's current Run to finish, oldest first. Each becomes a Run of its own later.",
    { sessionId: id, cursor, limit: pageLimit(5, 20) },
    async (input) => {
      const after = sequencePosition(input.cursor) ?? 0;
      const [session, messages] = await Promise.all([
        store.sessions.find(ownerId, input.sessionId),
        store.sessions.queued(ownerId, input.sessionId, after, input.limit + 1),
      ]);
      if (!session) return null;
      const { items, nextCursor } = page(
        messages,
        input.limit,
        ({ id: at }) => ({ after: at }),
      );
      return {
        items: items.map(({ body, ...message }) => {
          const { text, totalLength } = part(body, {
            offset: 0,
            limit: queuedLength,
          });
          return { ...message, body: text, bodyLength: totalLength };
        }),
        nextCursor,
      };
    },
  );
}
