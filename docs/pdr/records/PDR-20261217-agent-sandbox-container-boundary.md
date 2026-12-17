---
schema: 1
id: PDR-20261217-agent-sandbox-container-boundary
key: agent.sandbox
status: accepted
date: "2026-12-17"
areas: [agent, runner, security]
keywords: [サンドボックス, 隔離, 隔離の境界, bubblewrap, Codex, Claude Code, Bash, danger-full-access, workspace-write, コンテナ, Cloudflare Containers, dev server, localhost, runner.cjs, 二重の隔離]
paths:
  - apps/runner/Dockerfile
  - apps/runner/src/codex-agent.ts
  - apps/runner/src/claude-agent.ts
  - apps/runner/src/egress.ts
symbols: [sandboxAvailable, createFileGuard, startEgressProxy]
supersedes: []
decided_by: suzuki3jp
---

# Agent のサンドボックスを使わず、Session の Cloudflare コンテナを唯一の隔離の境界にする

## 決定

Codex・Claude Code が持つサンドボックスを使わない。Agent のコマンドは、エンジンの隔離を通さず、Session の Cloudflare コンテナの中でそのまま動かす。隔離の境界は Session ごとの Cloudflare コンテナだけとする。

- Codex・Claude Code の両方、すべての Turn に適用する。Agent が Bash などで起動した dev server にも、同じコンテナのほかのコマンドやプロセスから `localhost` で届く。
- サンドボックスを補っていた Tailos 側の制限も外す。Claude Code のファイル操作のツールを作業ツリーに限る hook と、返答を短く書き直すときに Codex を読み取り専用の隔離で動かす指定をなくす。
- 緩和策として、Runner の本体（`/app/runner.cjs`）を root の所有にし、Agent のコマンドから書き換えられないようにする。

## 理由

Session の外への被害は、コンテナと、認証情報をコンテナの外で差し込む仕組みで防いでいる（[外部通信の判断](PDR-20261217-agent-egress-container.md)）。エージェントのサンドボックスは、その内側をもう一度制限しているだけで、守っているのは同じ Session の中のファイルとプロセスである。そこを書き換えられても、被害はその Session の中に留まる。コンテナに残る秘密も、その Run に限られる（suzuki3jp/tailos#159）。対象リポジトリの hook は、もともとサンドボックスの外で動いている。

一方で二重の隔離は、Agent が人間と同じように作業する妨げになっていた。Claude Code のサンドボックスでは、コマンドごとに `localhost` が分かれ、起動した dev server にブラウザからも次のコマンドからも届かない。Codex では、書き込み範囲の外にあるファイルを編集できない。

Runner の本体を root の所有にするのは、Runner を書き換えられると Turn の結果や返答を偽られ、利用者が Tailos の表示を信頼できなくなるためである。Agent が Runner の本体を書き換える必要はないので、制限しても Agent の自由度は下がらない。

## 範囲と例外

- Agent の会話の記録と、作業の引き継ぎ用の状態（`/app/git-state`）は、Runner と同じユーザーが書くので、Agent のコマンドからも書き換えられる。これは受け入れる。
- 次の判断のサンドボックスに関する記述は、それをなくした後継に置き換えた。
  - [Turn の権限の判断](PDR-20261217-turn-permissions-container.md)
  - [Claude Code のツールの判断](PDR-20261217-claude-tools-container.md)
  - [対象リポジトリの設定の判断](PDR-20261217-repository-settings-container.md)
  - [外部通信の判断](PDR-20261217-agent-egress-container.md)
- [公開の判断](PDR-20261129-agent-git-publication-no-modes.md) の「サンドボックスが git の管理ディレクトリにも書き込めるようにする」は、サンドボックスを使わないので意味を失う。

## 選択肢と影響

- サンドボックスを残し、dev server だけを Runner のツールで外に出す案: 二重の隔離が残り、Agent は `npm run dev` の代わりに専用のツールを覚える必要がある。採らない。
- Claude Code の `sandbox.excludedCommands` で決まったコマンドだけを外に出す案: パターンの照合で抜け道を作るだけで、`cd` などを含む呼び出しは黙ってサンドボックスの中で動く。採らない。
- 不利益: Agent が外から操られた場合（ブラウザで開いた外部サイトや、Issue に仕込まれた指示など）、そのコマンドは作業ツリーの外のファイルや、Runner と同じユーザーのプロセスにも届く。被害はその Session の中に留まる。
