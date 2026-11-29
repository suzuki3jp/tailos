---
schema: 1
id: PDR-20261130-design-system-button-switch
key: web.design-system.button-switch
status: accepted
date: "2026-11-30"
decided_by: suzuki3jp
areas: [web, design-system]
keywords: [Button, Switch, ボタン, スイッチ, Figma]
paths:
  - apps/web/src/shared/ui/design-systems/button.tsx
  - apps/web/src/shared/ui/design-systems/switch.tsx
  - apps/web/src/shared/styles/tokens.css
symbols: [Button, Switch]
---

# Tailos の Button と Switch を共通 UI にそろえる

## 決定

Button の `default` はベージュの背景、`destructive` は薄い赤の背景と赤の文字を使う。標準サイズは高さ 32px、左右の余白は各 12px、角丸は 6px とする。この 2 種類の Button はホバー・押下時に不透明度 90%、無効時に 60% とし、キーボードフォーカスを枠で表示する。

Switch は幅 44px、高さ 24px のベージュのトラックと直径 22px のつまみを使う。オフではトラックの不透明度を 60% にしてつまみを左に置き、オンでは不透明度を 100% にして右に置く。

## 理由

デザインで定義した見た目と操作状態を共通 UI から利用できるようにする。通常操作と削除などの操作は色で区別し、Switch はつまみの位置でもオン・オフを判別できる。

## 範囲と例外

Web の共有 Button と Switch が対象。Button の既存の追加サイズとバリエーションは引き続き利用できる。キーボード操作、フォーカス、支援技術向けの状態は既存の共通 UI と同じく React Aria が扱う。各画面への導入と保存方法は個別に扱う。
