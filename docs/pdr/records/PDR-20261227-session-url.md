---
schema: 1
id: PDR-20261227-session-url
key: web.session.url
status: accepted
date: "2026-12-27"
decided_by: suzuki3jp
areas: [web, sessions, api]
keywords: [Session, URL, パス, リダイレクト, Project ID, セッション画面]
paths:
  - apps/web/src/app/**/sessions/**
  - apps/web/src/shared/lib/session-path.ts
  - apps/web/src/_pages/session-detail/index.server.ts
symbols: [sessionPath, prefetchSession]
supersedes: []
---

# Session 画面の URL を Project によらず `/sessions/{sessionId}` にする

## 決定

Session 画面の URL は、Project の有無によらず `/sessions/{sessionId}` とする。Web の画面内のリンクと、送信後の移動先もこの URL を使う。

これまでの `/{projectId}/sessions/{sessionId}` は、`/sessions/{sessionId}` へ恒久リダイレクト（308）する。

## 理由

Session ID だけで Session は一意に決まり、属する Project は保存済みの Session から分かる。URL に Project ID を含めなくても、同じ画面を表示できる。

以前の URL は GitHub の Issue コメントなどに残っているため、開けなくならないようリダイレクトする。

## 範囲と例外

- 閲覧できるのは Session の所有者だけ。所有者でない場合と存在しない場合は、同じ「見つかりません」を表示する。
- リダイレクトは URL の Project ID を照合しない。以前は Session の Project と異なる ID の URL を「見つかりません」としていたが、今後はその Session の画面へ移動する。閲覧の可否は移動先で所有者を照合して決める。
- 画面を開いた後の更新の受信・履歴の追加取得・メッセージの送信は、保存済みの Project ID を使う Project 単位の API のままとし、所有者と Project ID の両方を照合する。
- Project を持たない以前の Session は、同じ URL でこれまでの Session 詳細の表示を維持する。
- 取得に失敗したときは、画面の枠の中に失敗と再試行を表示する。
- `/{projectId}/routines` など、Session 以外の Project の URL は変えない。
- 新しい Session を始める `/sessions/new` は別のページとして残る（[専用ページの判断](PDR-20261225-new-session-page.md)）。

## 選択肢と影響

以前の URL を残して両方で画面を表示する案は、同じ Session に URL が二つできるため採用しない。URL だけでは Project を判別できなくなる。
