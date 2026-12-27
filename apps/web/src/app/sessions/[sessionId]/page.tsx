import { headers } from "next/headers";
import { LegacyContent } from "@/app/legacy-layout";
import {
  ProjectSessionPage,
  SessionDetail,
  SessionUnavailablePage,
} from "@/_pages/session-detail";
import { prefetchSession } from "@/_pages/session-detail/index.server";
import { QueryHydration } from "@/app/providers";

export default async function Page({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const cookie = (await headers()).get("Cookie") ?? "";
  const { state, session } = await prefetchSession(cookie, sessionId);
  function renderSession() {
    if (!session.found)
      return <SessionUnavailablePage status={session.status} />;
    // Sessions from before Projects keep their own view.
    if (session.projectId === null)
      return (
        <LegacyContent>
          <SessionDetail id={sessionId} />
        </LegacyContent>
      );
    return (
      <ProjectSessionPage projectId={session.projectId} sessionId={sessionId} />
    );
  }
  return <QueryHydration state={state}>{renderSession()}</QueryHydration>;
}
