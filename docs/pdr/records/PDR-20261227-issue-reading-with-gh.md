---
schema: 1
id: PDR-20261227-issue-reading-with-gh
key: runner.github-context-acquisition
status: accepted
date: "2026-12-27"
areas: [runner, github, triggers]
keywords: [設定可能プロンプト, 固定prompt, label, issue_comment, githubContext, contentHash, issueContentHash, 本文の照合, ハッシュ, 全文読み取り, tailos_github_get, gh issue view, issue_changed, プロンプトインジェクション]
paths:
  - apps/api/src/application/routines/**
  - apps/api/src/infrastructure/cloudflare/runner-container.ts
  - apps/api/src/infrastructure/d1/sessions.ts
  - apps/web/src/_pages/projects/ui/routine-panel.tsx
  - apps/web/src/_pages/session-detail/**
  - packages/core/src/runner.ts
  - apps/runner/src/agent-turns.ts
  - apps/runner/src/retired-tools.ts
symbols: [githubJobContext, ExecutionContext, RunnerJob, agentPrompt, implementationPrompt, reviewPrompt, retiredToolResult]
supersedes: [PDR-20261129-routine-github-context-no-modes]
decided_by: suzuki3jp
---

# Issue と PR は Agent が gh で読み、起動時の本文との照合をやめる

## 決定

Issue や PR から起動した Turn では、Agent が `gh` で Issue・PR の内容を読む。Tailos 独自の取得ツール `tailos_github_get`（Claude Code では `mcp__tailos__github_get`）は廃止する。

- **渡すもの:** Runner は `githubContext: { kind, number }` を渡し、内容は入力に含まれていないことと、`gh` で読めること、許可されていない人が書いた可能性のある、信頼できない内容であることを伝える。Issue のタイトルと本文は、プロンプトに自動で展開しない。
- **照合しない:** 起動時のタイトルと本文から内容ハッシュを作らず、Agent が読む時点の内容と比べない。起動の後に Issue が編集されていれば、Agent は編集後の内容を読む。
- **強制しない:** Issue をいつ・どこまで読むかは、Routine のプロンプトと Agent に任せる。全文を読んでいないことを理由に Turn を失敗にしない。
- **既定のプロンプト:** 新しい Routine の作成時に入る実装と PR レビューの既定文には、本文とコメントを `gh` で読むよう書く。保存済みの Routine のプロンプトは、既定文のままでも書き換えない。

## 理由

照合の目的は、許可されたユーザーが起動した後に Issue が書き換えられ、確認されていない内容が指示として使われるのを防ぐことだった。この照合をやめるのは、次の理由による。

- **起こりにくい:** 狙うには、ラベルが付いてから Agent が Issue を読むまでの短い間に書き換える必要がある。モデルの性能が上がり、読んだ内容に混ざった指示にも従いにくくなった。
- **防げる範囲が狭い:** Agent は `gh` で編集後の本文もコメントも読める。照合が効くのは、専用ツールで本文を読んだときだけだった。全文を読んだかの確認も Agent の作業の後に行うので、push や PR の作成が済んでから Turn が失敗することがあった。
- **正当な編集を妨げる:** 画面から続けた Turn は前の Turn のハッシュを引き継ぐ。起動の後に本文を直すと、内容を戻すか起動し直すまで、その Session の Turn は失敗した。

読み方を強制しないのは、何をするかは Agent がプロンプトに沿って決め、ワークフローをハーネスに組み込まないという方針（[Turn の権限の判断](PDR-20261217-turn-permissions-container.md)）に合わせるためである。専用ツールは本文しか返さず、コメントにある合意済みの計画を見落とす原因にもなった。`gh` なら本文とコメントを同じ方法で読める。

保存済みのプロンプトを書き換えないのは、保存した時点で利用者の設定だからである。既定文と同じ文でも、アプリの都合で変えると、利用者の知らないうちに Routine への指示が変わる。

## 範囲と例外

Issue のラベルとコメント、PR のイベントで起動した Turn と、それを画面から続けた Turn に、Codex・Claude の両方で適用する。

- **保存済みのプロンプト:** `tailos_github_get` を使うよう書かれた Routine は、利用者が画面で直す。直すまでも、Runner が `gh` での読み方を伝える。Session に保存された指示も、この変更のために差し替えない。
- **続きの Session:** 以前の会話に残る旧ツールを Agent が呼んだときは、`gh` を使うよう返し、Turn を失敗にしない。
- **保存済みの Run:** 内容ハッシュは読み込むときに無視し、保存された行は書き換えない。診断記録に残る `issue_changed` は今までどおり読める。
- **画面の表示:** Session 画面には、起動元の Issue・PR の番号を初期プロンプトと一緒に表示する。内容ハッシュは表示しない。
- 次の点は [前の判断](PDR-20261129-routine-github-context-no-modes.md) から引き継ぐ。開始プロンプトは利用者が保存した指示とする。Issue のタイトルと本文を Tailos が編集しない。prompt の上限は 4,000 UTF-16 コード単位、ジョブの上限は UTF-8 で 32 KiB とする。Worker と Runner イメージは同じリリースとして扱う。

採択済みの記録のうち、次の記述はこの判断で置き換える。それぞれのほかの内容は変えない。

- [Agent の外部通信の判断](PDR-20261217-agent-egress-container.md): `tailos_github_get` による全文取得と照合を変えないという記述。
- [Issue のコメントの Trigger の判断](PDR-20261225-issue-comment-routines.md): 受付時に内容ハッシュを作るという記述。
- [Home からの開始の判断](PDR-20261129-home-message-start-no-modes.md): Issue の trigger が内容ハッシュを持ち、内容を照合するという記述。

## 選択肢と影響

- **Runner が開始前に照合し、一致しなければ始めない案:** 作業の前に止められる。しかし、正当な編集でも止まり、開始の後の編集やコメントは防げないため採らない。
- **変更の有無だけを Agent に伝える案:** 作業は止まらない。しかし、起こりにくい書き換えのために照合の仕組みを持ち続けることになるため採らない。
- **起動時の本文を保存して渡す案:** 起動時の内容を確実に使える。しかし、本文を保存して受け渡す経路が新しく要るため採らない。
- **既定文のままの Routine を migration で書き換える案:** 直し忘れはなくなる。しかし、利用者の設定をアプリが変えることになるため採らない。

不利益として、起動の後に書き換えられた内容に Agent が従う可能性が残り、書き換えがあったことも Tailos の記録からは分からない。コメントも読むので、起動を許可されていない人が書いたコメントの指示に従う可能性もある。公開リポジトリでは、誰でもコメントを書ける。Agent が Issue を読まずに作業しても、Turn は失敗にならない。保存済みのプロンプトは、利用者が直すまで、なくなったツールを名指しし続ける。

## 再検討条件

Issue やコメントに混ざった指示に Agent が従う事例が起きたときは、信頼できる発言者の情報を渡すこと（suzuki3jp/tailos#265）や、Agent の GitHub 操作の制限（suzuki3jp/tailos#130）と合わせて見直す。
