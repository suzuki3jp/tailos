---
schema: 1
id: PDR-20261130-routine-detail-title
key: web.routines.detail-title
status: accepted
date: "2026-11-30"
areas: [web, triggers]
keywords: [Routine 名, Routine 詳細, 見出し, 省略, ellipsis, truncate]
paths:
  - apps/web/src/_pages/routines/ui/routine-detail.tsx
symbols: [RoutineDetail]
decided_by: suzuki3jp
---

# Routine 詳細の長い見出しを一行で省略する

## 決定

Routine 詳細の見出しは一行で表示し、使える幅に名前が収まらない場合は末尾を省略記号で示す。横並びのヘッダーでは Enabled、Edit、Delete に必要な幅を確保する。

## 理由

空白のない長い名前でも見出しを本文幅に収め、名前が横並びの操作群を本文の外へ押し出すことを防ぐ。

## 範囲と例外

Routine 詳細の見出しに適用する。見出しのテキストには Routine 名の全文を保持する。
