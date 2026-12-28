import { createServerApi } from "@/shared/api/index.server";

/**
 * Asks the same API that sends signed-out visitors here, so the two never
 * redirect to each other. Only a 401 means signed out: after any other failure
 * a new login would not help.
 */
export async function getSignInState(cookie: string) {
  try {
    const api = createServerApi(cookie, AbortSignal.timeout(10_000));
    const { ok, status } = await api.account.profile.$get();
    if (ok) return "signed-in";
    return status === 401 ? "signed-out" : "unknown";
  } catch {
    return "unknown";
  }
}
