import { permanentRedirect } from "next/navigation";
import { sessionPath } from "@/shared/lib/session-path";

export default async function Page({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  permanentRedirect(sessionPath((await params).sessionId));
}
