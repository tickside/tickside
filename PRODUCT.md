# Product

<!-- impeccable:product-schema 1 -->

設計工具（`.agents/skills/impeccable`）讀取的產品脈絡。產品定位的完整版本在 [docs/vision.md](docs/vision.md)，本檔只記錄設計時需要的事實；兩者衝突時以 vision.md 為準。

## Platform

web

## Users

- 主要使用者為專案擁有者與少量試用者，並預備未來開源與上架 Chrome Web Store（條款取捨見 vision.md「開放問題」）。
- 典型使用情境是上班時間瀏覽器整天開著：想在桌面瀏覽器裡完成看盤、盯盤、查籌碼基本面與記帳，不必頻繁切手機或獨立看盤軟體。

## Product Purpose

跨市場看盤瀏覽器擴充功能（Chrome、Edge），涵蓋台股（上市、上櫃、ETF、指數、零股）、台指期（含夜盤）與美股（含盤前、盤後、23/5 夜間）。只用免費公開資料，沒有伺服器。

成功的樣子：上班時點開 popup 瞄一眼或常駐 side panel 盯盤，盤中看報價／五檔／分價明細，盤後直接看 K 線、指標、基本面、籌碼與帳務損益，不必另開多個網站。

## Positioning

現有瀏覽器看盤插件大多停留在「輕量報價」等級。tickside 維持插件的輕巧形態，但提供接近專業看盤軟體的資訊深度：自選、雙區詳情、分時與 K 線指標、基本面、籌碼、條件提醒與庫存帳務。

## Operating Context

popup 與 side panel 兩者並重：

- **side panel**：長時間盯盤，寬度由使用者拖曳（約 320–640 px），高度等於視窗。
- **popup**：偶爾點開看一眼（固定 400 × 560 px），看完就關，每次打開都要立刻顯示快取資料。
- 涵蓋台股盤中（09:00–13:30）、台指期夜盤（15:00–05:00）與美股正規／延長時段。

## Capabilities and Constraints

- 目前功能與進度見 [docs/roadmap.md](docs/roadmap.md)。
- 「介面上追求克制」：預設只顯示最常用的資訊，進階欄位與分頁由使用者自行開啟；沒有使用的功能不產生執行成本（vision.md「設計原則」）。
- 漲跌色：預設台灣慣例紅漲綠跌，可在設定切換綠漲紅跌；漲跌色只表示價格、損益與市場方向，不用於 app 狀態。
- 淺色與深色主題同等完整，預設跟隨系統，可於設定切換。
- 不必模仿特定傳統看盤軟體外觀，以適合瀏覽器側邊欄的原生桌面工具質感為準。
- 報價每 5 秒更新，數字一律等寬右對齊，不可讓版面跳動。

## Brand Commitments

- 名稱：`tickside`；擴充功能與商店顯示名稱 `tickside — 全免費深度看盤助手`（使用者指定 2026-12-16）。
- **口吻**：寫給使用者，不寫給工程師；從使用情境說，不逐項列功能（使用者裁決 2026-12-16，細則見 [docs/store-listing.md](docs/store-listing.md)「文案原則」）。
- **視覺方向**：成熟、精緻的原生桌面金融工具（「安靜的行情表 / The Quiet Tape」），而非強烈主題風格的網頁。
  - 品質標竿參考 Apple Stocks、Raycast、Linear 的工具質感與 TradingView 的金融資訊組織。
  - 高資訊密度、精密數字排版、細線分隔、平面結構；拒絕紙質感、復古或報刊裝飾、卡片牆、平級四宮格儀表板與搶奪紅綠注意力的裝飾色。
  - 視覺規範細節見 [DESIGN.md](DESIGN.md)。

## Evidence on Hand

- 所有畫面皆以公開端點的真實市場資料驗證（[docs/research/data-sources.md](docs/research/data-sources.md)），並有 Playwright 多寬度與深淺色截圖檢查。

## Product Principles

1. 一眼看懂：每頁先定要回答的問題與主次，最重要的數字最先被看到。
2. 克制：預設精簡，深度藏在一次點擊之後。
3. 不卡：打開即顯示快取，更新不打斷使用者正在看的位置。
4. 一套介面，兩種節奏：同一個 App 同時服務常駐盯盤（side panel）與隨點隨看（popup）。

## Accessibility & Inclusion

- 最小字級 11 px（`text-2xs`）、基準內文 13 px，11–12 px 文字與數字對比下限 4.5:1（淺深兩套主題皆然）。
- 漲跌不能只靠紅綠區分：同時提供正負號（U+2212 減號）或箭頭。
- 尊重 `prefers-reduced-motion`。
