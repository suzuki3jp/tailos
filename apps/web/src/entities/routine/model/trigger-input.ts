/** GitHub logins, separated by commas or spaces. */
export function parseActors(value: string) {
  return value.split(/[,\s]+/).filter(Boolean);
}

/** Labels, separated by commas only: a label's name can contain spaces. */
export function parseLabels(value: string) {
  const labels = value.split(",").map((label) => label.trim());
  return [...new Set(labels.filter(Boolean))];
}

const maxLabelLength = 50;

/** A label Trigger needs at least one label, each within GitHub's length. */
export function validateLabels(labels: readonly string[]) {
  if (labels.length === 0) return "Enter at least one label.";
  if (labels.length > 100) return "Enter up to 100 labels.";
  return labels.some((label) => label.length > maxLabelLength)
    ? `Each label can have up to ${maxLabelLength} characters.`
    : null;
}

export function requireLabels(value: string) {
  return validateLabels(parseLabels(value));
}
