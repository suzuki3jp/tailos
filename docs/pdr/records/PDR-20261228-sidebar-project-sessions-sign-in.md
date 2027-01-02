---
schema: 1
id: PDR-20261228-sidebar-project-sessions-sign-in
key: web.sidebar.project-sessions
status: superseded
date: "2026-12-28"
decided_by: suzuki3jp
areas: [web, sessions, projects]
keywords: [サイドバー, Project ごとのセッション, プロジェクト別, セッション一覧, 新規セッション, 5件, ホバー, 同名セッション]
paths:
  - apps/web/src/widgets/page-shell/**
  - apps/web/src/entities/session/api/**
  - apps/web/src/app/home-data.ts
symbols: [SidebarProjects, projectSessionsQueryOptions, prefetchSidebar, invalidateSessionLists]
supersedes: [PDR-20261225-sidebar-project-sessions-routine-filter]
---

# サイドバーに Project ごとの Session を最大5件表示し、その Project の新規 Session を開けるようにする

## 決定

サイドバーを持つ全画面で、ナビゲーションと [Recent Sessions](PDR-20261228-sidebar-recent-sessions-sign-in.md) の間に、アカウントのすべての Project を Project 一覧 API の順に並べる。

- 各 Project の名前の下に、その Project の Session のうち、Routine 由来を除いて更新順で最大 5 件表示する。Session がない Project も名前を表示する。
- 各 Project の名前の行に、その Project を選んだ[新規 Session のページ](PDR-20261225-new-session-page.md)へのリンクを置く。開いただけでは Session を作成しない。
- リンクは名前の行にホバーするまで見せない。キーボードでフォーカスしたときと、ホバーできない端末では表示する。
- 5 件は Project ごとに API から取得し、Routine 由来の Session は件数上限を適用する前に除外する。アカウント全体の一覧を画面側で Project に振り分けない。
- Recent Sessions と、サイドバー上部の Project の選択は残す。

取得に失敗した場合は、失敗した Project の下だけに再試行の操作を示す。未認証のときは表示せず、[ログインの導線](PDR-20261228-sign-in-routing.md)に従って `/sign-in` へ移動する。

## 理由

Recent Sessions は所属先を示さないため、複数の Project に似た名前の Session があると見分けられない。Project の名前の下にまとめれば所属先が分かり、同じ場所からその Project の作業を始められるので、新規 Session のページで Project を選び直す手間もなくなる。

アカウント全体の一覧は最初のページが 50 件までなので、画面側で振り分けると、しばらく更新のない Project の Session が欠け、Session がないように見える。Project ごとに取得すれば、ほかの Project の更新量に左右されない。

Project の数だけ一覧が並ぶため、1 つの Project が場所を取りすぎないよう 5 件に抑える。Routine の実行でこの枠が埋まらないよう、Recent Sessions と同じ条件で表示対象を絞る。

## 範囲と例外

対象は Web のサイドバー（狭い画面でナビゲーションから開くサイドバーを含む）。Project に紐づかない、表示対象の Session は Recent Sessions だけに表示する。Routine 由来の Session はホーム本文や Routine 詳細から引き続き開ける。サイドバー上部の Project の選択は、「Routines」のリンク先とホームの入力欄に引き続き使い、この一覧は絞り込まない。

## 選択肢と影響

Recent Sessions の各項目に Project 名を添える案は、Project ごとの作業を続けて探しにくく、新規 Session の入口も置けないため採用しない。Recent Sessions を置き換える案は、Project をまたいで最近の会話へ戻る手段がなくなるため採用しない。

不利益として、サイドバーの初期取得は Project の数だけ増え、Project 一覧の取得後に始まるため、初期表示の待ち時間が API 1 往復分延びる。5 件より古い Session は、Recent Sessions かホームの一覧から開く必要がある。

## 再検討条件

Project が増えて初期取得が遅くなった場合や、サイドバーで目的の Project を探しにくくなった場合は、一括で取得する API や、表示する Project の絞り込みを検討する。
