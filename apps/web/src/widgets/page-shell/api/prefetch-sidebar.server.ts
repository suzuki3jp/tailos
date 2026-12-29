import type { QueryClient } from "@tanstack/react-query";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { accountProfileQueryOptions } from "@/entities/account";
import {
  sidebarSessionsQueryOptions,
  projectSessionsQueryOptions,
} from "@/entities/session";
import { projectsQueryOptions } from "@/features/select-project";
import { requestErrorStatus, type api } from "@/shared/api";
import { requestPathHeader } from "@/shared/config";
import { signInHref } from "@/shared/lib/sign-in-path";

/**
 * Reads what every sidebar shows into the request's cache. Every page behind
 * the login has a sidebar, so signed-out visitors leave for sign-in here.
 */
export async function prefetchSidebar(cache: QueryClient, client: typeof api) {
  const account = accountProfileQueryOptions(client);
  await Promise.all([
    cache.prefetchQuery(account),
    cache.prefetchInfiniteQuery(sidebarSessionsQueryOptions(client)),
    prefetchProjects(cache, client),
  ]);
  const { error } = cache.getQueryState(account.queryKey) ?? {};
  if (requestErrorStatus(error) === 401)
    redirect(signInHref((await headers()).get(requestPathHeader)));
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
