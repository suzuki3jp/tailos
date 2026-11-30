---
schema: 1
id: PDR-20261130-web-cloudflare-access
key: auth.web.admission
status: superseded
date: "2026-11-30"
areas: [auth, web, deployment]
keywords: [Cloudflare Access, Zero Trust, operator ID, GitHub OAuth, PR Preview]
paths:
  - apps/web/src/worker/**
  - apps/api/src/infrastructure/auth/**
  - apps/api/src/presentation/http/handlers/github-webhook/**
  - .github/workflows/deploy.yml
  - tools/preview/deploy.mjs
decided_by: suzuki3jp
---

# Tailos Web の入場を Cloudflare Access で制限する

## 決定

本番の `tailos.app` と PR Preview の Web を、ホスト名ベースの Cloudflare Access で全パス保護する。初回の Allow ポリシーは Cloudflare アカウントの登録メールアドレスに限定する。ログイン可能な利用者の設定は Access に置き、Tailos の GitHub ユーザー ID による入場制限を廃止する。

Tailos は Access 通過後に GitHub OAuth と署名済みセッション Cookie でアカウントを識別する。同じ GitHub アカウントの既存データと接続は、引き続きその内部ユーザー ID で参照する。変更リクエストの Origin 検査と、各リソースの所有者検査を維持する。

## 理由

Access をホスト全体に適用すると、Tailos の HTML、静的アセット、OAuth コールバック、ブラウザー向け API の前で同じ入場ポリシーを評価できる。利用者の許可を変更するたびに Worker を再デプロイする必要がなくなる。ホスト名ベースの設定は Session の WebSocket にも使える。保存済みの所有者と GitHub の対応を維持すると、既存の Project、Session、接続を移し替えずに導入できる。

## 範囲と例外

- `api.tailos.app` の GitHub Webhook は GitHub App の署名と既存の配送条件で認証する。対象 Project に保存された所有者の接続で Routine を実行する。
- Remote MCP は発行済みのキーを所有者、期限、失効状態に結び付けて認証する。Web の Access 許可と MCP キーの失効はそれぞれの認証で管理する。所有者未確定の診断は、GitHub に紐づくアカウントが一人の環境でそのアカウントから閲覧できる。
- 本番のデプロイ確認には `/health` 専用の Access サービストークンを使う。Preview の CI はブラウザー向け Web に資格情報を送らず、Access のチャレンジと既存の API への認証済み疎通を確認する。
- ローカル開発では GitHub OAuth またはシード済みの Tailos セッションを使う。内部の Codex smoke 起動で接続先を自動選択する場合は、一人の GitHub 連携ユーザーを確定できるときに限る。
