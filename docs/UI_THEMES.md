# 介面與主題系統

Compass Daily OS 是個人與企業的管理及持續改善系統，日常操作涵蓋日期規劃、九宮格、執行與回顧。介面以清楚的資訊層次、易辨識的九宮格與日期卡片、舒適的中文閱讀及輸入為重點。使用者可以更換整體主題，保留相同的資料及操作方式。

## 整體設計

```mermaid
flowchart TD
    T[主題選擇] --> P[ThemePreference：瀏覽器偏好]
    P --> C[Themes.css：設計變數]
    C --> B[Base.css：共用元件]
    C --> W[Workspace.css：工作台與九宮格]
    C --> G[Planning.css：日期看板與執行控制]
    B --> U[React 介面]
    W --> U
    G --> U
    U --> A[HTTP API]
```

Design Tokens（設計變數）是集中管理的 CSS custom properties，例如背景、表面、文字、重點色、邊框、陰影、字型及圓角。各元件透過設計變數取得樣式；主題只需要提供自己的變數值。

## 標準樣式責任

| 檔案 | 責任 |
| --- | --- |
| src/web/style.css | 樣式入口與載入順序 |
| src/web/styles/Themes.css | 主題變數、配色、字型與設計尺度 |
| src/web/styles/Base.css | 全站基礎字體層次、表單、按鈕、共用狀態 |
| src/web/styles/Workspace.css | 導覽、工作台、九宮格、日記與響應式版面 |
| src/web/styles/Planning.css | 日期看板、目標卡片及執行控制區塊 |
| src/web/Theme.tsx | 主題清單、選擇器與瀏覽器偏好 |

介面元件依 [ARCHITECTURE.md](ARCHITECTURE.md) 使用共同 API；業務規則與資料層維持獨立。主題切換由文件根節點的 data-theme 屬性與 CSS 變數實現，偏好儲存在當前瀏覽器，不寫入目標、日記或其他業務資料。

## 主題與字型

初始主題提供 Atlas（青藍工作台）、Paper（暖色手帳）、Night（深色工作台）。中文內文使用自行部署的 Noto Sans TC Variable，標題使用 Noto Serif TC Variable；字型由 Fontsource 套件隨站點建置，並提供系統字型後備順序，避免依賴第三方即時字型請求。

九宮格維持清晰的三欄三列，各格有獨立邊框、留白與可編輯內容，中央格提供視覺重點。日期看板的產品操作依 [GOAL_PLANNING.md](GOAL_PLANNING.md)，不同主題沿用同一套日期欄位、卡片與拖曳操作。共用表單維持鍵盤焦點、可讀對比、明確錯誤提示及響應式版面。

## 新增主題

在 Themes.css 定義完整配色及必要變數，再於 Theme.tsx 登錄主題名稱與識別。使用相同的工作台、看板及表單檢查不同主題的可讀性、焦點狀態、對比及手機畫面。共用布局調整集中於對應的樣式模組；各主題的視覺差異透過變數表達。

工程規範及目前開發驗證流程見 [DEVELOPMENT.md](DEVELOPMENT.md)。
