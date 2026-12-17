# Agent が Browser Run でブラウザを操作する計画

作成日: 2026-12-17。対象 checkout: `f215a53`。対象 Issue: suzuki3jp/tailos#111。この文書はレビュー前の計画で、実装の細部は PR ごとに決める。

## 判断の状態

| PDR | この計画への適用 |
| --- | --- |
| [ブラウザ](../pdr/records/PDR-20261208-agent-browser-run.md) | すべての Turn で使える。Playwright MCP、トークンを置かない中継、外部通信の許可、1 Turn 1 セッション、`keepAlive` 20 分 |
| [Agent のサンドボックス](../pdr/records/PDR-20261217-agent-sandbox-container-boundary.md) | Codex・Claude Code のサンドボックスを使わない。dev server は Agent が普通のコマンドで起動し、コンテナの `localhost` で届く |
| [PR の画像](../pdr/records/PDR-20261208-pr-screenshot-images.md) | この計画では実装しない（suzuki3jp/tailos#235） |

## 全体の構成

```
Agent ─MCP─▶ Playwright MCP（コンテナ内、エンジンのサンドボックスの外）
  ─CDP ws://browser.tailos.internal ─(interceptOutboundHttp)─▶ BrowserRunEgress（props: sessionId）
  ─▶ RunnerContainer DO：Turn で最初の接続時に acquire、Turn の終わりに close
Browser Run ─http://localhost:<port> ─(outboundByHost)─▶ DevServerIngress（props: sessionId）
  ─▶ DO ─getTcpPort(8080)─▶ Runner ─▶ 127.0.0.1:<port>（Agent が起動した dev server）
```

- 既存の `BrowserApiProxy`（Web から API への転送）と紛らわしいので、新しい entrypoint には `BrowserRun` / `DevServer` を名前に含める。
- 既存の GitHub・モデルの横取りと同じく、props には `sessionId` だけを渡し、その時点の Run を DO に問い合わせる。

## 後から変えにくいもの

利用者の Routine の指示や対象リポジトリの設定、Agent の会話の記録に残るものは、変えると既存の指示が壊れる。ここだけは先に決めてレビューする。

### 1. ブラウザから見た dev server の URL：`http://localhost:<実際のポート>`

- Agent が `curl` で叩く URL と、ブラウザで開く URL を同じにする。人間のローカル開発と同じなので、対象リポジトリの README や設定がそのまま通じる。
- `localhost` は HTTP でも secure context になる。別のホスト名（`http://3000.dev.tailos.internal` など）にすると、`Secure` 属性の Cookie、`crypto.subtle`、Service Worker などが動かず、Vite や Next の Host チェック、CORS、OAuth のコールバック URL も合わなくなる。
- 前提：`outboundByHost` のキーに `localhost` を使えること（PoC 2）。使えない場合は、この項目をもう一度レビューする。
- 外部サイトはこれまでどおり Browser Run から直接開く。

### 2. コンテナからブラウザへの接続先：`ws://browser.tailos.internal` と環境変数 `TAILOS_BROWSER_CDP_URL`

- `.internal` はプライベート用に予約された TLD なので、実在のホストとぶつからない。
- Agent が自分のスクリプト（`playwright-core` の `connectOverCDP` など）から使えるように、接続先を環境変数で渡す。利用者が対象リポジトリの指示に書く可能性がある名前なので、ここで固定する。
- パスにはバージョンも Run の ID も入れない。Run は props で決まるため。

### 3. Playwright MCP のサーバー名：`playwright`

- サーバー名はツール名の一部になる（Claude では `mcp__playwright__browser_navigate` など）。Codex でも、ツールはサーバー名と組で呼ばれる。
- ローカルの Claude Code で Playwright MCP を使うときの一般的な名前と揃える。対象リポジトリの指示に「Playwright MCP で確認する」と書かれていれば、そのまま通じる。
- Playwright MCP のバージョンはイメージで固定する。上げるとツール名や引数が変わることがあるので、上げるときは PR で確かめる。

### 4. スクリーンショットの保存先：Agent のコマンド用ディレクトリの中（作業ツリーの外）

- Playwright MCP の `--output-dir` を作業ツリーの外にする。作業ツリーの中にすると、Agent が画像を誤ってコミットしやすい。
- #235 の画像を送るツールは、ここに保存されたファイルのパスを受け取る前提にする。

### 5. 保存するデータ：D1 と R2 のスキーマは変えない

- ブラウザのセッションは Turn の中で閉じるので、DO の内部状態だけで扱う。migration の PR は要らない。
- 利用時間を記録して表示するかは、この計画に含めない。

## 進め方

### Phase 0：PoC（#111 の項目 1〜6）

最初に、構成が成り立つかを左右する次の 3 つを確かめる。

- 横取りした `browser.tailos.internal` で WebSocket が通るか
- `outboundByHost` のキーに `localhost` を使えるか（上の 1 を左右する）
- `ctx.exports.X({ props })` を `outboundByHost` に渡せるか

続けて、サンドボックスなしで Agent がバックグラウンドで起動した dev server がコマンドの終了後も動き続けるか（Codex・Claude）、Playwright MCP の接続、`wrangler dev` と PR Preview での Browser binding、`keepAlive` で閉じられた後に中継が取り直せるかを確かめる。

### Phase 1：Agent のサンドボックスを外す（Runner だけの PR、#236 で完了）

- Codex と Claude Code のサンドボックスを外し、Claude Code の転送プロキシもなくす
- `/app/runner.cjs` を root の所有にする
- ブラウザとは独立して出せる。これだけで、Claude でも `npm run dev` で起動した dev server に `curl` で届くようになる

### Phase 2：中継（API と Runner の PR）

- `BROWSER` binding、BrowserRunEgress、DevServerIngress、DO でのセッションの取得と終了
- Runner の 8080 に、DO から `127.0.0.1` の dev server へ転送する経路を追加する。Runner 自身の制御用のポートには転送しない
- API の Worker と Runner のイメージは同じデプロイで出るので、両方を 1 つの PR にまとめられる

### Phase 3：Playwright MCP と指示（Runner の PR）

- イメージに Playwright MCP を入れ、両エンジンに渡す（リポジトリを持たない Turn も含む）
- `TAILOS_BROWSER_CDP_URL` を Agent のコマンドの環境変数に足す
- Tailos の指示（`agent-turns.ts` の `workPrompt` など）とツールの説明に、ブラウザは画面の確認に使い、検索には各エンジンの検索機能を使うことを書く

## この計画に含めないもの

- PR への画像の掲載（#235）。画像の URL の形式もそちらで決める。
- Session の画面での画像（#220）、録画と Live View（#221）
