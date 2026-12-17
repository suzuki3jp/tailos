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

- Codex・Claude Code の両方、リポジトリを持たない Turn も含むすべての Turn に適用する。Agent が Bash などで起動した dev server にも、同じコンテナのほかのコマンドやプロセスから `localhost` で届く。
- リポジトリを持たない Turn では、Codex はコマンドでコンテナのどこにでも書き込める。Claude Code にはコマンドを渡さないが（[Claude Code のツールの判断](PDR-20261217-claude-tools-container.md)）、ファイル操作のツールでコンテナ全体を読める。
- サンドボックスを補っていた Tailos 側の制限も外す。Claude Code のファイル操作のツールを作業ツリーに限る hook と、返答を短く書き直すときに Codex を読み取り専用の隔離で動かす指定をなくす。
- 緩和策として、Runner の本体（`/app/runner.cjs`）を root の所有にし、Agent のコマンドからファイルを書き換えられないようにする。動いている Runner のプロセスは守らない。

## 理由

Session の外への被害は、コンテナと、認証情報をコンテナの外で差し込む仕組みで防いでいる（[外部通信の判断](PDR-20261217-agent-egress-container.md)）。エージェントのサンドボックスは、その内側をもう一度制限しているだけで、守っているのは同じ Session の中のファイルとプロセスである。そこを書き換えられても、被害はその Session の中に留まる。コンテナに残る秘密も、その Run に限られる（suzuki3jp/tailos#159）。対象リポジトリの hook は、もともとサンドボックスの外で動いている。

一方で二重の隔離は、Agent が人間と同じように作業する妨げになっていた。Claude Code のサンドボックスでは、コマンドごとに `localhost` が分かれ、起動した dev server にブラウザからも次のコマンドからも届かない。Codex では、書き込み範囲の外にあるファイルを編集できない。

Runner の本体を root の所有にするのは、ファイルを書き換えられるとスナップショットで同じ Session の後の Turn にも残り、それ以降の Turn の結果や返答まで偽られるためである。Agent が Runner の本体を書き換える必要はないので、制限しても Agent の自由度は下がらない。

守れるのはファイルだけである。動いている Runner のプロセスは Agent のコマンドと同じユーザーで動くので、Agent のコマンドからプロセスを止めたり、メモリを読み書きしたりできる可能性がある。メモリに届くかはカーネルの ptrace の制限（Yama の `ptrace_scope`）によって決まり、Cloudflare Containers での値は確認していない。届く場合、Agent はその Run の制御用の鍵を読み、その Turn の結果や返答を偽れる。偽られても被害はその Session の中に留まり、外から操られた Agent はもともと返答で嘘をつけるので、プロセスまでは守らない。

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
- Agent のコマンドを Runner とは別のユーザーで動かし、動いている Runner も守る案: Runner が Codex・Claude Code を別のユーザーで起動する仕組みが要り、二重の隔離を別の形で作り直すことになる。守れるものも同じ Session の中に限られるので採らない。
- 不利益: Agent が外から操られた場合（ブラウザで開いた外部サイトや、Issue に仕込まれた指示など）、そのコマンドは作業ツリーの外のファイルや、動いている Runner を含む同じユーザーのプロセスにも届く。被害はその Session の中に留まる。
