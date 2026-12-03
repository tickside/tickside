# 0004 K 線圖表用 lightweight-charts

- **狀態**：provisional（已安裝套件，尚未接上畫面）
- **日期**：2026-12-03

## 背景

- 需要分時圖、K 棒、成交量副圖、技術指標疊加，支援縮放與拖曳。
- popup 和 side panel 會反覆開關，圖表要輕量而且能完整釋放資源。

## 決策

使用 TradingView **lightweight-charts v5**。使用規則見 [performance.md](../architecture/performance.md)「K 線圖」：

- 延遲載入。
- 一個畫面一個實例，並用 `markRaw`。
- 輪詢時用 `update()` 只更新最後一根。
- unmount 時呼叫 `remove()`。

## 替代方案

| 方案 | 不選的原因 |
|---|---|
| ECharts（yStock 使用） | 完整引入很大，需要按需組裝；K 線互動不如金融專用庫順手 |
| Highcharts Stock | 商用授權 |
| 自己用 canvas 繪製 | 縮放、十字線、座標軸等細節成本高 |
| uPlot | 很快也很小，但沒有內建 K 棒，金融互動要自己補 |

## 後果

- 套件約 55 KB gzip（實測 v5.3，含 Candlestick、Histogram、Line），**必須延遲載入**，不能進首次載入的 bundle。
- 授權是 Apache-2.0，需要保留 attribution。預設圖上會有 TradingView 的 logo 連結，盯盤用 `attributionLogo: false` 關掉；關掉時要在其他地方註明來源，接上畫面時處理。

## 何時重新檢討

- 需要 lightweight-charts 做不到的圖形，例如籌碼分布的橫向長條圖。屆時可針對那張圖另外處理，不必全部替換。
