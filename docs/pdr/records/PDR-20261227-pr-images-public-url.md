---
schema: 1
id: PDR-20261227-pr-images-public-url
key: publication.pr-images
status: accepted
date: "2026-12-27"
areas: [github, agent, security, api]
keywords: [PR, pull request, 画像, スクリーンショット, スクショ, 添付, 公開 URL, R2, Cloudflare Access, camo, user-attachments, gh --attach, GitHub App, Before After, 保存期間, 上限, 失効, 削除, publish_image, tailos_images]
paths:
  - packages/core/src/images.ts
  - apps/api/src/application/images/**
  - apps/api/src/bootstrap/image-egress.ts
  - apps/api/src/infrastructure/r2/images.ts
  - apps/api/src/infrastructure/cloudflare/runner-container.ts
  - apps/api/src/presentation/http/handlers/images/**
  - apps/runner/src/image-mcp.ts
  - apps/runner/src/image-tool.ts
  - apps/runner/src/codex-agent.ts
  - apps/runner/src/claude-agent.ts
symbols: [ImageUploadEgress, publishFromTurn, admitImage, imageUploadUrl, imageMcpServer]
supersedes: [PDR-20261208-pr-screenshot-images]
decided_by: suzuki3jp
---

# PR の画像は `api.tailos.app` の推測できない URL で公開し、自動では消さない

## 決定

Agent が PR の本文やコメントに画像を載せるときは、Tailos のツールで画像を送り、Tailos が R2 に保存して発行した `https://api.tailos.app/images/<ランダムな値>` を書く。URL を知っていれば、認証なしで誰でも開ける。

- **ツール:** コンテナ内の MCP サーバーとして Codex・Claude の両方に渡す。Tailos の認証情報はコンテナに置かない。コンテナの通信を Workers 側で受け、どの Session のコンテナから来たかで送り元を決める。
- **使える期間:** Agent が作業している間だけとする。Agent が動き出す前、終わった後、Runner に確かめられないときは拒否する。
- **URL:** 256 ビットの乱数を含める。
- **形式:** ラスター画像（PNG・JPEG・GIF・WebP）だけを受け付け、ファイルの中身で確かめる。応答には `X-Content-Type-Options: nosniff` と、スクリプトを読み込ませない `Content-Security-Policy` を付ける。
- **上限:** 1 枚 5 MiB、1 Turn 20 枚とする。
- **保存期間:** 期限を設けず、自動では消さない。
- **失効:** 画面や専用の操作は設けない。運用者が R2 のオブジェクトを消すと、URL は 404 を返す。
- **記録:** 画像に送り元の Project・Session・Run を記録する。
- **載せるかどうか:** 依頼と対象リポジトリの指示に任せる。Tailos はツールの説明で、誰でも見られること、秘密の写った画像を送らないことを伝える。
- GitHub の user-attachments は使わない。

送信に失敗したときは、ツールのエラーとして Agent に返し、Turn を失敗にしない。

## 理由

PR の画像は GitHub の画像プロキシ（camo）がサーバーから取得するので、Cloudflare Access の後ろの URL は表示できない。`api.tailos.app` は GitHub の Webhook と Remote MCP のために、もともと Access の外にある。ここで配れば、`tailos.app` の保護に例外を足さずに済む。

自動で消さないのは、PR が後から変更の経緯を調べる記録になるためである。期限を設けると、古い PR の画像が欠ける。

失効の操作を設けないのは、使う頻度が低い見込みで、必要になってから足せるためである。見せてはいけない画像を公開したときに、どの作業の画像かを調べて消せるよう、送り元は最初から記録する。応答のキャッシュを 1 時間に留めるのも、消した画像が残る時間を短くするためである。

1 枚 5 MiB は、公開されている camo の既定の上限に合わせた。GitHub が実際に使っている上限は公開されておらず、確認できていない。1 Turn 20 枚は、Agent が誤って送り続けるのを止めるための値で、使用実績に基づくものではない。

user-attachments は、Tailos の GitHub App のインストールトークンでは 404 になる（2026-12-08 に確認。同じ時に運用者の OAuth トークンでは成功した）。受け付ける App は GitHub 側が決めており、権限を足して解決できる見込みがない。

形式を絞るのは、認証なしで開ける Tailos の URL から、スクリプトを含む内容（SVG や HTML）を配れないようにするためである。

## 範囲と例外

[前の判断](PDR-20261208-pr-screenshot-images.md) の後継として、未決だった公開のホスト・保存期間・上限・失効の扱いを決めた。ツールを Runner のプロセスで動かすという記述は、コンテナ内の MCP サーバーに変えた。Codex に会話の開始時に渡すツールは、再開した会話に後から足せないためである。それ以外は前の判断を引き継ぐ。

- 対象は PR の本文・コメントと Issue のコメントに載せる画像。Session の画面の画像は Access の内側で扱い、この URL は使わない（suzuki3jp/tailos#220）。
- リポジトリを持つ Turn だけに渡す。それ以外の Turn では GitHub に書き込めない。
- 枚数は、形式とサイズの確認を通った画像を数える。その後の保存に失敗した分も含む。
- PR Preview では画像を配らない。
- GitHub への通信を横取りするホストは増やさない。

## 選択肢と影響

- `tailos.app` で配る案: 画像の経路だけを Access から外す設定が要り、保護の例外が増えるので採らない。
- 一定の期間で消す案: 公開され続ける範囲は狭まるが、古い PR の画像が欠けるので採らない。
- 運用者のユーザートークンで GitHub にアップロードする案: 操作が運用者の名義になり、ログイン時のトークンを保存しない方針を変える必要があるので採らない。
- 対象リポジトリの専用ブランチにコミットする案: 画像のためのブランチやコミットが増え、Tailos が push されたブランチから PR を探す仕組みにも混ざるので採らない。
- 不利益: 非公開リポジトリの画面でも、URL を知っていれば、リポジトリの権限がない人が期限なく開ける。camo のキャッシュにより、消してもしばらく見え続けることがある。
- 不利益: 認証情報がないので、Agent だけでなく、同じコンテナで動くどのプロセスも、Turn の間は画像を公開できる。

## 再検討条件

- 一つの Tailos を複数の人が使うようになった場合は、公開の範囲と、利用者が自分で画像を消す手段を見直す。
