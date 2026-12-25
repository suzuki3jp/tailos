---
schema: 1
id: PDR-20261225-routine-multiple-triggers
key: triggers.label-automation-dispatch
status: accepted
date: "2026-12-25"
areas: [triggers, projects, database, api, sessions]
keywords: [Routine, Trigger, triggers, 複数トリガー, 上限, 10 件, 統合, 重複, カンマ区切り, allowedActors, label, issue_comment, fanout, coalesced, 順番待ち, session_inbox, Session, 冪等性, revision, 移行, 設定管理]
paths:
  - apps/api/src/application/triggers/**
  - apps/api/src/application/routines/**
  - apps/api/src/presentation/http/handlers/routines/**
  - apps/api/src/infrastructure/d1/**
  - apps/api/src/infrastructure/cloudflare/runner-container.ts
  - apps/api/src/presentation/http/handlers/github-webhook/**
  - apps/api/src/presentation/http/handlers/projects/**
  - apps/web/src/_pages/projects/**
symbols: [routineSettings, RoutineTrigger, readSettings, storedConfig, dispatchIssueEvent, dispatchScheduledRoutines, TriggerAdmission, admitTrigger, createGithubWebhook, ProjectChanged]
supersedes: [PDR-20261124-issue-routine-dispatch]
decided_by: suzuki3jp
---

# Routine に最大 10 件の Trigger を持たせ、どれかに一致したら 1 回だけ起動する

## 決定

1 つの Routine に、種類の違うものも含めて 1〜10 件の Trigger を持たせる。

- **起動:** どれか 1 つの Trigger に一致すれば起動する。1 つのイベントや時刻が同じ Routine の複数の Trigger に一致しても、起動は 1 回にする。
- **許可ユーザー:** GitHub の Trigger ごとに持つ。イベントに一致した Trigger のうち、送信者を許可しているものがあれば起動する。別の Trigger だけで許可されたユーザーでは起動しない。Cron の Trigger は許可ユーザーを持たない。
- **ラベル:** 1 つの Trigger に複数のラベルを設定でき、どれか 1 つが付けば起動する。画面ではカンマ区切りで入力する。ラベル名は空白を含められるので、空白では区切らない。
- **統合:** 重複する Trigger は拒否せず、起動の条件と許可の範囲が変わらない場合に限り、保存するときに API で 1 件にまとめる。
  - 許可ユーザーが同じラベルの Trigger は、ラベルをまとめる。
  - 条件（イベント、またはラベルの組）が同じで許可ユーザーが違う Trigger は、許可ユーザーをまとめる。
  - 同じ Cron は 1 件にする。
  - ラベルも許可ユーザーも違う Trigger は別のまま残す。まとめると、それまで起動できなかった組み合わせで起動するようになるため。
- **保存形式:** 設定の `triggers` に配列で保存する。以前の形式（`trigger` と `allowedActors`）の設定と変更履歴は書き換えず、読み込むときに 1 件の Trigger として扱う。

GitHub のイベントを起点にする Trigger は、次の規則で受け付ける。

- Project に属する Routine を D1 の独立したレコードにする。一つの Routine は一つの実行設定を持ち、Trigger はその設定の中に保存する。Trigger やプロンプトの別テーブルは設けない。安定した ID と revision を持たせる。
- Project ごとに複数 Routine を持てる。同じイベントで一致する有効な Routine をすべて独立して受け付け、優先順位や最初の一件で打ち切る規則を設けない。同じ Issue に複数の Session・PR・通知が発生しうることを設定画面で示す。
- 許可ユーザー `allowedActors` は Routine の GitHub の Trigger ごとに保存・判定する。repository・installation・Run の時間上限は Project に置く。この分担を正式な設定単位とし、Routine から Project の制約を緩める上書きを提供しない。
- 冪等性は `(source, projectId, routineId, deliveryId)` で判定する。
- **Session は Routine と Issue の組ごとに 1 つ**とし（どの Trigger で起動しても同じ）、`(ownerId, projectId, routineId, repositoryId, issueNumber)` で識別する。同じ Routine・同じ Issue の 2 回目以降の起動（label の付け直し、続きのコメント）は、既存の Session へのメッセージとして足す。PR のイベントでは PR ごとに同じ規則を使い（[PR のイベントの判断](PDR-20261208-pr-review-triggers.md)）、Cron では起動のたびに新しい Session を作る（[定期実行の判断](PDR-20261217-scheduled-routines.md)）。異なる Routine は別の Session にし、一つの Session にまとめない。
- Session に進行中の Turn がなければ、受け付けたメッセージで Turn を作る。進行中なら、届いた順に順番待ちにし、Turn が終わってから 1 件ずつ Turn にする。後から来た配送を捨てる（`coalesced`）扱いはやめる。
- 順番待ちのメッセージは、受付時に確定した Routine の設定（revision）と実行設定で処理する。後から設定を変えても、受付済みのメッセージには適用しない。
- Turn が失敗しても Session は閉じない。次のメッセージは同じ Session で続ける。
- 受付時に Project と Routine の両 revision・所有関係・未削除・有効状態を同一トランザクションで確認する。競合時は全条件の再読込から一度だけ再試行し、再競合は 503 と診断を返す。受付済み配送の再送では、新しいメッセージを足さず元の受付結果を返す。
- 設定の変更・無効化・削除で受付済みのメッセージと Run を変更・取消しない。Routine は論理削除とし、参照と履歴を残す。Project の削除後は新規受付を止め、順番待ちのメッセージも処理しない。
- 設定管理は Project 所有者に限定し、既存の認証・Origin 検査を使う。追加・変更・無効化・削除の履歴と設定の保存を原子的に行う。新規作成した Routine は、明示的に有効化するまで無効とする。一覧ページの New から作る場合は有効で作成する（[作成の判断](PDR-20261225-routine-new-modal.md)）。

## 理由

同じプロンプトを複数のきっかけで動かすには、Routine を複製してプロンプトを二重に管理する必要があった。Trigger を複数持てれば、1 つの Routine で「ラベルが付いたとき」と「毎朝」の両方を扱え、Issue ごとの Session も 1 つに保てる。

許可ユーザーを Trigger ごとに持つのは、ラベルは広く、コメントは限られた人だけに許すといった設定ができ、Trigger を足しても既存の Trigger の許可範囲が変わらないため。上限の 10 件は、画面で見渡せて、1 回の受付で調べる量も小さく保てる数とした。

Project は対象リポジトリと所有・共通の実行制約をまとめ、Routine は起動条件・起動を許可するユーザー・依頼をまとめる。同じ Project でも用途ごとに起動を許可するユーザーを分けられる。

Routine と Issue ごとに Session を続けると、label の付け直しや続きのコメントが、前回の作業と会話を引き継いだまま処理される（[作業の引き継ぎの判断](PDR-20261123-session-continuity.md)）。Routine をまたいで一つの Session にすると、互いに独立したはずの Routine が 1 件ずつしか動かなくなり、別の目的の依頼が同じ作業環境を書き換える。

作業中に届いた配送を捨てると、GitHub のように送信側を止められない起動元の指示が黙って失われる。順番待ちにして 1 件ずつ処理すれば、指示を失わず、同じ作業環境を二つの Turn が同時に書き換えることもない（[実行モデルの判断](PDR-20261123-execution-model.md)）。

## 範囲と例外

[前の判断](PDR-20261124-issue-routine-dispatch.md) から、Routine が持つ Trigger の数・許可ユーザーの単位・ラベルの指定を変える。Session と順番待ちの規則は変えない。Issue のコメントの判定は [Issue のコメントの判断](PDR-20261225-issue-comment-routines.md) に従う。

- 起動した Turn には、一致した Trigger の設定ではなく、実際に付いたラベル名を渡す。実行前の再確認も、そのラベルが Issue に残っているかで行う。
- 件数の上限は統合する前の数で判定する。ラベルと許可ユーザーは、それぞれ 1 つの Trigger に 100 件まで。まとめると 100 件を超える場合は、まとめずに別の Trigger のまま残す。
- 許可ユーザーは GitHub と同じく大文字と小文字を区別せずに比べる。ラベルは区別する。
- D1 の migration は行わない。`triggers` で保存した設定は、この判断より前のコードでは読めない。
- [Project の編集項目の判断](PDR-20261124-project-settings-routine-actors.md) のうち、label と許可ユーザーを Routine に 1 組だけ持つ記述は、この判断で置き換える。Project に置く項目は変えない。

- 移行前の label の Session は Routine と Issue の組に結びつけない。移行後の最初の label では新しい Session を始める。移行前は label のたびに新しい Session を作っていたため、続けるべき Session が一つに決まらないからである。
- 移行は Run のない状態を運用者が作って行う（[Routine の初回移行の方針](PDR-20261118-routine-initial-migration.md)）。新旧 Worker の並行稼働や旧配送の再送を支える専用の互換処理は追加しない。以下の重複排除・再送は移行後の日常運用を対象とする。
- 一部の Routine の受付だけが失敗した場合は、成功済みの受付結果を保持したまま 503 を返し、診断に失敗先を残す。再送で成功済み分を再実行せず、未受付分だけを再評価する。GitHub の自動再送を前提とせず、未受付の配送は運用者の手動再送で回復する。メッセージの保存後に Turn の開始が失敗した場合は、既存の recovery sweep で回収する。
- 再送時の未受付分は最新設定で判定する。その間に追加・有効化された Routine も候補になり、条件から外れたものは起動しない。最初の受信時点の一致集合を永続固定する方式は含めない。
- 設定取得や検証に失敗した際に固定 prompt へ戻して起動しない。未対応の trigger 種別を保存 API で拒否し、PR や cron のイベントが受け付けられると表示しない。API のレスポンスは全成功時 202、対象なし 204、一部失敗時 503 を基本とする。
- Project の設定項目は [Project の編集項目の判断](PDR-20261124-project-settings-routine-actors.md)、Routine の保存・有効化に必要な接続・モデル情報の検証は [保存・有効化の判断](PDR-20261118-routine-configuration-validation.md) に従う。
- 複数 Project への配信（[採択済みの判断](PDR-20261116-project-webhook-fanout.md)）と複数アカウントの接続選択は別工程とし、単一運用者の前提を維持する。

## 選択肢と影響

- **Trigger を別テーブルにする案:** 種類ごとに検索しやすい。しかし、設定と履歴を 1 つの revision で扱う今の仕組みに Trigger の更新を合わせる必要があり、上限 10 件では利点が小さいため採らない。
- **許可ユーザーを Routine に 1 組だけ持つ案:** 入力は減るが、Trigger を足すと、既存の許可ユーザー全員が新しい Trigger でも起動できるようになるため採らない。
- **重複する Trigger を拒否する案:** 利用者が自分で重複を探して直すことになるため採らない。

- **Issue ごとに 1 つの Session にまとめる案:** 計画の会話をそのまま実装に引き継げる。しかし別々の Routine が 1 件ずつしか動かなくなり、Routine を独立して受け付ける方針と矛盾するため採らない。
- **label は毎回新しい Session にする案:** 前回の作業を引き継げないため採らない。
- **作業中の配送を `coalesced` で捨てる従来の案:** 待機の仕組みは要らないが、後から来た指示が失われるため採らない。

不利益として、同じ Routine と Issue の依頼は前の Turn が終わるまで待つ。前回の会話と作業を引き継ぐので、まっさらな状態から始めたい場合は Agent への指示が必要になる。

Routine の名前・label・許可ユーザー・prompt は既存の入力規則を再利用する。Routine の件数の上限は設けず、設定一覧は Project ごとの全件を取得する。Routine の履歴は既存 Project 履歴と同じ 50 件ずつのカーソル形式とする。複数の受付結果は `{results: [{routineId, sessionId, runId, disposition}], failed: [routineId]}` とし、一部失敗時にも受付済み分を返す。順番待ちになったメッセージの `runId` は、Turn を作るまで無い。
