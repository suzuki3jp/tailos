---
schema: 1
id: PDR-20261219-routine-edit-modal
key: web.routines.edit-modal
status: superseded
date: "2026-12-19"
areas: [web, triggers]
keywords: [Routine, Routine 編集, Edit routine, モーダル, Modal, Trigger, Allowed actors, 許可ユーザー, Cron, Instructions, revision]
paths:
  - apps/web/src/_pages/routines/**
  - apps/web/src/entities/routine/**
symbols: [EditRoutineModal, TriggerFields, routineDraft, routineSettings, isRoutineChanged, saveRoutine]
supersedes: []
decided_by: suzuki3jp
---

# Routine の詳細ページの Edit から、モーダルで Routine を編集できるようにする

## 決定

Routine の詳細ページ（`/{projectId}/routines/{routineId}`）の Edit ボタンで「Edit routine」モーダルを開き、その場で Routine を編集できるようにする。

- 編集できる項目は、名前（Name）、プロンプト（Instructions）、Model Provider・モデル・effort、Trigger。
- Trigger は種類（GitHub event / Cron）と、それぞれの条件を編集できる。
  - GitHub event: イベント。`Issue: labeled` ではラベルも編集できる。許可ユーザー（Allowed actors）はカンマまたは空白で区切って入力する。
  - Cron: 頻度と時刻。
- 編集中に Trigger の種類やイベントを変えてもよい。
- 保存は既存の Routine 更新 API に、読み込んだ時点の `revision` を付けて送る。他で更新されていた場合は保存せず、競合のメッセージを表示する。
- 保存すると Routine の一覧を取得し直し、モーダルを閉じる。変更がない間は保存ボタンを押せない。

## 理由

これまで Routine を編集できるのは Settings（`/projects`）の管理フォームだけで、詳細ページで内容を確認しても、編集するには画面を移る必要があった。詳細ページから同じ API で編集できれば、確認と修正を一か所で行える。

許可ユーザーは [Routine に置く判断](PDR-20261124-project-settings-routine-actors.md) のとおり GitHub の Trigger で必須となっている。そのため、Cron から GitHub event に切り替えても保存できるよう、モーダルに入力欄を置く。

## 範囲と例外

- 有効・無効の切り替えと削除は、このモーダルの対象外とする。保存時は保存済みの `enabled` をそのまま送る。有効な Routine の保存には、従来どおり接続とモデル設定の検証がかかる（[設定の検証](PDR-20261118-routine-configuration-validation.md)）。
- Routine が持つ Trigger は、当面は一つのまま（[一覧・詳細ページの判断](PDR-20261128-routine-pages.md)）。モーダルの追加ボタン（+）はまだ表示しない。複数の Trigger への対応は issue #258 で扱う。
- Trigger の種類を変えても、プロンプトは書き換えない。Settings で新しく Routine を作るときは、種類に応じた既定のプロンプトが入る。
- GitHub event から Cron に切り替えると、許可ユーザーは空にして保存する。Cron の時刻は、保存済みのタイムゾーンで判定する。新しく Cron にする場合は、ブラウザのタイムゾーンを使う（[定期実行の判断](PDR-20261217-scheduled-routines.md)）。
- モデルと effort は、メッセージ入力欄と同じメニューで選ぶ。Provider をまたいでモデルを選んだ場合、effort は既定に戻す。Provider とモデルを一つのメニューで同時に選ぶため、選んだモデルは保持する（[候補の判断](PDR-20261126-routine-model-options-provider.md)）。
- コメントで起動する Trigger のコマンドは `plan` のまま変更できない。

## 選択肢と影響

- 詳細ページから Settings の管理フォームへ移動させる案: 確認と修正の間に画面遷移が入るため採らない。
- Trigger の種類を、作成後は変えられないようにする案: Settings の編集フォームはこの形。モーダルでは Figma のデザインどおり種類を選べるようにする。種類を変えたときに、それまでの Session がどう扱われるかは確認していない。
