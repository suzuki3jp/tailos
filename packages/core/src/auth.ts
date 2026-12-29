export const loginSessionCookieName = "tailos.session_token";
export const webLoginCookiePrefix = "__Host-tailos";
export const webLoginSessionCookieName = `${webLoginCookiePrefix}.session_token`;
export const previewLoginCookiePrefix = "__Host-tailos-preview";
export const previewLoginSessionCookieName = `${previewLoginCookiePrefix}.session_token`;

/** The Web page that starts the GitHub login and receives its result. */
export const signInPath = "/sign-in";
/** Carries the path to open after signing in. */
export const returnToParam = "returnTo";

export const directBrowserApiPath = "/v1";
export const webBrowserApiPath = "/api/v1";
