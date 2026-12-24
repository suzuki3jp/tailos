---
schema: 1
id: PDR-20261225-issue-comment-routines
key: planning.issue-conversation
status: accepted
date: "2026-12-25"
areas: [triggers, sessions, github]
keywords: ["@tailos", "@tailos plan", plan, 計画, 計画会話, コマンド語, Routine, issue_comment, Issue コメント, コメント, Session, 順番待ち, inbox, 案内, issue_guidance, 既定のプロンプト, Bot, 許可ユーザー]
paths:
  - apps/api/src/application/triggers/github-event.ts
  - apps/api/src/application/routines/**
  - apps/api/src/application/notifications/**
  - apps/api/src/presentation/http/handlers/github-webhook/**
  - apps/api/src/infrastructure/d1/session-inbox.ts
  - apps/api/src/infrastructure/d1/projects.ts
  - apps/web/src/_pages/projects/ui/routine-panel.tsx
  - apps/web/src/_pages/routines/**
symbols: [parseGithubEvent, dispatchIssueEvent, commentTrigger, issueGuidance]
supersedes: [PDR-20261129-planning-routine-writable]
decided_by: suzuki3jp
---

# Issue のコメントの Trigger は `@tailos` なしで反応し、計画の仕組みを Tailos に持たない

## 決定

Tailos は「計画」という機能を持たない。`@tailos plan` のコマンド語、計画の既定のプロンプト、計画の始め方の案内をなくす。Issue のコメントは、ほかの GitHub イベントと同じ Trigger の一つとして残す。

- **起動の条件:** open な Issue に新しいコメントが付いたら、Issue のコメントを Trigger に持つ有効な Routine のうち、投稿者を許可しているものをすべて起動する。コメントに `@tailos` やコマンド語は要らず、本文の書き方で起動するかどうかを変えない。
- **処理:** コメントの全文を、書き換えずに Session へのメッセージとして渡す。計画するか、実装するか、返信しないかは、利用者が書いた Routine のプロンプトで決まる。
- **Session:** Routine と Issue の組ごとに 1 つの Session を続ける。作業中に届いたコメントは順番待ちにし、1 件ずつ Turn にする（[Routine の受付の判断](PDR-20261124-issue-routine-dispatch.md)）。最後に使われた Session を選ぶ規則はなくす。
- **既定のプロンプト:** Settings で Issue のコメントを選んでも、プロンプトは空欄にする。Project の一括取り込みでは、計画の Routine を作らない。

## 理由

何をするかは Agent がプロンプトに沿って決め、ワークフローをハーネスに組み込まないと決めている（[Turn の権限の判断](PDR-20261217-turn-permissions-container.md)）。計画のコマンド語・既定のプロンプト・案内は、計画というワークフローを Tailos が用意する形で残っていて、この方針に合わない。

`@tailos` を必須にしたり、本文からコマンドを読み取ったりすると、どのコメントに応えるかを Tailos が決めることになる。PR のコメントの Trigger は、本文によらず許可ユーザーのコメントで起動する。Issue のコメントも同じ規則にすれば、利用者は「`@tailos` で始まるコメントにだけ応える」といった条件もプロンプトに書ける。

## 範囲と例外

- 次のコメントでは起動しない: 編集と削除、closed の Issue、許可ユーザー以外の投稿、Bot の投稿。PR 上のコメントは [PR のイベントの判断](PDR-20261208-pr-review-triggers.md) に従う。
- **Bot を除く理由:** Tailos は Turn ごとに状態コメントを Issue に投稿し、Agent も gh で返信する。どちらも Bot の投稿なので、Bot で起動すると、自分のコメントで起動し続ける。PR のコメントと違い、許可リストに Bot を書いても起動しない。
- **既存の計画の Routine:** 利用者の Routine としてそのまま残し、名前・プロンプト・許可ユーザー・有効か無効かを書き換えない。保存済みの Trigger と変更履歴にある `command` は、読み込むときに無視する。変更前のコードは `command` のない Trigger を読めず、その Project の Routine をすべて扱えなくなるため、ロールバックや公開中の Preview に備えて、保存するときは `command: "plan"` を付けたままにする。有効なら、以後は `@tailos` のないコメントでも起動する。
- **計画の旧既定プロンプト:** Session に残っている古い計画の指示を、実行時に新しい文へ差し替えることをやめる。保存された指示のまま続ける。
- **案内:** 送信待ちの案内は送らない。`issue_guidance` テーブルは、参照するコードが本番と公開中の Preview からなくなった後の migration で削除する。
- 過去の計画の Run の結果は、今までどおり画面に表示する。
- 次の点は [前の判断](PDR-20261129-planning-routine-writable.md) から引き継ぐ。delivery とコメント ID の両方で重複を除く。受付時の Issue のタイトルと本文から内容ハッシュを作る。返信は Agent が gh で投稿し、アプリは Turn ごとの状態コメントだけを投稿する。

採択済みの記録のうち、次の記述はこの判断で置き換える。それぞれのほかの内容は変えない。

- [Turn の権限の判断](PDR-20261217-turn-permissions-container.md): 計画の進め方を既定のプロンプトに置くこと、`@tailos plan` のコマンド語と起動の規則を変えないこと、既定の計画プロンプトについての未決事項。
- [実行モデルの判断](PDR-20261129-execution-model-no-modes.md): `@tailos plan` を Routine の例とする記述。
- [Project の編集項目の判断](PDR-20261124-project-settings-routine-actors.md): 計画のコマンド語を Routine に保存する記述。
- [Home からの開始の判断](PDR-20261129-home-message-start-no-modes.md): Issue のコメントでの起動を `@tailos plan` の計画会話とする記述と、計画会話の挙動を変更しないという記述。
- [Routine の編集の判断](PDR-20261219-routine-edit-modal.md) と [Routine の閲覧の判断](PDR-20261128-routine-pages.md): コメントのコマンドの表示と、`plan` のまま変えられないという記述。

## 選択肢と影響

- **`@tailos` で始まるコメントだけに反応する案:** 普段のやり取りでは起動しない。しかし、どのコメントに応えるかを Tailos が決めることになるため採らない。
- **コマンド語を Routine ごとに決められるようにする案:** 用途ごとに起動を分けられる。しかし、同じことをプロンプトで表せるため採らない。
- **Issue のコメントでの起動をなくす案:** Issue 上で Agent と会話を続けられなくなるため採らない。

不利益として、次の点がある。

- 許可ユーザーがコメントするたびに Turn が始まる。Agent への依頼ではないコメントでも、実行時間とモデルの利用量を使い、Issue に状態コメントが付く。返信しない条件をプロンプトに書いても、Turn は始まる。
- Issue のコメントを Trigger に持つ Routine が複数あれば、1 つのコメントですべて起動する。

## 再検討条件

依頼ではないコメントで始まる Turn の利用量や状態コメントが負担になったときは、起動の条件を Trigger の設定として利用者が決められるようにするかを検討する。
