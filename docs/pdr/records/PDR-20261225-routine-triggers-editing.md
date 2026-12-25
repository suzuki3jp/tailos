---
schema: 1
id: PDR-20261225-routine-triggers-editing
key: web.routines.edit-modal
status: accepted
date: "2026-12-25"
areas: [web, triggers]
keywords: [Routine, Routine 編集, 複数トリガー, Triggers, Labels, カンマ区切り, Settings, Edit routine, モーダル, Modal, Trigger, Allowed actors, 許可ユーザー, Cron, Instructions, revision]
paths:
  - apps/web/src/_pages/routines/**
  - apps/web/src/entities/routine/**
  - apps/web/src/_pages/projects/ui/routine-panel.tsx
symbols: [EditRoutineModal, RoutineForm, RoutinePanel, maxTriggers, parseLabels, TriggerFields, routineDraft, routineSettings, isRoutineChanged, saveRoutine]
supersedes: [PDR-20261219-routine-edit-modal]
decided_by: suzuki3jp
---

# 複数の Trigger は Routine のモーダルで編集し、Settings の編集フォームでは表示だけにする

## 決定

Routine の詳細ページ（`/{projectId}/routines/{routineId}`）の Edit ボタンで「Edit routine」モーダルを開き、その場で Routine を編集する。Trigger は 1〜10 件を設定できる（[複数の Trigger の判断](PDR-20261225-routine-multiple-triggers.md)）。

- 編集できる項目は、名前（Name）、プロンプト（Instructions）、Model Provider・モデル・effort、Trigger。
- Trigger は + ボタンで追加し、1 件ずつ削除できる。最後の 1 件は削除できず、10 件あると追加できない。一覧ページの New のモーダルでも同じ操作ができる。
- Trigger ごとに、種類（GitHub event / Cron）と、それぞれの条件を編集できる。
  - GitHub event: イベント。`Issue: labeled` ではラベルも編集でき、複数のラベルはカンマで区切って入力する。入力規則を共通にし、バックスラッシュはラベル名の文字として扱う。保存済みのラベル名にカンマが含まれる場合も、モーダルで保存するとカンマで分割される。許可ユーザー（Allowed actors）はカンマまたは空白で区切って入力する。
  - Cron: 頻度と時刻。
- 編集中に Trigger の種類やイベントを変えてもよい。
- 保存は既存の Routine 更新 API に、読み込んだ時点の `revision` を付けて送る。他で更新されていた場合は保存せず、競合のメッセージを表示する。
- 保存すると Routine の一覧を取得し直し、モーダルを閉じる。変更がない間は保存ボタンを押せない。重複する Trigger は保存時に API がまとめるため、保存後の件数が入力より少なくなることがある。
- Settings（`/projects`）の編集フォームでは Trigger を表示だけにし、詳細ページへのリンクを置く。追加フォームでは Trigger を 1 件だけ設定できる。

## 理由

以前は Routine を編集できるのが Settings（`/projects`）の管理フォームだけで、詳細ページで内容を確認しても、編集するには画面を移る必要があった。詳細ページから同じ API で編集できれば、確認と修正を一か所で行える。

Trigger を編集する画面が 2 つあると、追加・削除・許可ユーザーの入力を二重に保つことになる。編集はモーダルに寄せ、Settings には、モーダルにない有効・無効の切り替えと削除、履歴、種類に応じた既定のプロンプトでの追加を残す。

許可ユーザーは [Routine に置く判断](PDR-20261124-project-settings-routine-actors.md) のとおり GitHub の Trigger で必須となっている。そのため、Cron から GitHub event に切り替えても保存できるよう、モーダルに入力欄を置く。

## 範囲と例外

- 有効・無効の切り替えと削除は、このモーダルの対象外とする。保存時は保存済みの `enabled` をそのまま送る。有効な Routine の保存には、従来どおり接続とモデル設定の検証がかかる（[設定の検証](PDR-20261118-routine-configuration-validation.md)）。
- 採択済みの記録のうち、[閲覧の判断](PDR-20261128-routine-pages.md) の「Triggers には一件だけ表示する」と、[作成の判断](PDR-20261225-routine-new-modal.md) の「Trigger は一つだけ設定できる」を、この判断で置き換える。詳細ページにはすべての Trigger を並べ、一覧の行には 1 件目と残りの件数を表示する。
- Trigger の種類を変えても、プロンプトは書き換えない。Settings で新しく Routine を作るときは、種類に応じた既定のプロンプトが入る。
- GitHub event から Cron に切り替えると、その Trigger の許可ユーザーは保存しない。Cron の時刻は、保存済みのタイムゾーンで判定する。新しく Cron にする場合は、ブラウザのタイムゾーンを使う（[定期実行の判断](PDR-20261217-scheduled-routines.md)）。
- モデルと effort は、メッセージ入力欄と同じメニューで選ぶ。Provider をまたいでモデルを選んだ場合、effort は既定に戻す。Provider とモデルを一つのメニューで同時に選ぶため、選んだモデルは保持する（[候補の判断](PDR-20261126-routine-model-options-provider.md)）。

## 選択肢と影響

- Settings の編集フォームでも複数の Trigger を編集できるようにする案: 同じ入力欄を 2 か所で保つことになるため採らない。
- 詳細ページから Settings の管理フォームへ移動させる案: 確認と修正の間に画面遷移が入るため採らない。
- Trigger の種類を、作成後は変えられないようにする案: 以前の Settings の編集フォームはこの形だった。モーダルでは Figma のデザインどおり種類を選べるようにする。種類を変えたときに、それまでの Session がどう扱われるかは確認していない。
