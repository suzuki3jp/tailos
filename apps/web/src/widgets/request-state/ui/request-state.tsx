"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ComponentProps } from "react";
import { useSignInHref } from "@/shared/lib/use-sign-in-href";
import { RequestState as SharedRequestState } from "@/shared/ui/request-state";

/** The login ran out while the page was open. */
function SignInRedirect() {
  const router = useRouter();
  const href = useSignInHref();
  useEffect(() => router.replace(href), [router, href]);
  return null;
}

export function RequestState(props: ComponentProps<typeof SharedRequestState>) {
  if (props.status === 401) return <SignInRedirect />;
  return <SharedRequestState {...props} />;
}
