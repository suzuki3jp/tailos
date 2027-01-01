FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*
# The Agent uses gh as usual. The container holds no GitHub token: the API adds
# the Run's token to GitHub requests outside the container.
ENV TAILOS_GH_VERSION=2.103.3
RUN set -eu; arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) sum=4c806978ffce1cec70853302a56d70ac6da4f19bae7adca4e1a8ab00633dd91d ;; \
      arm64) sum=ee32df2323c8847f5fac6cb6b4b69ca75828e9329a8f22f677021f7b3306ce63 ;; \
      *) echo "Unsupported architecture: $arch" >&2; exit 1 ;; \
    esac; \
    name="gh_${TAILOS_GH_VERSION}_linux_${arch}"; \
    node -e 'fetch(process.argv[1]).then(async (r) => { if (!r.ok) throw new Error(r.status); require("node:fs").writeFileSync("/tmp/gh.tgz", Buffer.from(await r.arrayBuffer())); })' \
      "https://github.com/cli/cli/releases/download/v${TAILOS_GH_VERSION}/${name}.tar.gz"; \
    echo "$sum  /tmp/gh.tgz" | sha256sum -c -; \
    tar -xzf /tmp/gh.tgz -C /tmp; \
    install -m 0755 "/tmp/${name}/bin/gh" /usr/local/bin/gh; \
    rm -rf /tmp/gh.tgz "/tmp/${name}"
ENV TAILOS_CODEX_VERSION=0.180.0
RUN npm install --global --ignore-scripts @openai/codex@${TAILOS_CODEX_VERSION}
# The Agent's browser tools. They connect to Browser Run over CDP, so no
# browser is installed. Keep this version equal to apps/runner/package.json.
ENV TAILOS_PLAYWRIGHT_MCP_VERSION=0.0.86
RUN npm install --prefix /opt/tailos-browser --ignore-scripts \
    @playwright/mcp@${TAILOS_PLAYWRIGHT_MCP_VERSION}
# Make Tailos's formatting and linting tools available to the Agent offline.
RUN npm install --prefix /opt/tailos-checks --ignore-scripts \
    @pnpm/exe@12.15.0 oxfmt@0.75.0 oxlint@1.89.0
ENV PATH="/opt/tailos-checks/node_modules/.bin:${PATH}"
WORKDIR /app
RUN install -d -o node -g node -m 0700 /app/git-state /app/tls /work
ENV TAILOS_GIT_STATE_DIR=/app/git-state
# A Session's work tree stays here between its Turns, so that a container
# restored from a snapshot or kept waiting continues from it in place.
ENV TAILOS_WORK_DIR=/work
# The Agent SDK ships Claude Code as a platform binary, so it stays out of the
# bundle. Keep these versions equal to apps/runner/package.json.
ENV TAILOS_CLAUDE_AGENT_SDK_VERSION=0.3.358
RUN npm install --prefix /app --ignore-scripts --no-save \
    @anthropic-ai/claude-agent-sdk@${TAILOS_CLAUDE_AGENT_SDK_VERSION} zod@4.6.7
# Owned by root, so that the Agent's commands, which run as node without a
# sandbox, cannot rewrite these files. The running Runner shares their user and
# is not protected.
COPY dist/runner.cjs dist/browser-mcp.cjs dist/image-mcp.cjs ./
COPY entrypoint.sh /usr/local/bin/tailos-runner
USER node
EXPOSE 8080
CMD ["tailos-runner"]
