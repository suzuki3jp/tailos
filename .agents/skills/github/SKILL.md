---
name: github
description: Tailos の GitHub PR や Issue を調べ、依頼された GitHub 操作を行う。
---

# GitHub 操作

- 利用可能な GitHub コネクタ、または認証済みの `gh` を使う。`gh` では `gh pr`、`gh issue`、`gh api` を使い、必要に応じて `gh api graphql` を使う。
- 対象のリポジトリと PR・Issue 番号を確定してから操作する。一覧は必要なページをすべて取得する。
- 書き込みの範囲は依頼に従う。レビューでは対象 PR のレビュー、コメント、指摘スレッドへの返信と resolve、ラベル更新に限定する。ドラフト PR の作成は明示的に依頼された場合に行う。
- PR を作成する場合は、タイトルを英語の Conventional Commits 形式にし、本文は日本語で書く。本文は `.github/pull_request_template.md` を参照して作成する。
- 画面の見た目を変える PR では、テンプレートの「見た目の変化」の表に画面や状態ごとに変更前後のスクリーンショットを載せる。画像を用意できない欄には「新規画面」などの理由を書く。Tailos の Turn では `tailos_images` の `publish_image` で画像を公開し、返された URL を使う。URL は誰でも開けるので、秘密や個人情報の写った画像は公開しない。
- 認証や権限で失敗した場合は、接続や実行環境を確認する。`gh` の未認証が確認できた場合は、対話セッションなら `gh auth login` を案内し、Routine なら必要な接続や権限をセッションで報告する。
