---
schema: 1
id: PDR-20261208-agent-browser-run
key: agent.browser
status: accepted
date: "2026-12-08"
areas: [agent, runner, api, security]
keywords: [dev.tailos.internal, ポート, secure context, ブラウザ, Browser Run, Browser Rendering, スクリーンショット, スクショ, 動作確認, Playwright MCP, CDP, outboundByHost, Outbound Workers, Guardrails, interceptOutboundHttp, dev server, Before After, 録画, Live View]
paths:
  - apps/api/wrangler.jsonc
  - apps/api/src/worker.ts
  - apps/api/src/infrastructure/cloudflare/runner-container.ts
  - apps/runner/Dockerfile
  - apps/runner/src/codex-agent.ts
  - apps/runner/src/claude-agent.ts
symbols: [RunnerContainer, interceptOutboundHttp, outboundByHost]
supersedes: []
decided_by: suzuki3jp
---

# Agent は Turn の中で Browser Run のブラウザを自由に操作でき、設定では切り替えない

## 決定

すべての Turn で、Codex・Claude のどちらでも、Agent が Cloudflare Browser Run のブラウザを操作できるようにする。Project・Routine・Session の設定やリポジトリの有無では切り替えない。

- 操作の手段は Playwright MCP とし、スクリーンショットはモデルにも返す。
- Cloudflare の API トークンをコンテナに置かない。ブラウザのセッションは Durable Object が Browser binding で取得し、コンテナからの CDP の通信を Workers 側で中継する。どの Run の通信かは Workers 側の props で決め、コンテナから送られる値に頼らない。
- dev server へは `outboundByHost` で Workers 側を経由して届かせ、インターネットに公開しない。ブラウザからは `http://<ポート>.dev.tailos.internal` で開き、コンテナの `127.0.0.1` の同じポートに届ける。ポートは 3000・3001・4173・4200・4321・5173・8000・8787 の 8 つに固定する。ほかのポートの dev server はブラウザから開けない。
- 外部サイトへの通信を許可し、Guardrails で宛先を絞らない。
- 使い道は指示で伝え、技術的には制限しない。Tailos の指示では、ブラウザは画面の動作確認に使い、検索には各エンジンの検索機能を使うよう伝える。
- 1 Turn で同時に使うセッションは 1 つとする。初めて使われたときに取得し、Turn が成功・失敗・中断のどれで終わっても閉じる。無操作で閉じるまでの時間（`keepAlive`）は 20 分とする。
- 取得や操作の失敗はツールのエラーとして Agent に返し、Turn を失敗にしない。

## 理由

目的は Agent の出力の精度を上げることである。コードとテストだけでは、表示の崩れや操作して初めて分かる不具合に気づけないので、Agent が人間と同じ画面を触って確かめられるようにする。確かめる内容は変更ごとに違うため、撮影専用のツールではなく汎用の操作を渡す。PR にスクリーンショットを載せられるのは副次的な利点である。

外部通信は常に許可されており（[外部通信の判断](PDR-20261217-agent-egress-container.md)）、ブラウザだけを止めたり宛先を絞ったりしても持ち出しは防げない。そのため、設定による切り替えも Guardrails も設けない。リポジトリの有無で分けないのは、条件が増えるだけで得るものがないためである。

使い道を指示に置くのは、何にブラウザを使うかは Agent への指示とハーネスの責務で、ブラウザを提供する仕組みに持たせると責務が混ざるためである。なお Browser Run の通信は常に bot として識別され、bot 対策のあるサイトは開けないことがある。

API トークンを置かないのは、外部に送られて困る認証情報をコンテナに置かない方針（外部通信の判断）に合わせるためである。

`keepAlive` を上限の 20 分にするのは、Turn の終わりに Tailos が閉じるので、`keepAlive` は Turn の途中の待ち時間と、閉じ損ねたときの保険にしか効かないためである。短いと、Agent がコードを直している間にブラウザが閉じ、ページやログインの状態が消える。待機中の料金は 1 時間 $0.09（2026-12 時点）で小さい。

dev server の URL を固定のポートにするのは、Browser Run の制約による。Browser Run の Chrome は `localhost` を開けず、ポートを含む URL は Worker に回せない。Worker に回せるホスト名はワイルドカードなしで 8 個までで、セッションの開始時に固定される（2026-12-17 に確認）。固定にすれば、Agent はこれらのポートのどれかで起動するだけで、起動とブラウザの順序を気にせずに開ける。ポートは主な dev server の既定（Next.js と Rails の 3000、Vite の 5173 と preview の 4173、Angular の 4200、Astro の 4321、Django の 8000、wrangler の 8787）と、2 つ目の dev server 用の 3001 から選んだ。Runner の制御用の 8080 は含めない。

失敗で Turn を失敗にしないのは、ブラウザは確認の手段で、使えなくても変更や返答には価値があるためである。

## 範囲と例外

- dev server は Agent が自分のコマンドで起動する。エージェントのサンドボックスは使わないので（[Agent のサンドボックスの判断](PDR-20261217-agent-sandbox-container-boundary.md)）、コンテナの `localhost` で待ち受けたポートに届く。
- PR への画像の掲載は [PR の画像の判断](PDR-20261208-pr-screenshot-images.md) に従う。Session の画面での画像は suzuki3jp/tailos#220 で扱う。
- 録画と Live View は使わない（suzuki3jp/tailos#221 で扱う）。

## 選択肢と影響

- ブラウザを使い始めた時点で待ち受けているポートを調べて登録する案: ポートは自由に選べるが、後から起動した dev server に届けるにはセッションを作り直す必要があり、開いていたページやログインの状態が消える。採らない。
- コンテナに Playwright と Chromium を入れる案: イメージが数百 MB 増え、Live View や録画も使えないので採らない。
- 不利益: dev server のページは localhost でも HTTPS でもないので secure context にならず、`Secure` 属性の Cookie、`crypto.subtle`、Service Worker などは使えない。外部サイトの内容も Agent の判断に入る。利用時間と、待機中も含めた同時起動数に応じて料金がかかる。
