---
schema: 1
id: PDR-20261208-composer-enter-to-send
key: web.loop-composer.keyboard-send
status: accepted
date: "2026-12-08"
decided_by: suzuki3jp
areas: [web, sessions]
keywords: [Enter, Shift+Enter, 送信, 改行, IME]
paths: [apps/web/src/features/compose-loop/ui/loop-composer.tsx]
symbols: [LoopComposer]
supersedes: []
---

# ホームと Session の入力欄で Enter を送信に使う

## 決定

ホームと Session のプロンプト入力欄では、修飾キーなしの Enter で送信し、Shift+Enter で改行する。

## 理由

両画面で同じキー操作を使うことで、入力欄からフォーカスを移さずに送信でき、複数行のプロンプトも入力できる。IME の変換確定にも Enter を使うため、変換中は送信を起動しない。

## 範囲と例外

対象はホームと Session のプロンプト入力欄。送信の可否と入力の検証には、各画面の送信ボタンと同じ条件を適用する。
