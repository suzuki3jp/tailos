---
schema: 1
id: PDR-20261225-routine-new-modal
key: web.routines.new-modal
status: accepted
date: "2026-12-25"
areas: [web, triggers]
keywords: [Routine, Routine 作成, Routine 追加, New routine, New, モーダル, enabled, 有効, 無効, 初期値, 空欄]
paths:
  - apps/web/src/_pages/routines/**
  - apps/web/src/entities/routine/**
symbols: [NewRoutineButton, NewRoutineModal, emptyRoutineDraft, routineSettings, saveRoutine]
supersedes: []
decided_by: suzuki3jp
---

# Routine の一覧ページの New から、空欄のモーダルで Routine を有効な状態で作成する

## 決定

Routine の一覧ページ（`/{projectId}/routines`）の New ボタンで、[Edit routine](PDR-20261219-routine-edit-modal.md) と同じ形式のモーダルを空欄で開き、Routine を作成できるようにする。

- 作成した Routine は有効な状態（`enabled: true`）で保存する。Trigger の条件を満たせば、作成直後から起動する。
- 名前、プロンプト、ラベル、許可ユーザーは空欄から入力する。Settings の追加フォームと違い、Trigger の種類に応じた既定のプロンプトやラベルは入れない。

## 理由

モーダルには有効・無効の欄がなく、詳細ページの Enabled スイッチは表示専用になっている。無効で作成すると、動かすために Settings（`/projects`）へ移動しなければならない。GitHub の Trigger は許可ユーザーの入力が必須なので、有効で作成しても、起動できる人は作成者が指定した範囲に限られる。

## 範囲と例外

- 有効な Routine の保存には、接続とモデル設定の検証がかかる（[設定の検証](PDR-20261118-routine-configuration-validation.md)）。選んだ Provider の接続を確認できない場合は保存せず、モーダルにエラーを表示する。無効な Routine を下書きとして作る場合は Settings を使う。Settings の追加フォームの初期値は無効のまま変えない。
- 選択式の項目には空欄がないため、Provider は Codex（モデルと effort は既定）、Trigger は GitHub event の `Issue: labeled` を最初の選択とする。Cron を選んだ場合の初期値は毎時 0 分で、ブラウザのタイムゾーンを使う。
- Trigger は一つだけ設定できる。複数の Trigger への対応は issue #258 で扱う。

## 選択肢と影響

- 無効で作成する案: Provider が未接続でも保存できる。一方、作成しただけでは動かず、同じ画面から有効にする手段もないため採らない。

## 再検討条件

詳細ページやモーダルで有効・無効を切り替えられるようになったときに見直す。
