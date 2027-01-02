---
schema: 1
id: PDR-20270102-sidebar-project-sessions-keep-expanded
key: web.sidebar.project-sessions
status: accepted
date: "2027-01-02"
decided_by: suzuki3jp
areas: [web, sessions, projects]
keywords: [サイドバー, Project ごとのセッション, プロジェクト別, セッション一覧, 新規セッション, 5件, See more, もっと見る, 追加読み込み, ページング, ホバー, 同名セッション, 展開の維持, 画面移動, refetch]
paths:
  - apps/web/src/widgets/page-shell/**
  - apps/web/src/entities/session/api/**
  - apps/web/src/app/home-data.ts
  - apps/web/src/app/providers.tsx
  - apps/web/src/widgets/start-session/**
symbols: [SidebarProjects, projectSessionsQueryOptions, shownPagesQueryOptions, readsMorePages, keepShownSessions, refreshShownSessions, prefetchSidebar, invalidateSessionLists]
supersedes: [PDR-20261228-sidebar-project-sessions-see-more]
---

# サイドバーの Project ごとの Session を See more で5件ずつ広げ、画面を移っても広げた表示を縮めない

## 決定

サイドバーを持つ全画面で、ナビゲーションと [Recent Sessions](PDR-20261228-sidebar-recent-sessions-sign-in.md) の間に、アカウントのすべての Project を Project 一覧 API の順に並べる。

- 各 Project の名前の下に、その Project の Session のうち、Routine 由来を除いて更新順で最初の 5 件を表示する。Session がない Project も名前を表示する。
- その Project にまだ表示していない Session があるときは、一覧の最下部に「See more」を置く。押すたびに続きの 5 件を API から取得して一覧の末尾に加える。続きがなくなったら「See more」を表示しない。
- 「See more」で広げた件数は、一覧の更新や、サイドバーを持つ別の画面への移動でも保つ。移動先の画面が最初の 5 件だけを読み込んでも、広げた一覧を表示したまま裏で全件を読み直し、揃ってから一度に差し替える。ブラウザーでページを読み込み直すと最初の 5 件に戻る。
- 「See more」の取得中に一覧の更新が重なって取得が取り消されても、押した操作は取り消さない。更新後の一覧から、広げた件数まで続きを読み直す。
- 各 Project の名前の行に、その Project を選んだ[新規 Session のページ](PDR-20261225-new-session-page.md)へのリンクを置く。開いただけでは Session を作成しない。
- リンクは名前の行にホバーするまで見せない。キーボードでフォーカスしたときと、ホバーできない端末では表示する。
- 5 件ずつ Project ごとに API から取得し、Routine 由来の Session は件数上限を適用する前に除外する。アカウント全体の一覧を画面側で Project に振り分けない。
- Recent Sessions と、サイドバー上部の Project の選択は残す。

取得に失敗した場合は、失敗した Project の下だけに再試行の操作を示す。続きの取得に失敗したときは、表示済みの Session を残したまま、続きの取得をやり直せるようにする。未認証のときは表示せず、[ログインの導線](PDR-20261228-sign-in-routing.md)に従って `/sign-in` へ移動する。

## 理由

Recent Sessions は所属先を示さないため、複数の Project に似た名前の Session があると見分けられない。Project の名前の下にまとめれば所属先が分かり、同じ場所からその Project の作業を始められるので、新規 Session のページで Project を選び直す手間もなくなる。

アカウント全体の一覧は最初のページが 50 件までなので、画面側で振り分けると、しばらく更新のない Project の Session が欠け、Session がないように見える。Project ごとに取得すれば、ほかの Project の更新量に左右されない。

Project の数だけ一覧が並ぶため、1 つの Project が場所を取りすぎないよう最初は 5 件に抑える。一方で 5 件に固定すると、少し前の Session に戻るにはサイドバーを離れて Recent Sessions やホームの一覧を探す必要があった。最下部の「See more」で同じ Project の続きを 5 件ずつ広げれば、初期表示の量を保ったまま、その Project の古い Session にサイドバーから戻れる。「See more」は古い Session を開くために使うので、開いた先の画面で一覧が 5 件に戻ると、開いた Session がサイドバーから消え、続けて近くの Session を開くたびに押し直すことになる。そのため画面を移っても広げた件数を保つ。最終的な件数が同じでも、途中で 5 件に縮んで段階的に伸びると、押していない「See more」が押されたように見え、選ぼうとした Session の位置も動くので、読み直しの途中も表示を縮めない。Run の進行や既読で一覧は頻繁に更新されるので、更新と重なっても押した操作を失わないようにする。Routine の実行でこの枠が埋まらないよう、Recent Sessions と同じ条件で表示対象を絞る。

## 範囲と例外

対象は Web のサイドバー（狭い画面でナビゲーションから開くサイドバーを含む）。Project に紐づかない、表示対象の Session は Recent Sessions だけに表示する。Routine 由来の Session は「See more」でも表示せず、ホーム本文や Routine 詳細から引き続き開ける。サイドバー上部の Project の選択は、「Routines」のリンク先とホームの入力欄に引き続き使い、この一覧は絞り込まない。

「See more」で広げた一覧を畳む操作は設けない。広げた件数に上限は設けず、続きがある限り 5 件ずつ取得できる。

## 選択肢と影響

Recent Sessions の各項目に Project 名を添える案は、Project ごとの作業を続けて探しにくく、新規 Session の入口も置けないため採用しない。Recent Sessions を置き換える案は、Project をまたいで最近の会話へ戻る手段がなくなるため採用しない。最初から多くの件数を表示する案は、Project が多いとサイドバーが長くなりすぎるため採用しない。移動先が読み込んだ最初の 5 件をすぐ表示し、続きを順に読み直す案は、最初の 5 件が早く新しくなるが、表示が縮んで伸び直すため採用しない。移動先の最初の 5 件を手元の続きとつなげる案は、順位が変わった Session が境目で抜けるため採用しない。画面を移ったら最初の 5 件に戻す案は、「See more」から開いた Session がサイドバーで見えなくなるため採用しない。

不利益として、サイドバーの初期取得は Project の数だけ増え、Project 一覧の取得後に始まるため、初期表示の待ち時間が API 1 往復分延びる。広げた一覧を更新するときは、読み込み済みのページ数だけ API を順に呼ぶ。広げた状態で画面を移ると、全件を読み直すまで、移動前の一覧が最新でないまま表示される。新しい Session を作成したときは、一覧の更新を待たずにその Session を開く。

## 再検討条件

Project が増えて初期取得が遅くなった場合や、サイドバーで目的の Project を探しにくくなった場合は、一括で取得する API や、表示する Project の絞り込みを検討する。広げた一覧の更新が遅くなった場合は、畳む操作や更新時に最初の 5 件へ戻す扱いを検討する。
