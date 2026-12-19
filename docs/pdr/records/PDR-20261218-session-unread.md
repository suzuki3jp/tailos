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
  - apps/api/migrations/0017_session_seen.sql
  - apps/api/src/infrastructure/d1/sessions.ts
  - apps/web/src/_pages/session-detail/**
  - apps/web/src/entities/session/**
symbols: [SessionRow, SidebarRecentSessions]
supersedes: []
---

# セッションごとに既読にした更新時刻を記録して未読を判定する

## 決定

詳細画面に表示した版の updated_at が保存中の版と一致するとき、その updated_at を sessions.last_seen_at に保存する。last_seen_at が NULL または updated_at より古ければ未読とする。
移行時に既存セッションの last_seen_at を各行の updated_at で初期化する。移行後に作成したセッションは NULL（未読）から始める。

## 理由

実行状態だけでは利用者が更新を確認したか分からない。現在は閲覧者が所有者一人なのでセッション単位で記録できる。
Run の完了時刻を計算してからデータベースに反映するまでに閲覧が入ることがある。閲覧時の時計を使うと未表示の完了結果まで既読になるため、表示した版の更新時刻を使う。
移行前の閲覧履歴は残っていないため、過去のセッションが一斉に未読になるのを避け、移行後の更新から未読として知らせる。

## 範囲と例外

[ホーム](PDR-20261117-home-api-integration.md)で未読情報がなかった時期の表示保留を解除し、ホームと[サイドバー](PDR-20261218-sidebar-recent-sessions.md)に適用する。[Routine 詳細](PDR-20261128-routine-pages.md)の一覧では引き続き未読マークを表示しない。詳細画面の事前取得では閲覧を記録しない。閲覧によって一覧の更新順は変えない。

## 選択肢と影響

セッション単位の記録では複数の閲覧者を区別できない。共有機能を導入するときに利用者別の保存を再検討する。
