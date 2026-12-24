import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateSessionLists } from "@/entities/session";
import { api } from "@/shared/api";

export function useMarkSeen(
  session?: { id: string; updatedAt: number },
  projectId?: string,
) {
  const cache = useQueryClient();
  const id = session?.id;
  const updatedAt = session?.updatedAt;
  useEffect(() => {
    if (!id || updatedAt === undefined) return;
    async function markSeen() {
      if (
        document.visibilityState !== "visible" ||
        !id ||
        updatedAt === undefined
      )
        return;
      const response = await api.sessions[":id"].seen.$post({
        param: { id: encodeURIComponent(id) },
        json: { updatedAt },
      });
      if (response.ok) {
        await invalidateSessionLists(cache, projectId, "all");
      }
    }
    function onVisible() {
      // A failed acknowledgement must not interrupt the conversation.
      void markSeen().catch(() => {});
    }
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [cache, id, projectId, updatedAt]);
}
