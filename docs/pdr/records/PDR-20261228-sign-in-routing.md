---
schema: 1
id: PDR-20261228-sign-in-routing
key: auth.sign-in.routing
status: accepted
date: "2026-12-28"
decided_by: suzuki3jp
areas: [auth, web, api]
keywords: [ログイン, サインイン, /sign-in, /login, リダイレクト, returnTo, 未認証, 期限切れ, ログアウト, オープンリダイレクト, "401"]
paths:
  - apps/web/src/app/sign-in/**
  - apps/web/src/app/(management)/login/**
  - apps/web/src/_pages/sign-in/**
  - apps/web/src/widgets/page-shell/api/**
  - apps/web/src/widgets/request-state/**
  - apps/web/src/shared/lib/sign-in-path.ts
  - apps/api/src/presentation/http/handlers/login/**
  - apps/api/src/infrastructure/auth/login.ts
symbols: [SignInPage, signInPath, safeReturnTo, prefetchSidebar]
supersedes: []
---

# 未ログインの利用者を `/sign-in` に集め、ログイン後に元のページへ戻す

## 決定

ログイン専用のページを `/sign-in` に置く。ほかの画面にはログインのボタンやフォームを置かない。

- 未ログインでサイドバーを持つ画面を開いた場合は、画面を描画せず `/sign-in?returnTo=元のパス` へリダイレクトする。
- ログイン済みで `/sign-in` を開いた場合は `returnTo` へ、なければアカウントホーム `/` へリダイレクトする。GitHub でのログインに成功した後も `/sign-in` に戻り、同じ規則で移動する。
- GitHub でのログインの失敗・キャンセルは、`returnTo` を保ったまま `/sign-in` に表示する。
- 表示中の画面でデータの取得が 401 になった場合も `/sign-in` へ移動する。メッセージの送信が 401 になった場合は自動で移動せず、入力を残してログインへのリンクを示す。
- ログアウト後は `/sign-in` へ移動する。

ログイン状態は両方向とも本人のプロフィール API の結果で判定する。401 だけを未ログインとし、それ以外の失敗ではリダイレクトせず再試行の操作を示す。

`returnTo` は Web と同じオリジンのパスだけを受け付ける。それ以外は `/` として扱う。

`/login` は、ログアウトと MCP・Agent 接続への入口を持つ以前のアカウント画面として残す。代わりの機能が揃った時点で廃止する。

## 理由

未ログインの画面には使える操作がなく、サイドバーや一覧ごとにログインの導線を出し分けると、画面を増やすたびに同じ処理が要る。行き先を一つにすれば、各画面はログイン済みの状態だけを扱える。

GitHub Issue のコメントには Session へのリンクを載せている。ログイン後に必ずホームへ移すと、利用者は元のリンクを開き直すことになるため、元のページへ戻す。

Cookie の有無で判定すると、期限切れの Cookie が残っているときに `/sign-in` と元の画面の間でリダイレクトが繰り返される。両方向で同じ API の結果を使えば判定が食い違わない。API の障害を未ログインと扱うと、ログインし直しても解決しない画面へ利用者を送ることになる。

任意の URL を `returnTo` に許すと、Tailos のログインを経由して外部のサイトへ誘導できてしまう。

## 範囲と例外

Web の画面に適用する。API は従来どおり 401 を返し、リダイレクトしない。`/health` とログインの API は対象外。

ログアウトは、サイドバーのアカウント表示から開くメニューへ移す予定である。それまでは `/login` に残す。

## 選択肢と影響

`/login` をログイン専用のページに変える案は、ログアウトと MCP 接続への入口を先に移す必要があるため採用しない。

不利益として、入力中に裏側の再取得が 401 になると画面ごと移動し、送信前の入力が失われる。ログインの有効期間は 7 日で延長しないため、使い続けていても起こり得る。
