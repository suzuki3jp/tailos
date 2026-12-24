import { maxTriggerItems, type RoutineTrigger } from "./routines.ts";

// GitHub logins ignore case; labels are matched as they are written.
const asLogin = (login: string) => login.toLowerCase();
const asLabel = (label: string) => label;

function union(items: string[], key: (item: string) => string) {
  const byKey = new Map<string, string>();
  for (const item of items)
    if (!byKey.has(key(item))) byKey.set(key(item), item);
  return [...byKey.values()];
}
/** Both lists together, or null if a Trigger cannot hold that many. */
function combine(a: string[], b: string[], key: (item: string) => string) {
  const items = union([...a, ...b], key);
  return items.length > maxTriggerItems ? null : items;
}
const isSame = (a: string[], b: string[], key: (item: string) => string) =>
  union(a, key).length === union(b, key).length &&
  union([...a, ...b], key).length === union(a, key).length;

/** One Trigger that starts for exactly what either does, if there is one. */
function merge(a: RoutineTrigger, b: RoutineTrigger): RoutineTrigger | null {
  if (a.type === "schedule" || b.type === "schedule")
    return JSON.stringify(a) === JSON.stringify(b) ? a : null;
  if (a.type !== b.type) return null;
  if (
    a.type === "github.issue-label" &&
    b.type === "github.issue-label" &&
    !isSame(a.labels, b.labels, asLabel)
  ) {
    // Merging the labels of different users would let each start the other's.
    if (!isSame(a.allowedActors, b.allowedActors, asLogin)) return null;
    const labels = combine(a.labels, b.labels, asLabel);
    return labels && { ...a, labels };
  }
  const allowedActors = combine(a.allowedActors, b.allowedActors, asLogin);
  return allowedActors && { ...a, allowedActors };
}

function withoutRepeats(trigger: RoutineTrigger): RoutineTrigger {
  if (trigger.type === "schedule") return trigger;
  const allowedActors = union(trigger.allowedActors, asLogin);
  return trigger.type === "github.issue-label"
    ? { ...trigger, labels: union(trigger.labels, asLabel), allowedActors }
    : { ...trigger, allowedActors };
}

/**
 * Merges Triggers that overlap, as long as who can start the Routine, and on
 * what, stays the same.
 */
export function mergeTriggers(triggers: RoutineTrigger[]): RoutineTrigger[] {
  const items = triggers.map(withoutRepeats);
  for (const [i, a] of items.entries())
    for (const [j, b] of items.entries()) {
      const both = i < j ? merge(a, b) : null;
      if (!both) continue;
      // The merged Trigger may now match another one, so start over.
      items[i] = both;
      return mergeTriggers(items.filter((item) => item !== b));
    }
  return items;
}
