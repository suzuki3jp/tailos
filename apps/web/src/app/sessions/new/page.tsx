import { headers } from "next/headers";
import { NewSessionPage } from "@/_pages/new-session";
import { prefetchNavigation } from "@/app/home-data";
import { QueryHydration } from "@/app/providers";

export default async function Page() {
  const state = await prefetchNavigation((await headers()).get("Cookie") ?? "");
  return (
    <QueryHydration state={state}>
      <NewSessionPage />
    </QueryHydration>
  );
}
