export function sessionPath(id: string, projectId?: string | null) {
  const path = `/sessions/${encodeURIComponent(id)}`;
  return projectId ? `/${encodeURIComponent(projectId)}${path}` : path;
}

/** The page that starts a Session, with the Project chosen. */
export function newSessionPath(projectId: string) {
  return `/sessions/new?project=${encodeURIComponent(projectId)}`;
}
