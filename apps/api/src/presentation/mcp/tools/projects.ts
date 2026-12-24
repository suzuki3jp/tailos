import * as z from "zod";
import type { ProjectSnapshot } from "@/application/projects/store.ts";
import type {
  Routine,
  RoutineSettings,
} from "@/application/routines/routines.ts";
import { toSingleTrigger } from "@/application/routines/single-trigger.ts";
import { encodePageCursor } from "@/application/pagination/cursor.ts";
import {
  cursor,
  id,
  pageLimit,
  position,
  readTool,
  sequenceCursor,
  sequencePosition,
  type Inspection,
} from "../read-tool.ts";

const projectPosition = z.strictObject({ name: z.string(), id: z.string() });

/** A Project's settings, without the GitHub installation it uses. */
const projectView = ({
  id: projectId,
  name,
  repository,
  repositoryId,
  maxRunMinutes,
  triggerLabel,
}: ProjectSnapshot) => ({
  id: projectId,
  name,
  repository,
  repositoryId,
  maxRunMinutes,
  ...(triggerLabel !== undefined && { triggerLabel }),
});

function routineView(settings: RoutineSettings) {
  const { name, enabled, engine, model, effort, prompt } = settings;
  const { trigger, allowedActors } = toSingleTrigger(settings);
  return {
    name,
    enabled,
    trigger,
    allowedActors,
    engine,
    model: model ?? null,
    effort: effort ?? null,
    prompt,
  };
}
const routineIdentity = (routine: Routine) => ({
  id: routine.id,
  projectId: routine.projectId,
  revision: routine.revision,
});

export function projectTools(inspection: Inspection) {
  const { store, ownerId } = inspection;
  readTool(
    inspection,
    "list_projects",
    "List your Projects and their GitHub repositories, by name.",
    { cursor, limit: pageLimit(50, 100) },
    async (input) => {
      const { items, nextPosition } = await store.projects.page(
        ownerId,
        input.limit,
        position(input.cursor, projectPosition),
      );
      return {
        items,
        nextCursor: nextPosition ? encodePageCursor(nextPosition) : null,
      };
    },
  );
  readTool(
    inspection,
    "get_project",
    "Get a Project's current settings and revision. A deleted Project is not found; list_project_changes still shows it.",
    { projectId: id },
    async ({ projectId }) => {
      const record = (await store.projects.settings(ownerId)).find(
        ({ project }) => project.id === projectId,
      );
      return record
        ? {
            ...projectView(record.project),
            revision: record.revision,
            updatedAt: record.updatedAt,
          }
        : null;
    },
  );
  readTool(
    inspection,
    "list_project_changes",
    "List changes to your Projects' settings, newest first, with the settings before and after. Includes deleted Projects.",
    { cursor, limit: pageLimit(10, 50) },
    async (input) => {
      const { changes, nextCursor } = await store.projects.history(
        ownerId,
        sequencePosition(input.cursor),
        input.limit,
      );
      return {
        items: changes.map(({ before, after, ...change }) => ({
          ...change,
          before: before && projectView(before),
          after: after && projectView(after),
        })),
        nextCursor: sequenceCursor(nextCursor),
      };
    },
  );
  readTool(
    inspection,
    "list_routines",
    "List a Project's Routines: their triggers, models and whether they are enabled. get_routine returns the prompt.",
    { projectId: id },
    async ({ projectId }) => {
      const routines = await store.routines.list(ownerId, projectId);
      return (
        routines && {
          items: routines.map((routine) => {
            const { prompt, ...settings } = routineView(routine);
            return {
              ...routineIdentity(routine),
              ...settings,
              promptLength: Array.from(prompt).length,
            };
          }),
        }
      );
    },
  );
  readTool(
    inspection,
    "get_routine",
    "Get a Routine's current settings, with its prompt. Also finds a deleted one, with deletedAt.",
    { routineId: id },
    async ({ routineId }) => {
      const routine = await store.routines.find(ownerId, routineId);
      return (
        routine && {
          ...routineIdentity(routine),
          ...routineView(routine),
          deletedAt: routine.deletedAt,
        }
      );
    },
  );
  readTool(
    inspection,
    "list_routine_changes",
    "List changes to the Routines of a Project, newest first, with the settings and prompt before and after. Also works for a deleted Project.",
    { projectId: id, cursor, limit: pageLimit(5, 20) },
    async (input) => {
      const history = await store.routines.history(
        ownerId,
        input.projectId,
        sequencePosition(input.cursor),
        input.limit,
      );
      return (
        history && {
          items: history.changes.map(({ before, after, ...change }) => ({
            ...change,
            before: before && routineView(before),
            after: after && routineView(after),
          })),
          nextCursor: sequenceCursor(history.nextCursor),
        }
      );
    },
  );
}
