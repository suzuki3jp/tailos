// GitHub account IDs fit in the last 12 hex digits of each fixture UUID.
// Keep owner IDs in D1 and reserve a distinct synthetic repository per account.
const reviewers = `WITH reviewers AS (
  SELECT user_id AS owner, printf('%012x', account_id) AS suffix,
    9007199254740991 - CAST(account_id AS INTEGER) AS repo,
    unixepoch() * 1000 AS stamp
  FROM auth_accounts
  WHERE provider_id = 'github'
    AND CAST(account_id AS INTEGER) BETWEEN 1 AND 281474976710655
    AND CAST(CAST(account_id AS INTEGER) AS TEXT) = account_id
)`;

const project = "'fed81001-c38a-4beb-a603-' || suffix";
const routine = "'fed81002-c38a-4beb-a603-' || suffix";
const session = "'fed81003-c38a-4beb-a603-' || suffix";
const prompt = "'fed81004-c38a-4beb-a603-' || suffix";
const run = "'fed81005-c38a-4beb-a603-' || suffix";
const answer = "'fed81006-c38a-4beb-a603-' || suffix";

const projects = `${reviewers}, samples AS (
  SELECT reviewers.* FROM reviewers JOIN projects p
    ON p.id = ${project} AND p.owner_id = owner AND p.repository_id = repo
    AND p.deleted_at IS NULL
)`;
const sessions = `${projects}, conversations AS (
  SELECT samples.* FROM samples JOIN sessions s
    ON s.id = ${session} AND s.owner_id = owner AND s.project_id = ${project}
)`;

export const previewSeed = `
${reviewers}
INSERT INTO projects (id, name, owner_id, repository_id, config, created_at, updated_at, updated_by)
SELECT ${project}, 'Preview project', owner, repo,
  json_object('id', ${project}, 'repository', 'tailos-fixtures/preview-' || suffix,
    'repositoryId', repo, 'installationId', 9007199254740991, 'maxRunMinutes', 30),
  stamp, stamp, owner
FROM reviewers WHERE NOT EXISTS (SELECT 1 FROM projects WHERE id = ${project})
ON CONFLICT(repository_id) WHERE deleted_at IS NULL DO NOTHING;

${projects}
INSERT INTO routines (id, project_id, config, created_at, updated_at, updated_by)
SELECT ${routine}, ${project},
  '{"name":"Review a sample issue","enabled":false,"trigger":{"version":1,"type":"github.issue-label","label":"seed-review"},"allowedActors":["seed-operator"],"prompt":"Review the sample issue.","engine":"codex"}',
  stamp, stamp, owner
FROM samples WHERE true ON CONFLICT(id) DO NOTHING;

${projects}
INSERT INTO sessions (id, owner_id, project_id, title, title_generated, created_at, updated_at)
SELECT ${session}, owner, ${project}, 'Release checklist', 1, stamp, stamp
FROM samples WHERE true ON CONFLICT(id) DO NOTHING;

${sessions}
INSERT INTO session_messages (id, session_id, seq, author_kind, body, created_at)
SELECT ${prompt}, ${session}, 1, 'user', 'What should we check before release?', stamp
FROM conversations WHERE true ON CONFLICT DO NOTHING;

${sessions}
INSERT INTO runs (id, session_id, start_message_id, status, execution_context, deadline_at, created_at, finished_at)
SELECT ${run}, ${session}, ${prompt}, 'succeeded', '{"version":1,"engine":"fake"}', stamp + 60000, stamp, stamp
FROM conversations WHERE EXISTS (SELECT 1 FROM session_messages WHERE id = ${prompt} AND session_id = ${session})
ON CONFLICT DO NOTHING;

${sessions}
INSERT INTO session_messages (id, session_id, run_id, seq, author_kind, body, created_at)
SELECT ${answer}, ${session}, ${run}, 2, 'agent', 'Run the tests and review the changelog.', stamp
FROM conversations WHERE EXISTS (SELECT 1 FROM runs WHERE id = ${run} AND session_id = ${session})
ON CONFLICT DO NOTHING;
`;
