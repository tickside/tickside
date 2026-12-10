# 試用版的打包與安裝

給同事試用時的做法。決策與理由見 [ADR 0015](decisions/0015-trial-distribution.md)。

## 打包

1. 改 `apps/extension/package.json` 的版本號（同事回報問題時靠它分辨版本）。
2. `pnpm verify` 通過後執行 `pnpm zip`，產出 `.output/tickside-<版本>-chrome.zip`。

## 安裝（第一次）

1. 把 zip 解壓縮到一個固定的資料夾。
2. Chrome 開 `chrome://extensions`，打開右上角的「開發人員模式」。
3. 按「載入未封裝項目」，選解壓縮出來的資料夾。
4. 點工具列的拼圖圖示，把 tickside 釘選起來。

- Chrome 偶爾會提示「停用開發人員模式擴充功能」，選保留即可。這是未上架擴充功能的正常現象。
- 擴充功能 ID 固定為 `jklldbnjjfhjepicopcghnpogejpdikc`，換資料夾載入也一樣，資料不會不見。

## 更新

1. 保險起見，先在「更多 → 設定 → 資料備份」按「匯出」。試用期間不保證每一版都會轉換舊資料。
2. 把新的 zip 解壓縮，覆蓋原本的資料夾。
3. 回到 `chrome://extensions`，按 tickside 的重新載入。
   - 換到別的資料夾也可以，ID 一樣。但從新資料夾載入時，Chrome 是直接取代舊的、還是要先移除舊的，還沒有驗證；不確定時就覆蓋原本的資料夾。
   - 「移除」會一併刪除資料，所以移除前一定要先匯出。
4. 資料不見時，到「資料備份」匯入剛才的檔案。

## 告知試用者的事

- 行情與籌碼直接從各資料來源取得，不經過任何伺服器；About 頁有完整說明。
- 同一個公司網路裡的人共用對外 IP。報價主要來自 Yahoo 股市（[ADR 0018](decisions/0018-taiwan-quotes-from-yahoo.md)），零股與 ETF 淨值來自證交所 MIS，兩者的封鎖門檻都不知道（data-sources.md），很多人同時開著盤中報價時，有被暫時擋掉的可能（推論，沒有驗證）。先給少數人試用。
- 問題回報時附上 About 頁的版本號。
