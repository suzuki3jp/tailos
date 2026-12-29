"use client";

import Link from "next/link";
import { useSignInHref } from "../lib/use-sign-in-href";

export function SignInLink() {
  return (
    <Link href={useSignInHref()} className="underline">
      Sign in
    </Link>
  );
}
