---
schema: 1
id: PDR-20261129-preview-github-app-repositories
key: deployment.preview-github-app-repositories
status: accepted
date: "2026-11-29"
decided_by: suzuki3jp
areas: [deployment, api, github, projects]
keywords: [PR Preview, GitHub App, リポジトリ選択, Metadata, "503"]
paths:
  - .github/workflows/preview.yml
  - tools/preview/deploy.mjs
  - docs/pr-previews.md
---

# PR Preview のリポジトリ選択に専用 GitHub App を使う

## 決定

PR Preview の Project リポジトリ候補一覧と保存時の照合に、テスト用リポジトリだけにインストールした Preview 専用 GitHub App を使う。App のリポジトリ権限は Metadata の読み取りのみとし、Webhook は無効にする。ログインには既存の Preview 専用 OAuth App を使う。

## 理由

リポジトリ選択は GitHub App の installation を根拠に候補を表示し、保存時もそのリポジトリへのアクセスを確認する。Preview に App が設定されていないと一覧取得が 503 になる。専用 App を使えば、既存の一覧と保存の挙動を検証しながら、承認された PR の API Worker に付与する GitHub アクセスをテスト用リポジトリに限定できる。

## 範囲と例外

GitHub Actions の `preview` Environment に App ID と秘密鍵を登録する。公開ジョブは、所有者がラベルで承認した head の API Worker にだけ App の資格情報を渡す。両方が未設定なら Preview の公開は続け、リポジトリ選択は既存の未設定時のエラーを返す。片方だけが設定されている場合は公開前に失敗させる。

一覧と保存時の照合は [リポジトリ選択の方針](PDR-20261114-project-repository-input.md) に従う。Preview の URL とアクセス範囲は [PR Preview の方針](PDR-20261129-pr-preview-api-workers-dev.md) を引き継ぐ。Runner、GitHub App Webhook、Cron は引き続き Preview の対象外とする。
