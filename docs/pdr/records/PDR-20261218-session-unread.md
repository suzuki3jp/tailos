---
schema: 1
id: PDR-20261218-session-unread
key: sessions.unread
status: accepted
date: "2026-12-18"
decided_by: suzuki3jp
areas: [web, sessions]
keywords: [未読, 既読, unread, last_seen_at, updated_at]
paths:
  - apps/api/src/infrastructure/d1/sessions.ts
  - apps/web/src/_pages/session-detail/**
  - apps/web/src/entities/session/**
symbols: [SessionRow, SidebarRecentSessions]
supersedes: []
---

# セッションごとに最終閲覧時刻を記録して未読を判定する

## 決定

sessions に最終閲覧時刻を保存し、閲覧記録がない場合と更新時刻が最終閲覧時刻より新しい場合に未読マークを表示する。

## 理由

実行状態だけでは利用者が更新を確認したか分からない。現在は閲覧者が所有者一人なのでセッション単位で記録できる。

## 範囲と例外

ホームとサイドバーなどのセッション一覧で使う。詳細画面の事前取得では閲覧を記録しない。閲覧によって一覧の更新順は変えない。

## 選択肢と影響

セッション単位の記録では複数の閲覧者を区別できない。共有機能を導入するときに利用者別の保存を再検討する。
