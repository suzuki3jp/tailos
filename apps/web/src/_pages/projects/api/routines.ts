import { queryOptions } from "@tanstack/react-query";
import { api } from "@/shared/api";
import { RoutineRequestError } from "@/entities/routine";
const routes = api.projects[":projectId"].routines;
export const routineHistoryKey = (projectId: string) => [
  "routine-history",
  projectId,
];
export function routineHistoryQueryOptions(projectId: string, before?: number) {
  return queryOptions({
    queryKey: [...routineHistoryKey(projectId), before],
    queryFn: async ({ signal }) => {
      const response = await routes.history.$get(
        {
          param: { projectId },
          query: before === undefined ? {} : { before: String(before) },
        },
        { init: { signal } },
      );
      if (!response.ok) throw new RoutineRequestError(response.status);
      return response.json();
    },
  });
}
