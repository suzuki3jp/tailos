---
schema: 1
id: PDR-20261208-pr-review-triggers
key: routine.trigger.pr-review
status: accepted
date: "2026-12-08"
areas: [triggers, github, sessions]
keywords: [PR, レビュー, opened, synchronize, issue_comment]
paths:
  - apps/api/src/application/triggers/github-event.ts
  - apps/api/src/application/routines/dispatch-issue.ts
  - packages/core/src/runner.ts
symbols: [parseGithubEvent, githubJobContext]
supersedes: []
decided_by: suzuki3jp
---

# PR のイベントからレビュー用 Routine を起動する

## 決定

Routine の起動条件に PR の作成、コミット更新、コメント、コメント削除を用意する。操作した送信者を許可リストと照合する。Bot にも同じ規則を適用する。起動後の処理は利用者が設定した Routine の指示で決まる。

## 範囲と例外

| 起動条件 | GitHub イベント |
| --- | --- |
| opened | `pull_request.opened` |
| updated | `pull_request.synchronize` |
| commented | PR 上の `issue_comment.created / edited`、`pull_request_review_comment.created / edited`、本文付きの `pull_request_review.submitted` と `pull_request_review.edited` |
| comment-deleted | PR 上の `issue_comment.deleted` と `pull_request_review_comment.deleted` |

Webhook の受付時に、ペイロードで open の PR だけを対象とする。クローズ・マージ済みの PR へのイベントでレビュー用 Routine が起動することを防ぐ。レビュー本文を空にする編集も対象に含める。PR と Routine の組み合わせで Session を再利用し、実行中は順番待ちにする。source、Project、Routine、配送 ID の組み合わせで同一配信の再送を除外する。Run には PR 番号、イベントと action、操作した送信者を渡す。コメントまたはレビューには投稿者、ID、URL、本文を付け、編集前本文は配送に含まれる場合に渡す。イベント情報は Routine の指示と分けて入力する。

## 理由

Bot が作成・更新した PR も、運用者が許可していればレビューできる。操作した送信者を照合することで、他者のコメントの編集・削除にも同じ権限判定を適用できる。削除を独立した起動条件にすると、投稿・編集とは異なる処理を設定できる。配送 ID で重複を判定することで、同じコメントの複数回の編集と削除をそれぞれ届けられる。
