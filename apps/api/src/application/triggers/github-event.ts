import * as v from "valibot";

const id = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const repository = v.pipe(
  v.string(),
  v.regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
);
const labelPayload = v.object({
  repository: v.object({
    id,
    full_name: repository,
    default_branch: v.pipe(v.string(), v.minLength(1), v.maxLength(255)),
  }),
  installation: v.object({ id }),
  issue: v.object({
    number: id,
    title: v.string(),
    body: v.nullable(v.string()),
    state: v.string(),
    pull_request: v.optional(v.unknown()),
  }),
  label: v.object({ name: v.string() }),
  sender: v.object({ login: v.string() }),
});

const actor = v.object({ login: v.string(), type: v.string() });
const commentContent = {
  id,
  html_url: v.pipe(v.string(), v.url()),
  user: actor,
};

const commentPayload = v.object({
  repository: labelPayload.entries.repository,
  installation: labelPayload.entries.installation,
  issue: labelPayload.entries.issue,
  sender: actor,
  comment: v.object({ ...commentContent, body: v.string() }),
});

const pullRequestPayload = v.object({
  repository: labelPayload.entries.repository,
  installation: labelPayload.entries.installation,
  sender: actor,
  pull_request: v.object({
    number: id,
    title: v.string(),
    state: v.string(),
  }),
});

const previousBody = v.optional(
  v.object({ body: v.optional(v.object({ from: v.nullable(v.string()) })) }),
);
const pullRequestCommentPayload = v.object({
  ...pullRequestPayload.entries,
  comment: commentPayload.entries.comment,
  changes: previousBody,
});
const pullRequestReviewPayload = v.object({
  ...pullRequestPayload.entries,
  review: v.object({ ...commentContent, body: v.nullable(v.string()) }),
  changes: previousBody,
});
const conversationCommentPayload = v.object({
  ...commentPayload.entries,
  changes: previousBody,
});
const invalid = { kind: "invalid", source: "github.pull-request" } as const;
const ignoredAction = {
  kind: "ignored",
  reason: "action",
  source: "github.pull-request",
} as const;

type PullRequestWebhook =
  | "pull_request"
  | "issue_comment"
  | "pull_request_review_comment"
  | "pull_request_review";

function parsePullRequestEvent(
  eventType: PullRequestWebhook,
  event: { action: unknown },
) {
  const { action } = event;
  if (eventType === "pull_request") {
    if (action !== "opened" && action !== "synchronize") return ignoredAction;
    const parsed = v.safeParse(pullRequestPayload, event);
    if (!parsed.success) return invalid;
    const { pull_request: issue, ...data } = parsed.output;
    const source =
      action === "opened" ? "github.pr-opened" : "github.pr-updated";
    return {
      kind: "pull-request",
      source,
      data: { ...data, issue },
      details: { event: eventType, action, sender: data.sender.login },
    } as const;
  }

  const review = eventType === "pull_request_review";
  const creationAction = review ? "submitted" : "created";
  if (
    action !== creationAction &&
    action !== "edited" &&
    !(action === "deleted" && !review)
  )
    return ignoredAction;
  let schema:
    | typeof conversationCommentPayload
    | typeof pullRequestReviewPayload
    | typeof pullRequestCommentPayload = pullRequestCommentPayload;
  if (eventType === "issue_comment") schema = conversationCommentPayload;
  if (review) schema = pullRequestReviewPayload;
  const parsed = v.safeParse(schema, event);
  if (!parsed.success) return invalid;
  const payload = parsed.output;
  const issue = "issue" in payload ? payload.issue : payload.pull_request;
  const comment = "review" in payload ? payload.review : payload.comment;
  if (review && action === "submitted" && !comment.body?.trim())
    return ignoredAction;

  return {
    kind: "pull-request",
    source:
      action === "deleted"
        ? "github.pr-comment-deleted"
        : "github.pr-commented",
    data: {
      repository: payload.repository,
      installation: payload.installation,
      sender: payload.sender,
      issue,
    },
    details: {
      event: eventType,
      action,
      sender: payload.sender.login,
      comment: {
        id: comment.id,
        author: comment.user.login,
        url: comment.html_url,
        body: comment.body,
        previousBody:
          action === "edited" ? payload.changes?.body?.from : undefined,
      },
    },
  } as const;
}

// Only an explicit command at the beginning of a new comment is executable.
// Indentation, blockquotes and fenced examples are not commands. A comment
// naming a command word starts its Routine; any other continues a Session.
export function issueCommand(body: string) {
  const match = /^@tailos(?:[ \t]+|\r?\n)([\s\S]*?)\s*$/i.exec(body);
  if (!match || !match[1].trim()) return null;
  const text = match[1].trim();
  return { command: /^plan(?:\s|$)/i.test(text) ? ("plan" as const) : null };
}

export function parseGithubEvent(
  eventType: string | undefined,
  event: unknown,
) {
  if (
    eventType !== "issues" &&
    eventType !== "issue_comment" &&
    eventType !== "pull_request" &&
    eventType !== "pull_request_review_comment" &&
    eventType !== "pull_request_review"
  )
    return { kind: "ignored", reason: "event_type" } as const;
  if (!event || typeof event !== "object" || !("action" in event))
    return eventType.startsWith("pull_request")
      ? invalid
      : ({ kind: "invalid" } as const);
  if (
    eventType === "pull_request" ||
    eventType === "pull_request_review" ||
    eventType === "pull_request_review_comment"
  )
    return parsePullRequestEvent(eventType, event);
  if (
    eventType === "issue_comment" &&
    "issue" in event &&
    event.issue &&
    typeof event.issue === "object" &&
    "pull_request" in event.issue &&
    event.issue.pull_request
  )
    return parsePullRequestEvent(eventType, event);
  const comment = eventType === "issue_comment";
  if (event.action !== (comment ? "created" : "labeled"))
    return { kind: "ignored", reason: "action" } as const;
  if (comment) {
    const parsed = v.safeParse(commentPayload, event);
    if (!parsed.success) return { kind: "invalid" } as const;
    const data = parsed.output;
    const command = issueCommand(data.comment.body);
    if (!command) return { kind: "ignored", reason: "command" } as const;
    if (
      data.sender.type === "Bot" ||
      data.comment.user.type === "Bot" ||
      data.sender.login.toLowerCase() !== data.comment.user.login.toLowerCase()
    )
      return {
        kind: "ignored",
        reason: "actor",
      } as const;
    return { kind: "comment", data, command } as const;
  }
  const parsed = v.safeParse(labelPayload, event);
  return parsed.success
    ? ({
        kind: "label",
        data: parsed.output,
      } as const)
    : ({ kind: "invalid" } as const);
}
