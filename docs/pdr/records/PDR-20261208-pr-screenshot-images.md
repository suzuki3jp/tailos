---
schema: 1
id: PDR-20261208-pr-screenshot-images
key: publication.pr-images
status: superseded
date: "2026-12-08"
areas: [github, agent, security, api]
keywords: [PR, pull request, 画像, スクリーンショット, スクショ, 添付, 公開 URL, R2, Cloudflare Access, camo, user-attachments, gh --attach, GitHub App, Before After]
paths:
  - apps/api/src/infrastructure/r2/**
  - apps/api/src/infrastructure/cloudflare/runner-container.ts
  - apps/runner/src/codex-agent.ts
  - apps/runner/src/claude-agent.ts
  - apps/web/src/worker/**
symbols: []
supersedes: []
decided_by: suzuki3jp
---

# PR の画像は Tailos が R2 に保存し、その URL だけを Access の外で公開する

## 決定

Agent が PR の本文やコメントに画像を載せるときは、Runner のツールで画像を送り、Tailos が R2 に保存して発行した URL を書く。

- ツールは Runner のプロセスで動き、送り先の Run は Workers 側で決める。Tailos の認証情報はコンテナに置かない。
- 画像の URL の経路だけを Cloudflare Access の外に置く。URL には推測できない十分に長いランダムな値を含める。
- 受け付けるのはラスター画像（PNG・JPEG・GIF・WebP）だけとし、形式はファイルの中身で確かめる。応答には `X-Content-Type-Options: nosniff` と、スクリプトを読み込ませない `Content-Security-Policy` を付ける。
- 画像には送り元の Project・Session・Run を記録する。
- GitHub の user-attachments は使わない。

## 理由

PR の画像は GitHub の画像プロキシ（camo）がサーバーから取得するので、Access の後ろの URL は表示できない。外に出す範囲は画像の経路だけに限る。

user-attachments は、Tailos の GitHub App のインストールトークンでは 404 になる（2026-12-08 に確認。同じ時に運用者の OAuth トークンでは成功した）。受け付ける App は GitHub 側が決めており、権限を足して解決できる見込みがない。

形式を絞るのは、認証なしで開ける Tailos の URL から、スクリプトを含む内容（SVG や HTML）を配れないようにするためである。

## 範囲と例外

- 対象は PR の本文・コメントと Issue のコメントに載せる画像。Session の画面の画像は Access の内側で扱い、この URL は使わない（suzuki3jp/tailos#220）。
- GitHub への通信を横取りするホストは増やさない。
- 公開の経路を `tailos.app` に置く場合は、実装の前に [Web の Access の判断](PDR-20261130-web-access-public-health.md) の後継を作る。

## 選択肢と影響

- 運用者のユーザートークンでアップロードする案: 操作が運用者の名義になり、ログイン時のトークンを保存しない方針を変える必要があるので採らない。
- 対象リポジトリの専用ブランチにコミットする案: 画像のためのブランチやコミットが増え、Tailos が push されたブランチから PR を探す仕組みにも混ざるので採らない。
- 不利益: URL を知っていれば、リポジトリの権限がない人も画像を開ける。camo のキャッシュにより、消してもしばらく見え続けることがある。

## 未決事項

- 公開の経路を置くホスト（`tailos.app` か `api.tailos.app`）、保存期間、1 枚の大きさと 1 Turn あたりの枚数の上限、URL を失効させる手段。suzuki3jp/tailos#235 で決める。
