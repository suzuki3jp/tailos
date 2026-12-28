import type { QueryClient } from "@tanstack/react-query";
import { accountProfileQueryOptions } from "@/entities/account";
import {
  sidebarSessionsQueryOptions,
  projectSessionsQueryOptions,
} from "@/entities/session";
import { projectsQueryOptions } from "@/features/select-project";
import type { api } from "@/shared/api";

/** Reads what every sidebar shows into the request's cache. */
export async function prefetchSidebar(cache: QueryClient, client: typeof api) {
  await Promise.all([
    cache.prefetchQuery(accountProfileQueryOptions(client)),
    cache.prefetchInfiniteQuery(sidebarSessionsQueryOptions(client)),
    prefetchProjects(cache, client),
  ]);
}

/** Each Project's Sessions can only be read once the Projects are known. */
async function prefetchProjects(cache: QueryClient, client: typeof api) {
  const options = projectsQueryOptions(client);
  await cache.prefetchQuery(options);
  const projects = cache.getQueryData(options.queryKey) ?? [];
  await Promise.all(
    projects.map((project) =>
      cache.prefetchInfiniteQuery(
        projectSessionsQueryOptions(project.id, client),
      ),
    ),
  );
}
