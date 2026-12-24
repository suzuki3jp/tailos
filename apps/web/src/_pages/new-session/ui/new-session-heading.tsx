"use client";

import { useQuery } from "@tanstack/react-query";
import { accountProfileQueryOptions } from "@/entities/account";

export function NewSessionHeading() {
  const account = useQuery(accountProfileQueryOptions());
  const name = account.isError ? undefined : account.data?.name;
  return (
    <h1 className="max-w-full text-center text-display font-semibold text-foreground">
      What’s next{name && `, ${name}`}?
    </h1>
  );
}
