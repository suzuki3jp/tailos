export function sessionPath(id: string) {
  return `/sessions/${encodeURIComponent(id)}`;
}

/** The page that starts a Session, with the Project chosen. */
export function newSessionPath(projectId: string) {
  return `/sessions/new?project=${encodeURIComponent(projectId)}`;
}
