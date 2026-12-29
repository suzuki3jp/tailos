---
schema: 1
id: PDR-20261228-session-reply-images
key: sessions.reply-images
status: accepted
date: "2026-12-28"
areas: [sessions, agent, web, api, security]
keywords: [Session, 返答, 出力, 画像, スクリーンショット, スクショ, 添付, attach_image, tailos_images, publish_image, R2, 非公開, Cloudflare Access, 上限, 保存期間, 実行タイムライン]
paths:
  - packages/core/src/images.ts
  - apps/api/src/bootstrap/image-egress.ts
  - apps/api/src/infrastructure/r2/**
  - apps/api/src/infrastructure/d1/session-images.ts
  - apps/api/src/infrastructure/d1/sessions.ts
  - apps/api/src/infrastructure/session-images.ts
  - apps/api/src/infrastructure/cloudflare/runner-container.ts
  - apps/api/src/presentation/http/handlers/sessions/**
  - apps/runner/src/image-mcp.ts
  - apps/runner/src/image-tool.ts
  - apps/runner/src/codex-agent.ts
  - apps/runner/src/claude-agent.ts
  - apps/web/src/_pages/session-detail/**
symbols: [ImageUploadEgress, publishFromTurn, admitImage, imageMcpServer, createImageMcp]
supersedes: []
decided_by: suzuki3jp
---

# Agent は Session の返答に画像を添付でき、Tailos は非公開で保存して返答の本文の下に並べる

## 決定

Agent が Session の返答にスクリーンショットなどの画像を添付できるようにする。

- **ツール:** PR の画像と同じコンテナ内の MCP サーバー `tailos_images` に、`attach_image`（画像ファイルの絶対パスと代替テキスト）を加える。送信先も同じ `images.tailos.internal` とし、パスで PR の画像と分ける。送り元の Session と Run は、PR の画像と同じく、どの Session のコンテナから来たかで Workers 側が決める。Tailos の認証情報はコンテナに置かない。
- **渡す Turn:** リポジトリの有無によらず、すべての Turn に `attach_image` を渡す。`publish_image` は従来どおりリポジトリを持つ Turn だけに渡す。
- **使える期間:** Agent が Turn で作業している間だけとする。
- **保存:** 非公開の R2 に、PR の画像とは別の場所で保存し、D1 で Session と Run に結び付ける。PR の画像を配る `/images/<id>` からは読めない。
- **配信:** Web と同じオリジンの Session の API から、Session の所有者であることを確かめて返す。公開 CDN や他の利用者と共有するキャッシュに置かない。応答には `X-Content-Type-Options: nosniff` と、スクリプトを読み込ませない `Content-Security-Policy` を付ける。
- **表示:** Run が成功したときの Agent の返答で、本文の下に添付した順に並べ、選ぶと大きく表示する。本文の中の位置は指定できない。本文の Markdown の画像は従来どおり代替テキストを表示し、外部の画像は読み込まない。
- **形式と上限:** PNG・JPEG・GIF・WebP だけを受け付け、ファイルの中身で確かめる。1 枚 5 MiB、1 Turn 10 枚とし、PR の画像の枚数とは別に数える。
- **保存期間:** 期限を設けず、自動では消さない。
- **説明:** ツールとサーバーの説明で、添付した画像は Session の画面にだけ表示されて公開されないこと、PR や Issue に載せるには `publish_image` を使うこと、秘密の写った画像を添付しないことを伝える。

送信や保存に失敗したときは、ツールのエラーとして Agent に返し、Turn を失敗にしない。

## 理由

Agent は Browser Run で画面を確かめられるが、その画面を利用者に見せる手段は PR に載せることしかない。PR を作らない依頼や、リポジトリを持たない Turn では、画像を見せられない。Session の返答に画像を添えられれば、利用者は Agent が何を確かめたかを返答と一緒に見られる。

非公開にするのは、Session には PR に出さない作業途中の画面や、非公開リポジトリの画面が写りうるためである。PR の画像は GitHub の画像プロキシがサーバーから取得するので、Cloudflare Access の外で公開するしかない。Session の画面は Tailos が Access の内側で表示するので、公開する必要がない。

入口を PR の画像と同じサーバーと送信先にするのは、ファイルを送り、形式と大きさを確かめて保存するところまでが同じで、違いが保存先と公開範囲だけだからである。別のサーバーにすると、プロセス、bundle、Codex と Claude への登録、送信の受け口がもう一組増える。その代わり、Agent がツールを取り違えると Session に出すつもりの画像が公開されうるので、説明で公開と非公開をはっきり分ける。

構造化出力に画像の欄を足すのではなくツールにするのは、構造化出力を持つのがリポジトリを持つ Turn だけで、画像を Runner の結果に載せて運ぶことにもなるためである。ツールなら、PR の画像の送信と確認の仕組みをそのまま使える。

本文の下に並べるのは、本文の中に置くには Markdown の表示の判断を変え、Tailos 独自の参照の書き方を Agent に覚えさせる必要があるためである。並べるだけなら、本文の表示の規則を変えずに済む。

すべての Turn に渡すのは、画像を見せたい場面がリポジトリの有無で変わらないためである。`publish_image` をリポジトリを持つ Turn に限る理由（それ以外の Turn では GitHub に書き込めない）は、Session の画像には当てはまらない。

1 Turn 10 枚は、一つの返答の下に並べて見比べられる量として決めた値で、使用実績に基づくものではない。PR の画像と別に数えるのは、片方を使い切っても、もう片方が使えるようにするためである。形式と 1 枚 5 MiB は、PR の画像の確認をそのまま使うために揃えた。

自動で消さないのは、返答の本文と同じく、後から作業の経緯を確かめる記録になるためである。

## 範囲と例外

- 対象は Agent の返答（出力）の画像とする。ユーザーが入力に画像を添付すること（suzuki3jp/tailos#220 の残り）は扱わない。後から入力にも使えるよう、保存した画像は Session と Run に結び付け、メッセージとの結び付きを必須にしない。
- 失敗・中断した Run には返答がないので、その Run で添付した画像は表示しない。保存した画像は残り、消す仕組みは設けない。
- 実行タイムラインでは画像そのものを表示しない。ツールの呼び出しとして、名前と引数だけを、ほかのツールと同じ検査を通して表示する（[実行タイムラインの判断](PDR-20261121-session-execution-timeline.md)）。画像の中身は秘密情報を検査できない。
- 長い返答の書き直しを求めても（[長い返答の判断](PDR-20261113-003.md)）、それまでに添付した画像は返答に残る。
- Remote MCP の調査用ツール（`read_message` など）では画像を返さない。
- 本文の Markdown の表示は [Markdown の判断](PDR-20261126-session-message-markdown.md) を変えない。PR と Issue の画像の扱いは [PR の画像の判断](PDR-20261227-pr-images-public-url.md) を変えない。

## 選択肢と影響

- 別の MCP サーバーにする案: 取り違えの心配はなくなるが、同じ働きの仕組みがもう一組増えるので採らない。
- PR の画像の公開 URL を返答の本文に書かせ、Session でも表示する案: Session の画像が認証なしで誰でも開けるようになるので採らない。
- 本文の中の好きな位置に置く案: Markdown の表示の判断を変え、独自の参照の書き方が要るので、今回は採らない。
- 画像の URL を `session_messages` の返答の本文に足す案: 画像は返答の行ができる前に届くので、Run の成功まで別の置き場所が要る。また、本文は Agent が書くテキストなので、Tailos が足した画像と Agent が書いた画像の記法を見分けられず、本文の長さの上限や Remote MCP の `read_message` にも混ざるので採らない。
- `session_messages` に画像の一覧の列（NULL を許す JSON）を足す案: テーブルは増えないが、画像の一覧を Run の成功時に返答と一緒に書き込むため、再試行や失敗の扱いがある Run の確定処理に画像を通す必要がある。別のテーブルなら、画像を受け取った時点で 1 行書くだけで確定処理を変えずに済み、どの Session・Run の画像かを画像ごとに D1 で探せるので、こちらを採る。
- 不利益: Agent が誤って `publish_image` を使うと、Session に出すつもりの画像が公開される。説明で防ぐだけで、仕組みでは止めない。
- 不利益: 認証情報がないので、Turn の間は、同じコンテナで動くどのプロセスも画像を添付できる（PR の画像と同じ）。
- 不利益: 失敗・中断した Run で添付した画像は、表示されないまま保存され続ける。

## 再検討条件

- Agent が `publish_image` と `attach_image` を取り違える例が出た場合は、別のサーバーに分けることを見直す。
- 失敗・中断した Run の画像を見たいという要望や、保存量が問題になった場合は、表示や削除の扱いを見直す。
