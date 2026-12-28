import { createServerApi } from "@/shared/api/index.server";

/**
 * Asks the same API that sends signed-out visitors here, so the two never
 * redirect to each other. The page stays usable when the API does not answer.
 */
export async function isSignedIn(cookie: string) {
  try {
    const api = createServerApi(cookie, AbortSignal.timeout(10_000));
    return (await api.account.profile.$get()).ok;
  } catch {
    return false;
  }
}
