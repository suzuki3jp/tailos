import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignInPage } from "@/_pages/sign-in";
import { isSignedIn } from "@/_pages/sign-in/index.server";
import { safeReturnTo } from "@/shared/lib/sign-in-path";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { returnTo, error } = await searchParams;
  const path = safeReturnTo(returnTo);
  if (await isSignedIn((await headers()).get("Cookie") ?? "")) redirect(path);
  return <SignInPage returnTo={path} failed={error !== undefined} />;
}
