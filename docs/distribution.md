# 發版、手動安裝與更新

一般使用者直接從 [Chrome Web Store](https://chromewebstore.google.com/detail/bidlfgkkedlnjidghfloomndglogdgbm) 安裝即可。本檔說明發版流程與載入未封裝擴充功能的步驟。固定 ID 與資料備份決策見 [ADR 0015](decisions/0015-trial-distribution.md)；商店上架文案見 [store-listing.md](store-listing.md)。

## 發版

1. 確認 [apps/extension/package.json](../apps/extension/package.json) 的版本號，並在 [CHANGELOG.md](../CHANGELOG.md) 寫下這一版的變更，標題寫「X.Y.Z（尚未上架）」。
   - 寫給使用者看：只寫使用者會注意到的改變，依「新增／改進／修正」分段，用畫面上的說法，不寫內部名稱與檔案。
   - 版本號依 semver：只修正問題加 patch，有新功能加 minor；使用者資料要改結構（ADR 0021 第 6 條）不必加 major，因為舊資料會自動轉換。
2. 執行 `pnpm verify` 與 `pnpm test:live` 確認全部通過。
   - 對照上一個 tag 的 manifest：新增權限會讓已安裝的人在更新後被停用，直到同意新權限，也要在商店的權限說明補上用途（[store-listing.md](store-listing.md)）。
3. 執行 `pnpm zip`，產出 `.output/tickside-<版本>-chrome.zip`（帶 manifest `key`，給手動安裝用，與商店版同 ID）。
4. 另做一份**不帶 `key`** 的 `.output/tickside-<版本>-chrome-store.zip` 上傳商店：解壓 zip，刪掉 `manifest.json` 的 `key`，重新壓縮（`zip -qr -X -D`，檔案清單要與步驟 3 相同）。商店是否接受帶 `key` 的更新包未驗證；不帶 `key` 的包已在 1.0.0 上架時驗證可用，商店仍沿用原本的 ID。
5. 使用者在 Chrome Web Store 開發人員後台上傳商店 zip、送審。
6. 審核通過、上架後：
   - CHANGELOG 標題的「尚未上架」換成日期，更新 [roadmap.md](roadmap.md) 的目前版本；提交 `chore(release): publish vX.Y.Z`。
   - 建 annotated tag `vX.Y.Z`（訊息 `tickside vX.Y.Z`），push `main` 與 tag。
   - 建 GitHub Release `vX.Y.Z`：內文取 CHANGELOG 這一版，附上安裝方式（商店連結與手動安裝的 zip），上傳步驟 3 的 zip。

## 首次安裝（手動載入）

1. 將 zip 解壓縮到一個固定資料夾。
2. 在 Chrome／Edge 開啟 `chrome://extensions`（或 `edge://extensions`），打開右上角「開發人員模式」。
3. 按「載入未封裝項目」，選擇解壓縮出來的資料夾。
4. 點工具列的拼圖圖示，將 tickside 釘選起來。

- 換一個資料夾載入也沒關係，自選、提醒和帳務都還在（擴充功能 ID 固定為 `bidlfgkkedlnjidghfloomndglogdgbm`，與商店版相同，見 ADR 0015）。
- 未上架擴充功能偶爾會收到瀏覽器「停用開發人員模式擴充功能」提示，選擇保留即可。

## 更新

1. 更新前建議先在「更多 → 設定 → 資料備份」按「匯出」（涵蓋設定、自選、提醒與帳務紀錄）。
2. 將新版 zip 解壓縮覆蓋原本的資料夾。
3. 回到 `chrome://extensions` 按 tickside 的重新載入（請勿直接按「移除」，移除會清除本機資料）。
4. 若資料遺失，可於「資料備份」重新匯入備份檔。

## 分享給他人使用時的注意事項

- 所有行情與籌碼皆由瀏覽器直接向公開資料來源查詢，不經過任何伺服器；詳見擴充功能內「關於」頁說明。
- 同一辦公室網路共用對外 IP，若多人同時於盤中密集輪詢 Yahoo 股市或證交所 MIS，可能觸發上游暫時限流（門檻未公開）。
- 回報問題時請附上「關於」頁顯示的版本號。
