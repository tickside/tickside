# 0003 在來源邊界用 zod/mini 驗證

- **狀態**：provisional
- **日期**：2026-12-03

## 背景

- 資料來源都是非官方、沒有文件的端點，格式隨時可能改變。例如證交所 `T86_ALL` 已經失效。
- 沒有驗證的話，格式一改就會在 UI 深處出現 `undefined`，很難追查。

## 決策

- 每個端點模組都用 zod schema 驗證回應，只列出實際用到的欄位。
- 驗證失敗時拋出 `SourceError('schema')`，明確表示上游改了格式。
- 使用 **`zod/mini`**，不用 classic API：
  - 實測在 popup 首次載入的 bundle 中，classic zod 佔 76 KB（未壓縮，總量 224 KB）。
  - 改用 mini 後總量降到 159 KB。
- `data/http/request.ts` 只依賴 `zod/v4/core`（`$ZodType`、`safeParse`），classic 與 mini 的 schema 都能傳入。

## 替代方案

- **不驗證，只寫 TypeScript 型別**：上游改格式時不會有錯誤訊號。
- **valibot**：更小，但使用者已熟悉 zod，生態也較大。mini 的大小已在預算內。
- **zod classic**：API 較順手，但對首次載入的成本太高。

## 後果

- `zod/mini` 用函式寫法：`z.optional(z.string())`，而不是 `.optional()`。
- mini 的錯誤訊息比較簡略。`SourceError` 已經帶有 source、kind、url，足夠定位問題。

## 何時重新檢討

- 首次載入預算變寬鬆，而且 mini 的寫法明顯拖慢開發。
- 或是出現更小、相容的方案。
