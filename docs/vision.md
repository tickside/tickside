# 產品定位

## 一句話

一個**插件形態**的台股看盤工具：上班時看一眼方便，功能介於 yStock 與三竹之間，比現有任何台股插件都多。

## 背景

- 使用者平常用三竹（手機、Windows）看盤，瀏覽器端目前用 yStock。
- 上班時不會一直盯著手機，也不會一直切到看盤軟體；瀏覽器是一整天都開著的地方。
- 現有台股插件都只是「輕量報價」等級，見 [research/competitors.md](research/competitors.md)。

## 目標

1. **單純的插件**：工具列 popup 隨點隨看，side panel 常駐；不做成網頁應用。
2. **功能重、操作輕**：功能多不代表操作重。一眼看到的資訊維持簡潔，深入的功能放在第二層。
3. **桌面跨平台**：Chrome 與 Edge，在 Windows 與 macOS 上使用，設定可跨電腦同步。手機不在範圍內。
4. **只用免費資料**：yStock、盯盤拿得到的資料這裡都拿得到，還會組合更多公開來源，見 [research/data-sources.md](research/data-sources.md)。
5. **無伺服器**：所有請求都從使用者的瀏覽器直接發出，資料也存在瀏覽器裡。
6. **不卡**：popup 每次打開都要快。效能預算見 [architecture/performance.md](architecture/performance.md)。

## 非目標（使用者已明確表示）

- 不收費、不商業化。
- 不使用付費授權的資料，例如交易所即時資訊授權、付費 API。
- 不用「值不值得做」來取捨。用 agent 開發成本很低，只要資料能免費取得就做。

## 使用情境

- 上班時點開 popup，瞄一眼自選股與大盤。
- 側邊欄開著，邊工作邊看分時走勢。
- 價格到了或條件觸發時，收到桌面通知。
- 盤後在插件裡看 K 線、指標、法人籌碼，不必另開網站。

## 開放問題

- 美股、期貨（含夜盤）要不要提前做？目前排在 roadmap M6。
- 要不要支援 Firefox？Firefox 沒有 Chrome 的 side panel API，要改用 `sidebar_action`。
