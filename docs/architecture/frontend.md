# 前端慣例

本文描述**現況**。技術選型的理由見 [ADR 0001](../decisions/0001-extension-stack.md)。

## Vue

- 一律使用 `<script setup lang="ts">` 加 Composition API。
- props 用 TypeScript 型別宣告（`defineProps<Props>()`），可選的 prop 不必給預設值。
- 元件命名：
  - `features/` 裡用多個單字的 PascalCase，例如 `IndexStrip.vue`。
  - `ui/` 的基礎元件以它包裝的元素命名，例如 `Button.vue`。
- **WXT 的自動 import 已關閉**（`imports: false`），所有東西都要明確 import，方便 lint、型別檢查與閱讀。
- 路徑別名：`@/` 指向 `src/`。
- 狀態管理：
  - 伺服器資料用 TanStack Query（`queries/`）。
  - 使用者設定、自選股要持久化，會走 `platform/` 的 storage 包裝。尚未實作。
  - 目前不使用 Pinia。真的出現跨元件的本地狀態需求時，再寫 ADR 決定。

## UI 元件（`src/ui/`）

- 採 shadcn-vue 的模式：以 reka-ui 的 primitive 為基礎，用 `cva` 定義樣式變體，用 `cn()` 合併 class。
- 一個元件一個資料夾，例如 `ui/button/`：
  - `Button.vue`
  - `variants.ts`
  - `index.ts`：統一 export
- `ui/` **不取資料、不碰瀏覽器 API**：只接收 props、送出 events。
- 需要 Dialog、Popover、Tooltip、Tabs、Select 等互動元件時，**先找 reka-ui 有沒有對應元件**，不要自己寫。
- 圖示用 `@lucide/vue`，個別 import（`import { PanelRight } from '@lucide/vue'`），不要整包引入。

## 樣式與設計 token

- Tailwind CSS 4，入口是 `src/styles/main.css`。
- **只用語意 token，不用調色盤原色。** 例如 `bg-surface`、`text-muted-foreground`、`border`、`text-up`、`text-down`、`text-flat`。要新增顏色時，先在 `main.css` 定義 token。
- 漲跌色依台灣慣例：**紅漲綠跌**。`text-up` 和 `text-down` 是唯一來源。
  - 之後若要支援綠漲紅跌，只要在設定中交換這兩個 token。
- 深色模式：`<html>` 加上 `.dark` class 時套用。
  - 目前跟隨系統設定（`app/mount.ts` 的 `applySystemTheme`）。
  - 之後會由使用者設定控制。
- 數字欄位一律加 `tabular-nums`，讓位數對齊、跳動時不會晃。
- 基礎字級 13px（`html` 設定），配合 popup 400 × 560 的小畫面。

## 格式化（`src/ui/format.ts`）

| 函式 | 用途 | 範例 |
|---|---|---|
| `formatPrice` | 價格，保留兩位小數 | `2,315.00` |
| `formatSigned` | 漲跌，帶正負號 | `+5.00`、`−3.20`（使用 U+2212 減號） |
| `formatPercent` | 比例轉百分比 | `+1.92%` |
| `trendClass` | 依數值正負回傳 `text-up`、`text-down` 或 `text-flat` | — |

- 沒有值時一律顯示 `—`。

## 介面尺寸

- popup：固定 400 × 560（`App.vue`）。Chrome 限制 popup 最大為 800 × 600。
- side panel：寬度由使用者拖曳決定，常見約 320–500 px，版面要能伸縮。
- 截圖檢查：`pnpm smoke` 會以 popup 400 × 560 與 side panel 380 × 800 截圖。

## 元件測試

- 純邏輯優先抽到 `domain/` 或 `queries/`，用單元測試。
- 真的需要測元件時，在檔案開頭加 `// @vitest-environment happy-dom`，搭配 `@vue/test-utils`。
- 視覺檢查以 `pnpm smoke` 的截圖為準。
