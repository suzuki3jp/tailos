"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { signInHref } from "./sign-in-path";

/** The sign-in page, returning to the page shown now. */
export function useSignInHref() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  return signInHref(search ? `${pathname}?${search}` : pathname);
}
