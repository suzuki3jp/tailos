---
schema: 1
id: PDR-20261225-inspection-mcp
key: mcp.inspection
status: accepted
date: "2026-12-25"
areas: [agent, api, runner, security, diagnostics]
keywords: [MCP, Remote MCP, 読み取り専用, read only, 書き込み, 原因調査, 自己改善, API キー, 認証情報, 所有者, アカウント, tailos_inspect, interceptOutboundHttp, プロンプトインジェクション, Run のログ, 診断]
paths:
  - apps/api/src/presentation/mcp/**
  - apps/api/src/presentation/http/handlers/mcp/**
  - apps/api/src/application/inspection/**
  - apps/api/src/infrastructure/inspection.ts
  - apps/api/src/bootstrap/inspection-egress.ts
  - apps/api/src/infrastructure/cloudflare/runner-container.ts
  - apps/api/src/worker.ts
  - packages/core/src/inspection.ts
  - apps/runner/src/inspection-mcp.ts
  - apps/runner/src/codex-agent.ts
  - apps/runner/src/claude-agent.ts
  - docs/mcp.md
symbols: [serveInspection, InspectionStore, InspectionMcpEgress, createMcpRoutes, authenticateMcpKey, RunnerContainer]
supersedes: []
decided_by: suzuki3jp
---

# Tailos 上の Agent と手元の Agent に同じ読み取り専用の MCP を渡し、認証だけを分ける

## 決定

Tailos が実行する Agent に、Tailos のデータを読む MCP を渡す。手元の Agent 向けの Remote MCP と同じツールを提供し、違いは「誰の権限で読むか」を決める認証だけにする。

- **読み取り専用:** Session の開始、メッセージの送信、Project・Routine の変更など、データを変えるツールは渡さない。
- **読める範囲:** Session の所有者のアカウント全体とする。同じ Project や、その Session だけには絞らない。Project・Routine の設定と変更履歴、Session の会話と順番待ちのメッセージ、Run の状態・ログ・Issue への通知、診断、モデルの接続状態を読める。範囲外の ID は、存在しない ID と区別せず「見つからない」と返す。
- **Tailos 上の Agent の認証:** API キーなどの認証情報を Agent にもコンテナにも渡さない。コンテナの通信を Workers 側で受け、どの Session のコンテナから来たかで所有者を決める。コンテナから送られる値は、所有者の判定に使わない。
- **使える期間:** Agent が作業している間だけとする。読み取りのたびに、その Run の Agent が動いているかを Runner に確かめる。Agent が動き出す前、終わった後、Run の期限を過ぎた後、Runner に確かめられないときは拒否する。Agent が残したプロセスは、同じコンテナで次の Agent が動き出すまで読めない。動いている間は、コンテナ内のどのプロセスからの要求かは区別しない。
- **手元の Agent の認証:** これまでどおり、Web で発行した API キーを使う。
- **返さないもの:** API キー、トークン、接続用のコードなどの認証情報と、接続や GitHub App のインストールの識別子、保存先の内部のキー、メールアドレスは、どちらの Agent にも返さない。
- **渡す対象:** Project・Routine・Session の設定で有効・無効を切り替えず、起動元によっても変えない。

MCP の呼び出しに失敗したときは、ツールのエラーとして Agent に返し、Turn を失敗にしない。

## 理由

主な用途は、失敗した Run の原因調査と、Tailos 自身の改善である。Tailos 上の Agent には、別の Session の実行記録を読む手段がなかった。Session の URL を渡しても Web のログイン画面に転送されるため、利用者が記録を書き写す必要があった。

書き込みを渡さないのは、この用途に要らないためである。調査の結果として直すのは、ほとんどが Tailos のコードであり、Agent は今も git と gh で PR を出せる。Routine の指示が原因なら、Agent が修正文を提案し、利用者が画面で反映すれば足りる。一方で書き込みを渡すと、Issue や Web ページに仕込まれた指示に従った Agent が、別の Project の Session を起動して別のリポジトリを操作したり、Routine を書き換えて Session の終了後も影響を残したりできる。得られるものに比べて危険が大きい。

読める範囲をアカウント全体にするのは、Tailos の Project の Session から、別の Project で起きた失敗を調べるのが主な使い方だからである。同じ Project に絞ると、この用途を満たせない。

キーを渡さないのは、外部に送られて困る認証情報をコンテナに置かない方針（[外部通信の判断](PDR-20261217-agent-egress-container.md)）に合わせるためである。Agent のコマンドは外部と自由に通信できるので、キーを渡すと、Turn の後や Run の外でも使われうる。

ツールを共通にするのは、手元の Agent と Tailos 上の Agent で調べ方が変わらないようにし、片方だけに項目が増えて食い違うのを防ぐためである。

## 範囲と例外

- Codex・Claude の両方に適用する。リポジトリを持たない Turn も含む。
- 所有者が未確定の受付の診断は、これまでの Remote MCP と同じ条件で読める。GitHub に紐づくアカウントが一人の環境で、そのアカウントから読める（[Web への入場の判断](PDR-20261130-web-access-public-health.md)）。
- 診断の本文は 30 日、経路と Event は 90 日で消える。期限切れと未保存は区別して返す。記録がないことを、処理が行われなかった証拠にはしない。
- 手元の Agent 向けのツールは、名前と引数の互換を残さずに作り直す。接続先の URL と発行済みのキーは、そのまま使えるようにする。
- 手元の Agent 向けに書き込みを足すか（suzuki3jp/tailos#209）は、この判断に含めない。
- 対象リポジトリの `.mcp.json` が定義する MCP サーバーを読み込まない方針（[対象リポジトリの設定の判断](PDR-20261217-repository-settings-container.md)）は変えない。

## 選択肢と影響

- 画面でできる操作をすべて渡す案: 上の理由で採らない。渡す場合は、Session の連鎖起動の上限、Agent による変更の記録、削除の確認も必要になる。
- 今の Remote MCP のキーを Agent に渡す案: 実装は小さいが、キーがコンテナの外に漏れうるので採らない。
- 同じ Project の Session だけを読めるようにする案: 外から操られた Agent が読める範囲は狭まるが、別の Project の失敗を調べられないので採らない。
- 不利益: 外から操られた Agent は、所有者のほかの Session の会話や診断、Routine の指示を読み、外部に送れる。[Agent のサンドボックスの判断](PDR-20261217-agent-sandbox-container-boundary.md) は、Agent が操られたときの被害はその Session の中に留まるとしているが、データの読み取りについてはこれが当てはまらなくなる。データを書き換えられないことは変わらない。
- 不利益: 認証情報がないので、Agent だけでなく、同じコンテナで動くどのプロセスも、Turn の間は同じ範囲を読める。依存パッケージのインストール時に動くスクリプトも含む。

## 再検討条件

- 一つの Tailos を複数の人が使うようになった場合や、信頼できない人が Issue・PR を書けるリポジトリを扱う場合は、読める範囲を見直す。
- 調査や改善のために、Agent がデータを変える必要が出た場合は、書き込みを検討する。
