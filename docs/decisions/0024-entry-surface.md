# 0024 工具列圖示開啟上次使用的介面

- **狀態**：accepted（owner）＋ provisional
  - **使用者裁決（2026-12-21）**：側邊欄一關掉，就得先開 popup 再切過去，每次入口都是 popup → 側邊欄，需要優化。
  - **agent 的選擇（provisional）**：以下做法。

## 背景

- manifest 的 `action` 設了 popup，所以點工具列圖示一定先開 popup，要再按頁尾的按鈕才會換到側邊欄。
- 常駐側邊欄的使用者，每次重新打開都要多走這一步。
- Chrome 的 `sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` 讓點圖示直接開關側邊欄；但只要圖示還有 popup，點圖示就會開 popup。以上依 Chrome 官方文件（2026-10-29 版），2026-12-21 查閱。

## 決策

- **圖示開啟使用者上次換到的介面**，記在這台裝置上（`chrome.storage.local` 的 `entrySurface`，`platform/entry-surface.ts`）。
  - 側邊欄頁面一打開，就把圖示改成開關側邊欄，不論是從 popup 的「在側邊欄開啟」、提醒通知，還是 Chrome 的側邊欄選單打開的。
    - 這件事由側邊欄頁面自己做，不由 popup 做：側邊欄一拿到焦點，Chrome 就會關掉 popup，popup 來不及寫完設定（使用者 2026-12-21 實測時圖示沒有改變，正是這個原因）。
  - 在側邊欄按「改回彈出視窗」（在「⋯」選單裡）：圖示恢復開 popup。
  - 還沒換過介面時，維持 manifest 的 popup。
- 背景程式啟動時重新套用記住的選擇。Chrome 是否會在重開後保留 `setPopup` 與 `setPanelBehavior`，沒有查到明確說明，所以不依賴它。
- 圖示有快捷鍵：`_execute_action`，建議鍵 Alt+Shift+K。在側邊欄模式下等於開關側邊欄，可以當作「有人靠近時一鍵收起」。

## 驗證

- 2026-12-21，在 Chrome 159 上以 Playwright 載入擴充功能檢查（從 popup 切換後，設定是由 Chrome 實際打開的側邊欄頁面寫入的）：
  - 按「在側邊欄開啟」後，`action.getPopup` 為空字串、`openPanelOnActionClick` 為 true。
  - 重開瀏覽器後仍是如此。
  - 按「改回彈出視窗」後兩者都恢復。
- 2026-12-21，使用者在 dev 瀏覽器手動確認：側邊欄模式下點圖示與按 Alt+Shift+K 都會開關側邊欄（自動化測試沒辦法點工具列，也沒辦法觸發全域快捷鍵）。

## 考慮過的其他做法

- **設定頁加一個「點圖示開啟：popup／側邊欄」的選項**：結果一樣，但多一個設定；使用者換介面的動作本身就表達了偏好。
- **自訂一個開關側邊欄的快捷鍵，由背景程式記錄側邊欄是否開著**：`sidePanel.open` 必須在使用者操作的當下同步呼叫，背景程式重新啟動後又不知道側邊欄是否開著，兩者難以兼顧；改用 Chrome 內建的圖示行為就沒有這個問題。

## 何時重新檢討

- 使用者回報「點圖示時，有時想開 popup、有時想開側邊欄」，例如側邊欄模式下想快速瞄一眼又不想佔版面。
- Chrome 改變 `openPanelOnActionClick` 或 `_execute_action` 的行為。
