import { returnToParam, signInPath } from "@tailos/core/auth";

const base = "http://web.invalid";

/** Accepts only a path on this site, so a login cannot lead to another one. */
export function safeReturnTo(value: unknown) {
  const url =
    typeof value === "string" && value.startsWith("/")
      ? URL.parse(value, base)
      : null;
  // A normalized path such as "/.//host" would name another host again.
  if (url?.origin !== base || url.pathname.startsWith("//")) return "/";
  return url.pathname + url.search + url.hash;
}

/** The sign-in page, which opens the given path afterwards. */
export function signInHref(returnTo?: string | null) {
  const path = safeReturnTo(returnTo);
  return path === "/"
    ? signInPath
    : `${signInPath}?${new URLSearchParams({ [returnToParam]: path })}`;
}
