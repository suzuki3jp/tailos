---
schema: 1
id: PDR-20261217-scheduled-routines
key: routine.trigger.schedule
status: accepted
date: "2026-12-17"
areas: [triggers, sessions, web]
keywords: [定期実行, cron, 毎時, 毎日, 毎週, 毎月, タイムゾーン, 夏時間]
paths:
  - apps/api/src/application/routines/**
  - apps/api/src/bootstrap/scheduled-routines.ts
  - apps/web/src/_pages/projects/ui/routine-panel.tsx
  - apps/web/src/_pages/routines/**
symbols: [dispatchScheduledRoutines, matchesSchedule]
supersedes: []
decided_by: suzuki3jp
---

# Routine の定期実行は設定時の現地時刻で判定し、毎回 Session を始める

## 決定

Project の所有者は Routine を毎時、毎日、毎週、毎月で起動できる。頻度に続けて、毎時は 0・15・30・45 分、毎日は時、毎週は曜日と時、毎月は日付と時を選ぶ。毎時以外は指定した時の 0 分に起動する。

新規設定はブラウザーのタイムゾーンを使う。繰り返し条件には現地の時刻と IANA タイムゾーンを保存し、各回の予定時刻は UTC で識別する。設定と Routine の表示にはタイムゾーンを明記する。

## 理由

毎日や毎週の作業は、現地の時刻で指定できると予定を判断しやすい。現地時刻に対応する UTC 時刻は夏時間で変化するため、繰り返しを解釈するタイムゾーンも保持する。毎回 Session を分けると、実行結果を Routine ごとに確認でき、各回の作業環境を独立させられる。

## 範囲と例外

- 月に存在しない日や、時刻が進んで飛ばされた回は起動しない。同じ現地時刻が二度現れる場合は最初の回を対象にする。
- 予定回ごとに新しい Session と最初の Turn を受け付ける。同じ予定回の再配送は一回にまとめる。前の予定回の実行状態は受付条件に含めない。未配送の回の補完や起動後の監視は定期実行の責務に含めない。
- Project の所有者の接続と Routine の実行設定で起動する。GitHub の送信者は存在しないため、定期実行の設定に許可ユーザーは要求しない。Routine 詳細の Recent sessions に定期実行で開始した Session も表示する。

## 選択肢と影響

UTC で繰り返す方式では、夏時間の前後で利用者が指定した現地時刻がずれる。現地時刻を維持する方式では UTC の予定時刻が季節によって変わり、存在しない現地時刻の回は起動しない。
