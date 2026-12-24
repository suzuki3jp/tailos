/** GitHub logins, separated by commas or spaces. */
export function parseActors(value: string) {
  return value.split(/[,\s]+/).filter(Boolean);
}

/** Labels, separated by commas only: a label's name can contain spaces. */
export function parseLabels(value: string) {
  const labels = value.split(",").map((label) => label.trim());
  return [...new Set(labels.filter(Boolean))];
}
