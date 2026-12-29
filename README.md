<p align="center">
  <img src="apps/extension/design/icon.svg" width="64" height="64" alt="tickside icon" />
</p>

<h1 align="center">tickside</h1>

<p align="center">
  <strong>全免費深度看盤助手</strong><br/>
  上班開著瀏覽器，就能順手看盤。台股、台指期夜盤、美股都在側邊欄，想深入看 K 線和籌碼也不用另開網站。
</p>

---

上班的時候，瀏覽器整天開著，手機卻不方便一直拿起來看。tickside 讓你直接在瀏覽器（Chrome、Edge）裡看盤：點一下工具列圖示，瞄一眼就關；或把它放在側邊欄，邊工作邊盯著。

它不只有報價。看到哪檔在動，點進去就有 K 線和技術指標、法人與主力的進出、營收和股利。盤後想多看一層，大盤的籌碼和期貨選擇權的法人部位也都在這裡。平常畫面保持精簡，要深入時再展開。

想找新標的，就用選股：挑一種線型，或直接畫出你要的走勢，再加上技術和基本面條件，從上市櫃約 2,000 檔裡找出來。

台股、台指期（含夜盤）和美股放在同一份自選裡，白天看台股，晚上接著看夜盤和美股。不想一直盯著，就設個提醒，條件成立時桌面通知會告訴你；買賣也可以順手記下來，庫存損益和已實現獲利會自動算好。

## 畫面

<table>
  <tr>
    <td align="center" width="20%">
      <img src="docs/assets/watchlist-dark.png" alt="自選清單" /><br/>
      <sub>自選清單：台股、期貨、美股放一起</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/assets/screen-dark.png" alt="選股" /><br/>
      <sub>選股：畫出走勢，找像它的股票</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/assets/detail-technical.png" alt="個股的 K 線與五檔" /><br/>
      <sub>點進個股：上面看 K 線，下面看五檔</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/assets/detail-chips.png" alt="個股籌碼" /><br/>
      <sub>籌碼：法人、資券、大戶、主力</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/assets/holdings-dark.png" alt="庫存損益" /><br/>
      <sub>帳務：庫存損益與已實現獲利</sub>
    </td>
  </tr>
</table>

## 安裝

- **Chrome / Edge**：到 [Chrome Web Store](https://chromewebstore.google.com/detail/bidlfgkkedlnjidghfloomndglogdgbm) 直接安裝（Edge 也支援從 Chrome Web Store 安裝）。
- **手動安裝**：從 [GitHub Releases](https://github.com/tickside/tickside/releases) 下載打包好的 zip，照 [安裝與更新步驟](docs/distribution.md) 載入；也可以從原始碼自己建置（見最後的「開發」）。

## 免費與隱私

- 完全免費，沒有廣告，也沒有付費功能。
- tickside 沒有伺服器，也不追蹤你怎麼使用它，開發者看不到你的任何資料。
- 行情由你的瀏覽器直接向公開來源查詢：證交所、櫃買中心、期交所、集保與 Yahoo 奇摩股市。美股盤前盤後（Nasdaq）、族群分類（CMoney）與集保的完整持股分級，要你另外允許才會使用。
- 你的設定、自選、提醒和帳務存在瀏覽器裡，開啟 Chrome 同步時會透過你自己的 Google 帳號同步到其他電腦。換電腦或重裝前，可以在設定裡匯出備份。

<details>
<summary>技術細節：資料實際存在哪裡</summary>

- 設定、自選、提醒、帳務：`chrome.storage.sync`。
- 報價與籌碼歷史等快取：`chrome.storage.local`；控制請求頻率的時間記在 `localStorage`。
- 向集保查詢時，瀏覽器會一併帶上集保網站的 cookie。
- 擴充功能沒有 content script，不讀取你瀏覽的網頁。權限用途見 [store-listing.md](docs/store-listing.md)。

</details>

> 所有資料來自公開來源，可能延遲或有誤，僅供參考，不構成投資建議。

## 給 AI 助手用（MCP）

同一套資料與計算也包成 MCP server，讓 Claude 等 AI 助手直接查詢行情、K 線指標、籌碼、基本面與族群排行，例如「幫我看台積電最近一個月外資的動向」。需要 Node 22 以上。

```sh
claude mcp add tickside -- npx -y tickside-mcp
```

其他 AI 助手的設定、工具清單與使用前注意事項見 [tickside-mcp](apps/mcp/README.md)。

## 開發

| 套件 | 路徑 | 內容 |
|---|---|---|
| `@tickside/core` | `packages/core` | 公開資料來源與客觀計算，擴充功能與 MCP 共用 |
| `@tickside/extension` | `apps/extension` | 瀏覽器擴充功能（Chrome／Edge MV3，WXT + Vue + Tailwind 4） |
| `tickside-mcp` | `apps/mcp` | stdio MCP server |

需要 Node 24（見 `mise.toml`）與 pnpm 12。

```sh
pnpm install
pnpm dev          # 開一個已載入擴充功能的 Chrome，支援 HMR
pnpm build        # 產出 .output/chrome-mv3/ 與 apps/mcp/dist/server.js
pnpm verify       # 全部套件的型別、lint、格式、測試、build、bundle 預算
pnpm zip          # 打包 .output/tickside-<版本>-chrome.zip
```

建置後在 `chrome://extensions` 打開「開發人員模式」，按「載入未封裝項目」選 `.output/chrome-mv3/`。

文件：[更新紀錄](CHANGELOG.md) · [產品定位](docs/vision.md) · [進度](docs/roadmap.md) · [架構](docs/architecture/overview.md) · [開發規範](AGENTS.md) · [完整索引](docs/README.md)

## 授權

[MIT](LICENSE)。K 線圖使用 [TradingView Lightweight Charts™](https://www.tradingview.com/)（Apache License 2.0）。

開發用的 AI agent skill 是第三方內容，照原授權收錄，授權檔放在各自的資料夾：

- `.agents/skills/impeccable/`，以及 `.claude/agents/impeccable-*.md`：[impeccable](https://github.com/pbakaus/impeccable)（Apache License 2.0）
- `.agents/skills/modern-web-guidance/`：[modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance)（Apache License 2.0）
- `.agents/skills/interface-design/`：[interface-design](https://github.com/Dammyjay93/interface-design)（MIT）
