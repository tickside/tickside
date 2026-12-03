# 0002 TypeScript 6 別名

- **狀態**：provisional
- **日期**：2026-12-03

## 背景

- npm 上 `typescript@latest` 是 7.0.2，也就是 Go 原生版。
- 7.0 **沒有 JavaScript compiler API**，而 vue-tsc、Volar、typescript-eslint 都依賴這個 API。
- 實際裝上 7.0 後，vue-tsc 3.3 會因為找不到 `./lib/tsc` 而失敗。
- TypeScript 團隊公告建議 Vue 專案暫時用 `@typescript/typescript6` 別名。7.1 才會恢復 API，目前還在 beta。

## 決策

在 `package.json` 宣告：

```json
"typescript": "npm:@typescript/typescript6@^6.0.2"
```

讓 vue-tsc 與編輯器使用 TS 6。

## 替代方案

- **同時安裝 `@typescript/native`（TS 7）跑 `.ts` 檢查**：本專案大部分型別錯誤出在 `.vue` 與跨層型別，只有 vue-tsc 能涵蓋，雙軌檢查得不償失。
- **TS 7.1 beta 加 Vue Language Tools v4 alpha**：工具鏈不穩定，不適合當基礎設施。

## 何時重新檢討

TypeScript 7.1 正式版發布，而且 vue-tsc 或 `@vue/content-mapper` 有正式支援時。屆時移除別名，並把本 ADR 標成 superseded。
