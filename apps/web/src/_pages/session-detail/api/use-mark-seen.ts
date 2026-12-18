import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { accountSessionsQueryOptions } from "@/entities/session";
import { api } from "@/shared/api";

export function useMarkSeen(session?: { id: string; updatedAt: number }) {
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
        await cache.invalidateQueries({
          queryKey: accountSessionsQueryOptions().queryKey,
          refetchType: "all",
        });
      }
    }
    function onVisible() {
      // A failed acknowledgement must not interrupt the conversation.
      void markSeen().catch(() => {});
    }
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [cache, id, updatedAt]);
}
