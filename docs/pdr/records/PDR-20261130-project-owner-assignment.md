---
schema: 1
id: PDR-20261130-project-owner-assignment
key: project.ownership.assignment
status: accepted
date: "2026-11-30"
areas: [projects, auth, deployment]
keywords: [owner_id, 内部ユーザー ID, 既存 Project, 所有者移行, Cloudflare Access]
paths:
  - apps/api/scripts/deploy.mjs
  - apps/api/src/infrastructure/d1/projects.ts
  - apps/api/src/application/routines/dispatch-issue.ts
supersedes: [PDR-20261116-project-owner-assignment]
decided_by: suzuki3jp
---

# Project は保存済みの内部ユーザー ID で所有者を決める

## 決定

`projects.owner_id` に Tailos の内部ユーザー ID を保存する。新規作成と旧形式のインポートでは認証済みの作成者を所有者とする。既存 Project の設定取得・変更・削除・履歴は所有者に限定する。Webhook で受け付けた Routine の接続も、対象 Project の所有者から決める。

未割り当ての旧 Project が残る環境では、従来の運用者と GitHub アカウントの対応を確認して未割り当て分を移行し、デプロイを再実行する。デプロイは SQL migration 後に未割り当て件数を確認し、残っていれば公開前に停止する。

## 理由

保存済みの所有者があれば、Web への入場ポリシーを Cloudflare Access に移したあとも、Project の管理と Webhook の起動で同じアカウントを使える。移行時の GitHub ID をデプロイ設定から外すと、別の利用者の追加や Access のポリシー変更が既存の所有権に影響しない。所有者を確認できない旧データは、公開前に対応を確定する。

## 範囲と例外

削除済み Project と変更履歴にも保存済みの所有者を適用する。旧形式の移行では UUID、時刻、revision、変更履歴を保持し、未割り当ての既存行の所有者を最終更新者から推測しない。migration 後に旧 Worker が追加した行に、互換トリガーが認証済みの作成者と名前を保存する歴史的な互換処理は引き継ぐ。名前の初期値と入力規則は既存の Project の規則に従う。

この移行は Project の所有者の確認と保存に限る。同一リポジトリに対する Project の一意制約を適用する。
