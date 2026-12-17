---
schema: 1
id: PDR-20261217-claude-tools-container
key: agent.claude.plan-mode-commands
status: accepted
date: "2026-12-17"
areas: [agent, plan]
keywords: [Claude Code, plan, 計画, 読み取り専用, コマンド, Bash, Edit, Write, ツール, サンドボックス]
paths: [apps/runner/src/claude-agent.ts]
symbols: [ExecutionMode]
supersedes: [PDR-20261129-claude-tools-every-turn]
decided_by: suzuki3jp
---

# Claude Code には、リポジトリを持つどの Turn にも同じツールを渡す

## 決定

Claude Code でリポジトリを持つ Turn を実行するときは、計画の Routine かどうかによらず、ファイルの読み取り・検索・編集・書き込み、Bash、Skill、Tailos の GitHub 参照ツールを渡す。Bash はサンドボックスを使わずに実行する（[Agent のサンドボックスの判断](PDR-20261217-agent-sandbox-container-boundary.md)）。

## 理由

[以前の判断](PDR-20261114-005.md) では、計画の Turn が作業ディレクトリを変更しないことを、コマンドを渡さないことで保証していた。計画と実装のモードをなくし、Turn の権限を Routine で絞らないことにしたので（[Turn の権限の判断](PDR-20261217-turn-permissions-container.md)）、計画の Turn だけツールを減らす理由がなくなった。

ツールを減らしたままでは、計画の Agent が `git log` や依存関係の状態、既存のテストの結果を根拠にできず、既定のプロンプトが求める `gh issue comment` での返信もできない。同じ依頼でも Codex と Claude で計画の根拠に差が出ていた。

## 範囲と例外

リポジトリを持つ Claude Code の Turn に適用する。リポジトリを持たない Turn に渡すツールは変えない。どちらの Turn も、ファイル操作のツールの範囲は [Agent のサンドボックスの判断](PDR-20261217-agent-sandbox-container-boundary.md) に従う。

[前の判断](PDR-20261129-claude-tools-every-turn.md) の後継として、Bash をサンドボックスの中で実行する記述と、サンドボックスを使えない環境で Turn を始めない記述をなくす。それ以外は前の判断を引き継ぐ。

## 選択肢と影響

- **計画の Routine だけツールを減らし続ける案:** Routine によって権限を変えることになり、Turn の権限の判断と合わない。採用しない。

不利益として、Claude Code の計画の Agent も作業ツリーを書き換え得る。
