# 0014 只有部分使用者會用到的來源，走選用 host 權限

- **狀態**：accepted（owner）：使用者在 2026-12-07 裁決「用選用權限」。下面的做法細節由 agent 決定。
- **日期**：2026-12-07

## 背景

- 集保完整分級的歷史只能從集保查詢頁取得（data-sources §7.2）。擴充功能要能存取 `https://www.tdcc.com.tw/*`，目前的 `host_permissions` 裡沒有它。
- 擁有者打算之後上架（PRODUCT.md）。上架後，如果更新時新增會觸發警告的必要權限，Chrome 會停用既有使用者的擴充功能，直到使用者同意為止（Chrome 文件「Permission warning guidelines」）。另外，商店政策要求必要權限要最少。
- Chrome 的授權視窗只顯示通用文字，例如「讀取及變更你在 www.tdcc.com.tw 上的資料」，擴充功能沒辦法在裡面說明原因。

## 決策

- 只有選用功能才會用到的來源，host 放在 `optional_host_permissions`，不放進 `host_permissions`。第一個例子是 `https://www.tdcc.com.tw/*`。
- 請求授權的流程：
  - 介面先用自己的話說明要向哪個機構查什麼、為什麼要授權；使用者點擊之後，才呼叫 `permissions.request`（這個 API 必須由使用者的手勢觸發）。
  - 每次使用前都用 `permissions.contains` 檢查，因為使用者可以隨時撤銷。沒有權限時，退回不需要權限的資料，並說明怎麼開啟。
  - 瀏覽器 API 只在 `platform/` 使用（AGENTS.md 架構不變式）。
- 核心功能用到的來源仍然放在 `host_permissions`。上架前要定好這份清單，之後新增的來源一律走選用權限。

## 影響

- 不授權的使用者仍然看得到集保最新一週（CSV）與 Yahoo 的千張大戶歷史。
- 開發時改動 manifest 會讓 dev 擴充功能被卸載，要照 performance.md「開發模式」重新載入。

## 何時重新檢討

- 這個來源變成多數使用者都會用到的核心功能時。
- Chrome 改變選用權限的行為，或使用者覺得授權流程太繁瑣時。
