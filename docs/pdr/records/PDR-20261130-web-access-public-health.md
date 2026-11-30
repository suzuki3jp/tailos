---
schema: 1
id: PDR-20261130-web-access-public-health
key: auth.web.admission
status: accepted
date: "2026-11-30"
areas: [auth, web, deployment]
keywords: [Cloudflare Access, Zero Trust, operator ID, GitHub OAuth, PR Preview, health]
paths:
  - apps/web/src/worker/**
  - apps/web/src/app/health/route.ts
  - apps/api/src/infrastructure/auth/**
  - .github/workflows/deploy.yml
  - tools/check-production-web.mjs
  - tools/preview/deploy.mjs
supersedes: [PDR-20261130-web-cloudflare-access]
decided_by: suzuki3jp
---

# 本番 Web の稼働確認を公開し、利用者向けの経路を Access で保護する

## 決定

本番の `tailos.app` は固定の稼働確認用 JSON を返す `GET /health` と `HEAD /health` を公開する。その他の本番 Web と PR Preview の Web 全体は、ホスト名ベースの Cloudflare Access で保護する。初回の Allow ポリシーは Cloudflare アカウントの登録メールアドレスに限定し、Tailos の GitHub ユーザー ID による入場制限を廃止する。

Access を経た Tailos は GitHub OAuth と署名済みセッション Cookie でアカウントを識別する。既存データと接続は、同じ GitHub アカウントに対応する内部ユーザー ID で参照する。変更リクエストの Origin と各リソースの所有者を検査する。

## 理由

`/health` の応答は稼働状態とサービス名だけなので、認証なしでデプロイ後の疎通を確認できる。デプロイ検証に Access のサービストークンとその更新作業が不要になる。ホスト名ベースの Access は HTML、静的アセット、OAuth コールバック、ブラウザー向け API、Session の WebSocket に適用できる。GitHub と保存済み所有者の対応を使うことで、既存の Project、Session、接続をそのまま開ける。

## 範囲と例外

- 本番の CI は保護対象の代表パスが Access に転送されることをデプロイ前に確認し、デプロイ後に公開の `/health` の応答を検証する。Preview の CI は Access のチャレンジと専用プロキシ資格情報を用いた API の疎通を検証する。
- `api.tailos.app` の GitHub Webhook は GitHub App の署名と既存の配送条件で認証し、対象 Project に保存された所有者の接続で Routine を実行する。
- Remote MCP は発行済みのキーを所有者、期限、失効状態に結び付けて認証する。Web の Access 許可と MCP キーの失効はそれぞれの認証で管理する。所有者未確定の診断は、GitHub に紐づくアカウントが一人の環境でそのアカウントから閲覧できる。
- ローカル開発では GitHub OAuth またはシード済みの Tailos セッションを使う。内部の Codex smoke 起動で接続先を自動選択する場合は、一人の GitHub 連携ユーザーを確定できるときに限る。
