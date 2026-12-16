# 介面與主題系統

Compass Daily OS 是個人與企業的管理及持續改善系統，日常操作涵蓋日期規劃、九宮格、執行與回顧。介面以清楚的資訊層次、易辨識的九宮格與日期卡片、舒適的中文閱讀及輸入為重點。使用者可以更換整體主題，保留相同的資料及操作方式。

## 資訊架構與日常操作

主導覽保留今日、目標規劃、週期回顧、歷史紀錄及快速切換空間。設定由右側齒輪進入，集中管理空間、面向與標籤、九宮格、自訂欄位集合、共用指標、外觀與主題、帳號及外部助理授權。目標規劃頁專注日期、目標內容與正式儲存；目標可使用設定中的共用指標與欄位集合。

今日工作台以緊湊的天氣、心情、飲水、運動圖示列開頭，接著呈現九宮格、選定的今日核心目標與其他每日記錄。圖示具文字提示、鍵盤焦點及明確選取狀態，點選已選的天氣或心情可清除，飲水保留杯數，運動為切換狀態。九宮格新增入口使用對話框，支援待辦行動、正式日目標、既有目標及事件引用。行動可直接勾選完成，星號選定今日唯一核心目標。時間預算及回報在選定後提供。日期規劃欄位按視窗寬度換行。工作狀態與恢復點整合於每項行動的「···」；羅盤上方提供跨日延續入口。以留白、細分隔線及文字層次區分內容；九宮格與日期規劃保留其必要的格線結構。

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
| src/web/styles/DailyStatus.css | 每日狀態圖示及選取狀態 |
| src/web/styles/ActionWork.css | 行動狀態、恢復摘要與跨日選取 |
| src/web/styles/DailyComparison.css | P 與 D 執行對照及自由補充版面 |
| src/web/styles/TimePlan.css | [每日時間表](DAILY_TIME_PLAN.md) 的刻度、時間區塊與拖曳配置 |
| src/web/styles/Modal.css | 共用對話框及選擇頁籤 |
| src/web/styles/Settings.css | 設定頁導覽、清單及表單配置 |
| src/web/SettingsPage.tsx | 設定分類及各設定元件的組合 |
| src/web/StatusIcons.tsx | 天氣、心情、飲水、運動的共用顯示及互動 |
| src/web/Theme.tsx | 主題清單、選擇器與瀏覽器偏好 |

介面元件依 [ARCHITECTURE.md](ARCHITECTURE.md) 使用共同 API；業務規則與資料層維持獨立。主題切換由文件根節點的 data-theme 屬性與 CSS 變數實現，偏好儲存在當前瀏覽器，不寫入目標、日記或其他業務資料。

## 主題與字型

初始主題提供 Atlas（純白工作台）、Paper（暖色手帳）、Night（深色工作台）。中文內文使用自行部署的 Noto Sans TC Variable，標題使用 Noto Serif TC Variable；字型由 Fontsource 套件隨站點建置，並提供系統字型後備順序，避免依賴第三方即時字型請求。

桌面九宮格使用三欄三列、共用細格線及可直接編輯的內容，窄螢幕依寬度換行。中央格以文字層級區分。日期看板的產品操作依 [GOAL_PLANNING.md](GOAL_PLANNING.md)，不同主題沿用同一套日期欄位、卡片與拖曳操作。共用表單維持鍵盤焦點、可讀對比、明確錯誤提示及響應式版面。

## 新增主題

在 Themes.css 定義完整配色及必要變數，再於 Theme.tsx 登錄主題名稱與識別。使用相同的工作台、看板及表單檢查不同主題的可讀性、焦點狀態、對比及手機畫面。共用布局調整集中於對應的樣式模組；各主題的視覺差異透過變數表達。

工程規範及目前開發驗證流程見 [DEVELOPMENT.md](DEVELOPMENT.md)。

小型通用操作（編輯、封存、重新讀取、前後年度）使用共用圖示按鈕，並保留文字提示與可存取名稱。新增目標、正式儲存等語意較複雜的操作保留文字。
