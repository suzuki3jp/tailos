---
schema: 1
id: PDR-20261228-sidebar-recent-sessions-sign-in
key: web.sidebar.recent-sessions
status: accepted
date: "2026-12-28"
decided_by: suzuki3jp
areas: [web, sessions]
keywords: [サイドバー, Recent Sessions, 最近のセッション, 未読, unread, 10件, セッション一覧]
paths:
  - apps/web/src/widgets/page-shell/ui/**
  - apps/web/src/entities/session/**
  - apps/web/src/app/home-data.ts
symbols: [SidebarRecentSessions, accountSessionsQueryOptions]
supersedes: [PDR-20261225-sidebar-recent-sessions-routine-filter]
---

# サイドバーの Recent Sessions に Routine 由来を除いた Session を最大10件表示する

## 決定

サイドバーを持つ全画面で、ナビゲーションとアカウント表示の間に「Recent Sessions」を表示する。

- 対象はアカウント全体の Session とし、GitHub トリガーやスケジュールで起動する Routine で作られた Session を除く。選択中の Project では絞り込まない。一覧 API の更新順で、重複を除いた先頭 10 件までを表示する。
- 各項目は Session 詳細へのリンクで、タイトルを 1 行に収め、収まらない分は省略記号で示す。表示中の Session の項目を強調する。
- [セッションの既読位置](PDR-20261218-session-unread.md)に基づき、一覧 API が未読と判定した項目にマークを表示する。Run の状態から未読を推測しない。
- 追加取得の操作は設けない。未認証のときは一覧を表示せず、[ログインの導線](PDR-20261228-sign-in-routing.md)に従って `/sign-in` へ移動する。取得に失敗したときは再試行の操作を示す。
- サイドバーの「Sessions」項目のリンク先は変更しない。

アカウントホーム本文の Recent Sessions の件数は[ホームの判断](PDR-20261118-home-recent-sessions-limit.md)のまま 5 件とする。

## 理由

Session 詳細の右側にあったセッション一覧をやめ、どの画面からも最近の会話へ移動できるよう一覧をサイドバーへ移す。Project で絞り込むと、別の Project の会話へ移るたびに Project を切り替える必要があるため、まずはアカウント全体を対象にする。サイドバーは常に表示されるため、件数を 10 件に抑えてナビゲーションとアカウント表示を圧迫しないようにする。

Routine の実行で一覧の枠が埋まると、利用者が自分で始めた会話に戻りづらくなる。表示対象をページング前に絞り込むことで、Routine の実行が続いても対象の Session を更新順で最大 10 件表示できる。未読の判定には閲覧履歴などの新しいデータが必要で、Run の状態は既読とは別の事実なので推測に使わない。閲覧データが利用可能になったため、ホームと同じ判定を使う。

## 範囲と例外

対象は Web のサイドバー（狭い画面でナビゲーションから開くサイドバーを含む）。初期表示ではサーバーで絞り込み済みの一覧を取得する。ホーム本文と Routine 詳細では従来の条件で Session を表示し、Session 詳細への直接アクセスも維持する。

## 選択肢と影響

Project 単位の一覧は、Project ごとの会話を追いやすいが Project をまたぐ移動に手間がかかるため採用しない。サイドバーを持つ管理画面でも Session 一覧を取得するようになり、初期表示の取得が一件増える。
