# Agent が Browser Run でブラウザを操作する計画

作成日: 2026-12-17。対象 checkout: `f215a53`。対象 Issue: suzuki3jp/tailos#111。この文書はレビュー前の計画で、実装の細部は PR ごとに決める。

## 判断の状態

| PDR | この計画への適用 |
| --- | --- |
| [ブラウザ](../pdr/records/PDR-20261208-agent-browser-run.md) | すべての Turn で使える。Playwright MCP、トークンを置かない中継、外部通信の許可、1 Turn 1 セッション、`keepAlive` 20 分、dev server は固定の 8 ポート |
| [Agent のサンドボックス](../pdr/records/PDR-20261217-agent-sandbox-container-boundary.md) | Codex・Claude Code のサンドボックスを使わない。dev server は Agent が普通のコマンドで起動し、コンテナの `localhost` で届く |
| [PR の画像](../pdr/records/PDR-20261208-pr-screenshot-images.md) | この計画では実装しない（suzuki3jp/tailos#235） |

## 全体の構成

```
Agent ─MCP─▶ Tailos の MCP Proxy ─MCP─▶ Playwright MCP（コンテナ内）
  ─CDP ws://browser.tailos.internal ─(interceptOutboundHttp)─▶ BrowserRunEgress（props: sessionId）
  ─▶ RunnerContainer DO：Turn で最初の接続時に acquire、Turn の終わりに close
Browser Run ─http://<port>.dev.tailos.internal ─(outboundByHost)─▶ DevServerIngress（props: sessionId）
  ─▶ DO ─getTcpPort(8080)─▶ Runner ─▶ 127.0.0.1:<port>（Agent が起動した dev server）
```

- CDP の WebSocket と dev server の WebSocket（HMR など）は、受け取った WebSocket をそのまま返すと Upgrade ヘッダーが欠けて接続できない。Worker 側で `WebSocketPair` を作って中継する（PoC で確認）。

- 既存の `BrowserApiProxy`（Web から API への転送）と紛らわしいので、新しい entrypoint には `BrowserRun` / `DevServer` を名前に含める。
- 既存の GitHub・モデルの横取りと同じく、props には `sessionId` だけを渡し、その時点の Run を DO に問い合わせる。

## 後から変えにくいもの

利用者の Routine の指示や対象リポジトリの設定、Agent の会話の記録に残るものは、変えると既存の指示が壊れる。ここだけは先に決めてレビューする。

### 1. ブラウザから見た dev server の URL：`http://<ポート>.dev.tailos.internal`

- ポートは 3000・3001・4173・4200・4321・5173・8000・8787 の 8 つに固定する。ブラウザのセッションを作るときに、8 つのホスト名をすべて `outboundByHost` に登録する。
- Browser Run の制約による（PoC で確認）。`localhost` は Chrome のポリシーで開けず、ポートを含む URL は 403 になる。登録できるホスト名はワイルドカードなしで 8 個までで、セッションの開始時に固定される。
- Runner は転送するときに、Host と Origin を `localhost:<ポート>` に書き換え、応答の `Location` と `Access-Control-Allow-Origin` の `http://localhost:<ポート>` を元のホスト名に戻す。Vite や Next の Host チェックと、別のポートの API への CORS を通すためである。
- ページの中に直接書かれた `http://localhost:<ポート>` の URL には届かない。フロントエンドが別のポートの API を呼ぶ構成では、その URL も `http://<ポート>.dev.tailos.internal` にして起動する必要がある。
- コンテナでも `*.dev.tailos.internal` を横取りして Runner に回し、Agent の `curl` でもブラウザと同じ URL を使えるようにする。
- dev server のページは secure context にならない。`Secure` 属性の Cookie、`crypto.subtle`、Service Worker などは使えない。
- 外部サイトはこれまでどおり Browser Run から直接開く。

### 2. コンテナからブラウザへの接続先：`ws://browser.tailos.internal` と環境変数 `TAILOS_BROWSER_CDP_URL`

- `.internal` はプライベート用に予約された TLD なので、実在のホストとぶつからない。
- Agent が自分のスクリプト（`playwright-core` の `connectOverCDP` など）から使えるように、接続先を環境変数で渡す。利用者が対象リポジトリの指示に書く可能性がある名前なので、ここで固定する。
- パスにはバージョンも Run の ID も入れない。Run は props で決まるため。

### 3. Playwright MCP のサーバー名：`playwright`

- サーバー名はツール名の一部になる（Claude では `mcp__playwright__browser_navigate` など）。Codex でも、ツールはサーバー名と組で呼ばれる。
- ローカルの Claude Code で Playwright MCP を使うときの一般的な名前と揃える。対象リポジトリの指示に「Playwright MCP で確認する」と書かれていれば、そのまま通じる。
- Playwright MCP のバージョンはイメージで固定する。上げるとツール名や引数が変わることがあるので、上げるときは PR で確かめる。
- Agent に渡すのは Tailos の Proxy で、Proxy が Playwright MCP を子プロセスとして起動する。JSON-RPC は素通しにし、`tools/list` の応答で `browser_navigate` の説明に、`initialize` の応答で `instructions` に、Tailos の説明を足す。Codex が `instructions` を読まない場合は、`browser_navigate` の説明に寄せる。

### 4. スクリーンショットの保存先：Agent のコマンド用ディレクトリの中（作業ツリーの外）

- Playwright MCP の `--output-dir` を作業ツリーの外にする。作業ツリーの中にすると、Agent が画像を誤ってコミットしやすい。
- コマンド用ディレクトリの `browser`。コマンド用ディレクトリのない Codex の Turn（リポジトリなし）では、Turn の一時ディレクトリの `browser`。どちらも Turn の終わりに消える。
- #235 の画像を送るツールは、ここに保存されたファイルのパスを受け取る前提にする。

### 5. 保存するデータ：D1 と R2 のスキーマは変えない

- ブラウザのセッションは Turn の中で閉じるので、DO の内部状態だけで扱う。migration の PR は要らない。
- 利用時間を記録して表示するかは、この計画に含めない。

## 進め方

### Phase 0：PoC（2026-12-17）

検証用の Worker で次を確かめた。

| 項目 | 結果 |
| --- | --- |
| 横取りした `browser.tailos.internal` での CDP の WebSocket | 通る。`WebSocketPair` での中継が要る |
| props 付きの `ctx.exports` を `outboundByHost` に渡す | 通る |
| Playwright（`connectOverCDP`）と Playwright MCP 0.0.86 | 移動・スナップショット・スクリーンショット・外部サイトが動く。画像はモデルに返る |
| Browser Run → DO → コンテナの 8080 → `127.0.0.1` の dev server | HTML・JS・WebSocket まで届く |
| `http://localhost:<port>` | 開けない（上の 1） |

まだ確かめていないこと：

- Agent がバックグラウンドで起動した dev server が、コマンドの終了後も動き続けるか（Codex・Claude）
- `wrangler dev` と PR Preview で Browser binding を使えるか
- `keepAlive` で閉じられた後に、中継と Playwright MCP が接続し直せるか
- Phase 3 の後の本番での通しの動作（両エンジンから dev server を開いてスクリーンショットを撮る）

### Phase 1：Agent のサンドボックスを外す（Runner だけの PR、#236 で完了）

- Codex と Claude Code のサンドボックスを外し、Claude Code の転送プロキシもなくす
- `/app/runner.cjs` を root の所有にする
- ブラウザとは独立して出せる。これだけで、Claude でも `npm run dev` で起動した dev server に `curl` で届くようになる

### Phase 2：中継（API と Runner の PR、#238）

- `BROWSER` binding、BrowserRunEgress、DevServerIngress、DO でのセッションの取得と終了
- Runner の 8080 に、DO から `127.0.0.1` の固定の 8 ポートへ転送する経路を追加する。要求の Host・Origin を `localhost:<ポート>` に書き換え、応答の `Location` と `Access-Control-Allow-Origin` を `<ポート>.dev.tailos.internal` に戻す
- コンテナの `*.dev.tailos.internal` の横取り
- API の Worker と Runner のイメージは同じデプロイで出るので、両方を 1 つの PR にまとめられる

### Phase 3：Playwright MCP と指示（Runner の PR）

- イメージに Playwright MCP と Tailos の MCP Proxy を入れ、両エンジンに `playwright` として渡す（リポジトリを持たない Turn も含む）
  - Proxy は `/app/browser-mcp.cjs`（`runner.cjs` と同じく root の所有）、Playwright MCP は `/opt/tailos-browser`。Playwright MCP は Runner の devDependency にも入れ、テストで実物のツール名と説明の追加を確かめる
  - Claude Code では `allowedTools` に `mcp__playwright__*` を足す。Codex では `default_tools_approval_mode = "approve"` にする。`browser_navigate` などはページを変える・外部に出るツールとされ、承認を求められても答える人がいないため
  - Codex は `instructions` をツールの名前空間の説明としてモデルに渡す（Codex のソースで確認）。念のため、dev server の開き方と検索に使わないことは `browser_navigate` の説明にも足す
- `TAILOS_BROWSER_CDP_URL` を Agent のコマンドの環境変数に足す
- Proxy が足す説明に、ブラウザは画面の確認に使い、検索には各エンジンの検索機能を使うこと、dev server を固定の 8 ポートのどれかで起動して `http://<ポート>.dev.tailos.internal` で開くこと、ページが別のポートの API などを呼ぶならその URL も同じ形にすることを書く。プロンプトの作業の指示（`workPrompt`）には足さない

## この計画に含めないもの

- PR への画像の掲載（#235）。画像の URL の形式もそちらで決める。
- Session の画面での画像（#220）、録画と Live View（#221）
