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
- 送信の内容と結果は[ホームの入力](PDR-20261129-home-message-start-no-modes.md)と同じにする。送信のたびに新しい Session と Run を作り、成功したらその Session の画面へ移動する。

## 理由

ホームの Project の選択は画面を開いている間だけ保持され、特定の Project を選んだ状態の画面へリンクできない。URL に Project を持たせると、Project を指定したリンクから入力を始められ、再読み込みや共有でも選択が変わらない。

## 範囲と例外

対象はこのページだけ。ホームの Project の選択は、先頭を初期値とする画面内の状態のまま変えない。`project` には秘密情報を含まない Project の ID だけを入れ、閲覧や送信の権限は従来どおり API が所有者で判定する。

## 未決事項

次の扱いは実装時の選択で、合意は確認していない。

- `project` がない場合は、ホームと同じく先頭の Project を選ぶ。
- `project` が選べる Project にない場合は、どれも選ばず送信を止め、選び直すよう案内する。先頭の Project に置き換えると、URL と違うリポジトリで Run が動くため。
