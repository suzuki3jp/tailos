"use client";

import { useRouter } from "next/navigation";
import { RequestState } from "@/widgets/request-state";

export function SessionUnavailable({ status }: { status?: number }) {
  const router = useRouter();
  return (
    <RequestState
      status={status}
      missing="Session が見つかりません。"
      // The server decides which view the Session gets, so ask it again.
      retry={() => router.refresh()}
    />
  );
}
