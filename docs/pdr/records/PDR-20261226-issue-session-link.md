---
schema: 1
id: PDR-20261226-issue-session-link
key: notifications.issue-session-link
status: accepted
supersedes: [PDR-20261123-issue-session-link]
date: "2026-12-26"
decided_by: task-requester
areas: [notifications, sessions]
keywords: [Issue コメント, セッションリンク]
paths:
  - apps/api/src/application/notifications/issue-comment.ts
  - apps/api/src/infrastructure/d1/issue-notifications.ts
  - apps/web/src/shared/lib/session-path.ts
---

# Issue コメントから Project のセッション画面を開く

## 決定

GitHub Issue に投稿する「セッションを開く」リンクは、`/sessions/{sessionId}` を指す。

## 理由

Session ID から所属 Project を特定できるため、詳細 URL を Session ID だけで統一する。既存のリンクも引き続き使えるように、旧 URL `/{projectId}/sessions/{sessionId}` は新 URL にリダイレクトする。

Issue から会話を開くと、その会話と同じ Project のセッション一覧も表示できる。

## 範囲と例外

実行状態の通知と計画への返信に適用する。Project の有無を問わず同じ形式を使う。
