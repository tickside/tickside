# 0001 擴充功能技術棧

- **狀態**：
  - accepted（owner）：Vue、TypeScript、reka-ui、Tailwind、pnpm、oxc 工具鏈、TanStack，都用最新版。
  - provisional：WXT、Vitest、ESLint 只檢查 `.vue` 模板、Playwright smoke。
- **日期**：2026-12-03

## 背景

使用者指定：Vue、TS、reka-ui、Tailwind、pnpm、ox（oxlint / oxfmt）、TanStack，版本都用最新。其餘工具由 agent 決定。

## 決策

| 領域 | 選擇 | 決定者 |
|---|---|---|
| UI 框架 | Vue 3.5（`<script setup>`） | owner |
| 語言 | TypeScript 6（使用別名，見 [0002](0002-typescript-6-alias.md)） | owner（TS）／agent（版本策略） |
| 元件基礎 | reka-ui 2，採 shadcn-vue 模式（cva、cn、tailwind-merge） | owner（reka）／agent（模式） |
| 樣式 | Tailwind CSS 4（`@tailwindcss/vite`） | owner |
| 伺服器狀態 | TanStack Vue Query 5；長清單用 TanStack Virtual | owner（TanStack）／agent（用途） |
| 套件管理 | pnpm 12 | owner |
| Lint／格式化 | oxlint（含 type-aware、`--deny-warnings`）、oxfmt | owner |
| 擴充功能框架 | **WXT** 0.21 | agent |
| 測試 | Vitest 5：`unit` 與 `live` 兩個 project | agent |
| `.vue` 模板 lint | ESLint 加 eslint-plugin-vue，只檢查 `.vue`，與 oxlint 重疊的規則已停用 | agent |
| 視覺檢查 | Playwright（`pnpm smoke`） | agent |
| 圖示 | `@lucide/vue` | agent |
| 執行環境 | Node 24（`mise.toml`） | agent |

## 替代方案

- **擴充功能框架**：
  - Vite 加 CRXJS：社群規模與維護活躍度都不如 WXT。
  - Plasmo：以 React 為主。
  - 手寫 Vite 多入口：MV3 manifest、HMR、zip 打包都要自己處理。
  - WXT 對 Vue 有官方 module，盯盤也用 WXT，代表它可以做出同類產品。
- **只用 oxlint、不用 ESLint**：oxlint 目前無法檢查 Vue `<template>`，例如 `v-for` 缺 key、prop 命名。所以保留一層只處理 `.vue` 的 ESLint。

## 後果

- 已關閉 WXT 的自動 import（`imports: false`），所有東西都要明確 import。
- pnpm 12 預設不安裝發佈未滿一天的套件，所以「最新版」偶爾會落後一天，屬於正常現象。
- pnpm 12 對被忽略的 build script 會報錯，需要執行 build script 的套件要列在 `pnpm-workspace.yaml` 的 `allowBuilds`。

## 何時重新檢討

- WXT 停止維護，或擋住某個 MV3 功能。
- oxlint 支援 Vue 模板後，移除 ESLint。
