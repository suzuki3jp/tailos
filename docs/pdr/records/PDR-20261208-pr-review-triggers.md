---
schema: 1
id: PDR-20261208-pr-review-triggers
key: routine.trigger.pr-review
status: unverified
date: "2026-12-08"
areas: [triggers, github, sessions]
keywords: [PR, レビュー, opened, synchronize, issue_comment]
paths:
  - apps/api/src/application/triggers/github-event.ts
  - apps/api/src/application/routines/dispatch-issue.ts
  - packages/core/src/runner.ts
symbols: [parseGithubEvent, githubJobContext]
supersedes: []
---

# PR のイベントからレビュー用 Routine を起動する

## 決定

Routine の起動条件に、PR の作成、コミット更新、会話コメントの追加を用意する。既存の許可ユーザー設定を適用し、Bot からのイベントを除外する。

## 範囲と例外

GitHub の `pull_request.opened`、`pull_request.synchronize`、PR 上の `issue_comment.created` を受け付ける。配送の再試行とコメント ID の重複は、既存の受け付けと Session キューで処理する。Run には PR 番号を渡し、コメント起点ではリンクを入力に添える。レビュー対象は取得時点の PR で、既定の指示は Session に結果を返す。イベントの細かな範囲と既定のレビュー出力先について人間の合意は未確認。

## 理由

コミット更新を起点に差分を再確認できる。コメントへの参照と PR 番号を受け渡すことで、PR 本文や任意のコメントを自動で指示に展開せずに対象を確認できる。Bot を除外することで、Bot の出力が新たなレビューを起動することを防ぐ。
