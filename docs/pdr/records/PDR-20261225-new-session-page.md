---
schema: 1
id: PDR-20261225-new-session-page
key: web.sessions.new-page
status: accepted
date: "2026-12-25"
areas: [web, sessions, projects]
keywords: [新しいセッション, 新規セッション, セッション作成, sessions/new, project クエリ, 検索パラメーター, URL, nuqs, Project 選択, 入力欄]
paths:
  - apps/web/src/app/sessions/new/**
  - apps/web/src/_pages/new-session/**
  - apps/web/src/widgets/start-session/**
symbols: [NewSessionPage, ProjectSearchParam, StartSessionComposer]
supersedes: []
decided_by: suzuki3jp
---

# 新しい Session を始める専用ページを設け、対象の Project を URL で示す

## 決定

`/sessions/new?project={projectId}` に、新しい Session を始めるための入力欄だけを置いたページを設ける。

- 送信先の Project は URL の `project` で決める。ページ内で Project を選び直すと、`project` も選んだ Project の ID に変わる。
- `project` がない場合と、`project` が選べる Project にない場合は、先頭の Project を選ぶ。
- 送信の内容と結果は[ホームの入力](PDR-20261129-home-message-start-no-modes.md)と同じにする。送信のたびに新しい Session と Run を作り、成功したらその Session の画面へ移動する。

## 理由

ホームの Project の選択は画面を開いている間だけ保持され、特定の Project を選んだ状態の画面へリンクできない。URL に Project を持たせると、Project を指定したリンクから入力を始められ、再読み込みや共有でも選択が変わらない。

現在の Session は必ず Project に属し、送信には Project が要る。そのため、URL から Project が決まらない場合は、ホームの初期値と同じ先頭の Project を当面の既定とする。

## 範囲と例外

対象はこのページだけ。ホームの Project の選択は、先頭を初期値とする画面内の状態のまま変えない。`project` には秘密情報を含まない Project の ID だけを入れ、閲覧や送信の権限は従来どおり API が所有者で判定する。

## 選択肢と影響

`project` が見つからない場合に何も選ばず送信を止める案は採用しない。不利益として、古いリンクや誤ったリンクから開くと、URL と異なる Project が選ばれる。送信先は入力欄の Project の表示で確認できる。

## 再検討条件

Project に紐づかない Session を作れるようにする予定がある。作れるようになったら、`project` がない場合と見つからない場合の既定を、先頭の Project から Project に紐づかない Session に変える。
