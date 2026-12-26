import { headers } from "next/headers";
import { LegacyContent } from "@/app/legacy-layout";
import { SessionDetail, ProjectSessionPage } from "@/_pages/session-detail";
import { prefetchProjectSession } from "@/_pages/session-detail/index.server";
import { QueryHydration } from "@/app/providers";

export default async function Page({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const cookie = (await headers()).get("Cookie") ?? "";
  const { state, projectId } = await prefetchProjectSession(cookie, sessionId);
  return (
    <QueryHydration state={state}>
      {projectId ? (
        <ProjectSessionPage projectId={projectId} sessionId={sessionId} />
      ) : (
        <LegacyContent>
          <SessionDetail id={sessionId} />
        </LegacyContent>
      )}
    </QueryHydration>
  );
}
