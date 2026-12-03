# AGENTS.md

給在本專案工作的 AI agent 的指引。`CLAUDE.md` 透過 import 指向本檔，兩者內容一致，只維護這一份。

## 專案是什麼

**tickside**：一個台股看盤用的瀏覽器擴充功能（Chrome / Edge，MV3）。定位介於三竹（完整看盤）與 yStock（輕量報價）之間：插件形態、上班時看一眼方便，但功能遠多於現有插件。

- 個人使用、不收費、不架伺服器，只用**免費可取得**的資料。
- 形態是「單純的插件」：popup + side panel，不是網頁應用。
- 跨平台指的是桌面 OS（Windows / macOS），不是手機。

完整定位見 [docs/vision.md](docs/vision.md)。

## 目前階段

**調查／規格階段，尚未有程式碼。** 技術棧、目錄結構、程式碼慣例都還沒決定；決定後記錄在 `docs/decisions/` 並更新本檔。

## 目錄

```
AGENTS.md / CLAUDE.md / README.md
docs/
  README.md                 文件索引
  vision.md                 產品定位、目標、非目標、開放問題
  feature-gaps.md           功能缺口與候選功能清單
  research/
    competitors.md          現有插件功能比較
    data-sources.md         免費資料來源目錄（含驗證日期）
    ystock-teardown.md      yStock v2.6.1 原始碼拆解
    dingpan-teardown.md     盯盤 v1.2.0 原始碼拆解
  decisions/                架構決策紀錄（ADR），做出決策時才新增
research/                   第三方插件解壓與格式化後的原始碼（僅供參考，不進版控）
```

## 文件維護規則

- 文件一律使用**繁體中文**。
- 學到新事實、做出決策、或推翻舊結論時，**同一個任務內**就更新對應文件，不要只留在對話裡。
- 清楚區分 **已驗證事實**（附驗證方式與日期）、**推論**、**假設**、**未解問題**。不要把推論寫成既定行為。
- `docs/research/data-sources.md` 的每個端點都要標註最後驗證日期與結果；端點失效時更新狀態而非刪除，保留歷史。
- 新增文件時同步更新 `docs/README.md` 索引與本檔的目錄區塊。
- 架構或技術選型決策寫成 ADR：`docs/decisions/NNNN-標題.md`（背景、決策、替代方案、後果）。

## 第三方原始碼（research/）

- `research/extracted/`、`research/pretty/` 是從 Chrome Web Store 安裝包解出的 yStock 與盯盤程式碼，**版權屬原作者**。
- 只用來理解資料來源、端點行為與實作手法；**不要整段複製**到本專案程式碼。
- 不在文件裡引用它們的檔案與行號。

## 資料來源原則

- 只用免費、無需付費授權的來源；這些多半是非官方端點，可能改格式或限流。
- 資料層需可替換來源：單一來源壞掉不應拖垮其他功能。
- 對同一主機自我限流（參考盯盤對 MIS 的 4 次 / 5 秒），避免使用者 IP 被擋。
