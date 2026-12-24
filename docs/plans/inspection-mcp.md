# Tailos のデータを読む MCP を共通化し、Tailos 上の Agent に渡す計画

作成日: 2026-12-25。対象 checkout: `31bf5ac`。対象 Issue: suzuki3jp/tailos#248。Phase 0〜2 は実装済みで、本番での確認が残る。

範囲・権限・受け入れるリスクは [MCP の判断](../pdr/records/PDR-20261225-inspection-mcp.md) に従う。

## 実装前の問題

- Session の一覧と詳細の型・SQL が、Web 用（`d1/sessions.ts`）と MCP 用（`d1/inspection.ts`）で別々にある。Web に足したタイトル・起動元・更新日時が MCP にない。
- Project・Routine の設定と、Run がどの Routine のどの版で動いたかを、MCP から読めない。
- ページ送りの形が、`{ createdAt, id }`・連番・`時刻:ID` の文字列の 3 通りある。
- Run で何が起きたかを知るには、Trace・Event・Artifact を順にたどり、JSON の中の JSON を読む必要がある。

## 全体の構成

```
手元の Agent ─ https://api.tailos.app/mcp ─▶ API キーと Origin の確認 ─┐
                                                                     ├─ ownerId ─▶ 共通の MCP サーバー ─▶ 読み取り ─▶ D1 / R2
Tailos 上の Agent ─ http://mcp.tailos.internal/mcp                     │                                      ▲
  ─(interceptOutboundHttp)─▶ InspectionMcpEgress（props: sessionId）─┘                                 Web の API
```

- **認証の層** は、要求から `ownerId` を決めることだけを受け持つ。ツールの追加や変更では触らない。
- **共通の MCP サーバー** は `ownerId` と読み取りの port だけを受け取り、どちらの入口から来たかを知らない。
- **読み取りの port** は Project・Routine・Session・Run・診断に分ける。すべての操作が `ownerId` を必須の引数に取る。
- Web とは、所有者の条件・並び順・行から型への変換を共有する。返す形は共有しない。Web は会話を全件返し、MCP は上限を付けて区切るためである。Web の API の応答は変えない。

### 置き場所

`tailos/api-layers` の lint により、presentation と infrastructure は互いを import できない。

| 層 | 内容 |
| --- | --- |
| `application/inspection/` | エンティティごとの読み取りの port と型 |
| `infrastructure/d1/` | port の実装。`d1Sessions` などの既存の読み取りとまとめる |
| `presentation/mcp/` | 共通の MCP サーバー。ツールはエンティティごとにファイルを分ける |
| `presentation/http/handlers/mcp/` | 手元の Agent 向けの認証 |
| `bootstrap/` | Tailos 上の Agent 向けの entrypoint。MCP サーバーと D1 の両方を使うため、ここで組み立てる |

## 後から変えにくいもの

ツール名とサーバー名は、利用者の Routine の指示や会話の記録に残る。Agent に渡す前に決める。

### 1. サーバー名：`tailos_inspect`

Claude Code では `tailos` を GitHub の参照ツール（`mcp__tailos__github_get`）が使っている。同じ名前にすると一方が消えるため、別の名前にする。

### 2. 接続先：`http://mcp.tailos.internal/mcp`

`browser.tailos.internal` と同じく `interceptOutboundHttp` で受ける。DNS に登録する必要はなく、通信はコンテナと同じマシンの中で受けられる。HTTP なので、横取り用の CA が置かれるかどうかに左右されない。

### 3. ツール

| ツール | 内容 |
| --- | --- |
| `get_usage` | 使い方、概念、記録の限界 |
| `list_projects` / `get_project` | Project の一覧と設定 |
| `list_routines` / `get_routine` | Routine の一覧、設定、指示 |
| `list_project_changes` / `list_routine_changes` | 設定の変更履歴 |
| `list_sessions` | タイトル、起動元、更新日時、最新の Run。Project・Routine で絞り込める |
| `get_session` / `read_message` | Session の情報と会話のプレビュー、本文 |
| `list_queued_messages` | 今の Run の終了を待つメッセージ |
| `list_runs` / `get_run` | 状態、失敗コード、結果、エンジン・モデル・effort、Routine の ID と版、起動元、Issue への通知 |
| `get_run_log` | Run の作業を順に返す。開始と終了を 1 件にまとめる |
| `read_run_log_item` | `get_run_log` の 1 件の入力・出力の全文 |
| `list_traces` / `list_events` / `list_artifacts` / `read_diagnostic_artifact` | 生の診断 |
| `read_run_artifact` | Run の終了時に保存した結果とイベント |
| `get_account` | 名前、Codex・Claude の接続状態、MCP キーの名前と期限 |

- `get_run_log` は、Session 画面のタイムラインの保存データ（`session_activity_items`）を使う。
- タイムラインには、Agent への入力とコンテナの起動が含まれない。起動前の失敗を見落とさないよう、`get_usage` で生の診断に案内する。
- `captureState` と `dropped` を `get_run_log` にも含める。記録が揃っていない場合に、Agent が「行われなかった」と判断しないようにする。
- `read_run_artifact` は、診断を記録していなかった時期の Run の記録がここにしか残らないため外さない。
- ページ送りは、どのツールも `cursor` で受け取り `nextCursor` で返す不透明な文字列にする。本文は `offset` と `nextOffset`（Unicode コードポイント単位）のままにする。

### 4. 返さない項目

`connectionId`、`installationId`、R2 のキー、封印した認証情報は返さない。Run の実行設定（`executionContext`）は丸ごと返さず、上の表の項目だけを取り出す。変更履歴の前後の設定にも同じ規則を適用する。

## Tailos 上の Agent の認証

1. `RunnerContainer` がコンテナを起動する前に、`mcp.tailos.internal` を `InspectionMcpEgress` に向ける。props は `sessionId` だけにする。
2. `InspectionMcpEgress` は、その Session の DO に、今の Run の Agent が動いているかを問い合わせる。DO は Run の期限と `agentEgressClosed` を確かめたうえで、Runner に要求のたびに聞く。DO が Turn の終了を知るのはポーリングのときなので、DO の記録だけでは、終了の直後や、待機中のコンテナで次の Turn が始まる前に読めてしまう。
3. `sessionId` から D1 で所有者を引き、共通の MCP サーバーに渡す。`Authorization` などの、コンテナから届いた値は使わない。
4. Agent が動いていない場合、Runner に確かめられない場合、所有者を決められない場合は 403 を返す。

## 進め方

### Phase 0：PoC（完了）

2026-12-25 に、`wrangler dev --local`（4.150.0）と Docker で確かめた。最小の Worker とコンテナを使い、Cloudflare にはデプロイしていない。モデルの API はコンテナ内の偽の応答に置き換え、Codex と Claude Agent SDK は実物を使った。

| 確認したこと | 結果 |
| --- | --- |
| Codex 0.171.0 から `http://mcp.tailos.internal/mcp` のツールを呼ぶ | 呼べる。認証の設定は要らない |
| Claude Agent SDK 0.3.319 から同じツールを呼ぶ | 呼べる。認証の設定は要らない |
| 2 つの Session から同時に呼ぶ | それぞれの所有者になる |
| `Authorization` と Session の ID を偽る | 所有者は変わらない |
| Turn の外で呼ぶ | 403。同じコンテナで次の Turn を始めると、横取りを登録し直さずにまた呼べる |
| MCP に接続できない、または 403 が返る | 両エンジンともツールなしで Turn を続ける。Claude は 403 を `needs-auth` と表示するが、止まらない |

### Runner を通した確認（完了）

同じ日に、この変更を入れた API Worker と Runner イメージをローカルで動かして確かめた。モデルの応答と接続情報だけを偽物にした。

- Codex（`app-server`、既定のモデル）と Claude Agent SDK の Run を、別の所有者で同時に動かした。どちらも自分の所有者の Run だけを読み、Turn の終了後は 403 になった。
- Codex の Turn に、MCP を呼び続けるプロセスを残させた。Agent が動いている間は読め、Agent が終わった直後の呼び出しから 403 になった。
- Codex は MCP のツールを最初からモデルに渡さず、サーバーの `instructions` の先頭約 250 文字だけを見せて探させる。`instructions` はこの長さに収める。
- Claude Code は、今の Runner イメージのままでは起動しなかった。`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` が要求する bubblewrap がイメージにない。この変更とは別の問題で、確認用のイメージだけ設定を外した。

確かめていないこと:

- 本物のモデルが、調査を頼まれたときにこのツールを探して使うか
- Cloudflare 上での動作。同じ `interceptOutboundHttp` の経路を `browser.tailos.internal` が本番で使っているので、リリース後に確かめる

### Phase 1：共通化（完了）

- 読み取りの port をエンティティごとに分け、Web と MCP の SQL をまとめる
- ツールを作り直し、手元の Agent 向けの `/mcp` を載せ替える。URL と発行済みのキーは変えない
- `docs/mcp.md` を新しいツールに合わせて書き直す
- D1 のスキーマは変えない。必要な項目はすでに保存されている

### Phase 2：Tailos 上の Agent への接続（完了）

- `InspectionMcpEgress` と横取りの登録
- Codex は `mcp_servers.tailos_inspect` に `url` と `default_tools_approval_mode="approve"` を渡す。Claude Code は `mcpServers` に足し、`allowedTools` に `mcp__tailos_inspect__*` を足す
- 使い方の説明は MCP サーバーの `instructions` と `get_usage` に置き、固定のプロンプトには足さない（suzuki3jp/tailos#197、suzuki3jp/tailos#234）

## 検証

- 同じテストを両方の入口に流し、ツールの一覧と応答が一致することを確かめる
- すべてのツールで、別の所有者の ID を直接指定しても「見つからない」になり、R2 を読まないこと
- `Authorization` や Session の ID を偽って送っても、所有者が変わらないこと
- Turn の終了後と、Run の順番待ちの間は読めないこと
- 返さない項目が、どのツールの応答にも含まれないこと
- 期限切れ・未保存・読み取りの失敗を区別して返すこと
- 本番で、失敗した Run の Session の URL を Agent に渡し、ログの転記なしで失敗箇所と根拠を説明できること（#248 の完了条件）

## この計画に含めないもの

- 書き込みのツール（suzuki3jp/tailos#152、suzuki3jp/tailos#209）
- 信頼できる発言者の情報（suzuki3jp/tailos#265）
- GitHub App から見えるリポジトリの候補（作成画面でだけ使う）と、Issue への案内コメントの記録（所有者に紐づかない）の読み取り
- 成功した Run の `captureState` が `unknown` になる事象の調査。1 件で観測したが、原因は確かめていない
