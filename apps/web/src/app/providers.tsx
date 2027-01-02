"use client";

import {
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  useQueryClient,
  type DehydratedState,
} from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { keepShownSessions, refreshShownSessions } from "@/entities/session";

// Keep hydration on the same client import path as the provider. Vinext dev can
// otherwise load a second Query context for a direct Server Component import.
export function QueryHydration({
  children,
  state,
}: {
  children: ReactNode;
  state: DehydratedState;
}) {
  const cache = useQueryClient();
  const kept = useMemo(() => keepShownSessions(cache, state), [cache, state]);
  useEffect(() => {
    void refreshShownSessions(cache, kept.outdated);
  }, [cache, kept]);
  return <HydrationBoundary state={kept.state}>{children}</HydrationBoundary>;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
