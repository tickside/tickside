# 0032 MCP server 以 `tickside-mcp` 發布到 npm

- **狀態**：accepted（owner）＋ provisional
  - 使用者裁決（2026-12-29）：知道 Yahoo 與證交所 MIS 的條款風險後，同意以 `tickside-mcp` 為名把套件改到可發布的狀態。實際發布由使用者執行，0.1.0 於同日上架。
  - 套件形式、版本與支援範圍由 agent 決定，標為 provisional。
- **日期**：2026-12-29

## 背景

- 原本要 clone 整個 repo、裝 pnpm 才能用 MCP。
- [已驗證 2026-12-29] 當時的套件即使發布也裝不起來：`@tickside/core` 列在 `dependencies`，npm 上沒有；打包的內容也只有原始碼，沒有 `dist`。
- 條款風險的事實見 [data-sources.md](../research/data-sources.md)「使用條款與 robots.txt」。擴充功能已經公開使用同一批端點；npm 套件更顯眼，而且是給 AI 使用，更接近條款針對的用途。

## 決策

- **只發布 MCP，不發布 core**：core 打包進 `dist`，放在 `devDependencies`。core 的介面仍可自由修改（ADR 0012 的「只發佈原始碼」不變）。
- **名稱不帶 scope**：`npx -y tickside-mcp` 好記，也不必先建立 npm organization。
- **本機 stdio，不架伺服器**：每個人用自己的 IP 直接查來源，維持「無伺服器」，也不替別人轉送資料。
- **SDK 鎖在 `~2.6.0`**：Events API 標為 experimental，小版本就可能改（ADR 0028）。`npx` 不看 lockfile，範圍放寬會讓使用者裝到沒測過的組合。升級時跑 `pnpm check:mcp-package`。
- **最低 Node 22**，不跟 repo 開發用的 Node 24。
- **從 0.1.0 開始**：工具的名稱與輸出還可能改。
- **README 寫明**：非官方、供個人使用、會連哪些網站、可能隨時失效。Nasdaq 與 CMoney 在擴充功能要另外同意；MCP 沒有授權畫面，改用說明揭露。

## 替代方案

- **維持從原始碼建置**：沒有新增曝光，但安裝門檻高。
- **`@tickside/mcp`**：要先擁有 `tickside` 這個 npm scope，好處只有在發布多個套件時才明顯。
- **登錄 MCP Registry、做成 Claude Desktop 的單檔安裝包**：先不做，等有人實際使用再說。

## 何時重新檢討

- 來源要求停止，或開始拒絕請求：停用該來源，必要時將套件標為 deprecated。
- 有人要在自己的程式裡用 core：再決定要不要發布 core。
- 工具介面穩定下來：考慮 1.0.0。
