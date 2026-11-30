export function accessBindings(env) {
  const team = env.TAILOS_ACCESS_TEAM_DOMAIN;
  const audience = env.TAILOS_ACCESS_AUD;
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team ?? "") || !audience)
    throw new Error(
      "Set the Cloudflare Access team domain and application AUD.",
    );
  return {
    TAILOS_ACCESS_TEAM_DOMAIN: team,
    TAILOS_ACCESS_AUD: audience,
  };
}

export function isAccessChallenge(response, team) {
  const location = URL.parse(response.headers.get("Location") ?? "");
  return (
    [302, 303, 307].includes(response.status) &&
    location?.origin === `https://${team}` &&
    location.pathname.startsWith("/cdn-cgi/access/login/")
  );
}
