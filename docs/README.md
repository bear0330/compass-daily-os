# Compass Daily OS 文件入口

Compass Daily OS 協助個人將人生及企業方向轉化成每日工作、實際成果及持續改善。系統以自由輸入的數位九宮格與日記為起點，結合日期導向的目標規劃、時間安排、量化追蹤及週期回顧。使用者可以先記下想法，再依需要補上目標及關聯；外部 AI 助理透過授權介面協助安排與檢查。

## 整體概念

```mermaid
flowchart TD
    A[方向：空間、面向、九宮格] --> B[目標規劃：日期與正式版本]
    B --> C[每日安排：核心成果、時間表、檢查點]
    C --> D[實際執行：行動、成果、量測]
    D --> E[達成評估與週期回顧]
    E --> B
    F[自由日記與行動] --> D
    G[外部 AI 助理] <-->|授權資料與操作| C
```

## 閱讀順序

先讀 [PRODUCT.md](PRODUCT.md)，了解產品目的、個人與空間的關係及日常使用。再讀 [ARCHITECTURE.md](ARCHITECTURE.md)，掌握 Web、HTTP API（網頁與程式共用的操作介面）、MCP（AI 助理呼叫工具的標準協定）與資料庫的責任；[DATA_MODEL.md](DATA_MODEL.md) 說明資料實體、關聯與一致性。

想了解系統接下來的發展方向、現況缺口與執行計畫，閱讀 [ROADMAP.md](ROADMAP.md)。

接手開發時依需求閱讀下表責任文件，再遵循 [DEVELOPMENT.md](DEVELOPMENT.md) 及 [DEPLOYMENT.md](DEPLOYMENT.md)。每項規格由責任文件唯一維護，精確技術契約由對應程式產生或定義。

## 文件責任與維護來源

| 文件 | 唯一維護的內容 |
| --- | --- |
| [PRODUCT.md](PRODUCT.md) | 產品定位、個人與空間、每日使用、九宮格初始範本 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 執行拓撲、分層、模組責任、API 契約入口、安全邊界 |
| [DATA_MODEL.md](DATA_MODEL.md) | 資料關係、唯一寫入來源、ID、交易及遷移不變量 |
| [GOAL_PLANNING.md](GOAL_PLANNING.md) | 空間、面向、目標、時間規劃、草稿及正式版本 |
| [BOTTLENECK.md](BOTTLENECK.md) | 瓶頸的用途、填寫時機，以及月、週、日的改善循環 |
| [EXECUTION_TRACKING.md](EXECUTION_TRACKING.md) | 執行記錄、頻率、達成條件、彙總及九宮格整合 |
| [DAILY_TIME_PLAN.md](DAILY_TIME_PLAN.md) | 每日時間表、計畫與實際對照 |
| [EXECUTION_CONTROL.md](EXECUTION_CONTROL.md) | 核心目標、時間預算、檢查點、回報及工作恢復 |
| [AWARENESS.md](AWARENESS.md) | 六時書的用途、名詞、每日使用流程與設計原則 |
| [CUSTOM_FIELDS.md](CUSTOM_FIELDS.md) | 自訂欄位集合、套用位置、答案與版本規則 |
| [PERIOD_REVIEW.md](PERIOD_REVIEW.md) | 週期回顧與私人資料匯出 |
| [UI_THEMES.md](UI_THEMES.md) | 畫面資訊層級、共用互動、主題及樣式責任 |
| [INTERVENTION_POLICY.md](INTERVENTION_POLICY.md) | 外部助理介入流程、判斷及責任邊界 |
| [API_ACCESS.md](API_ACCESS.md) | 助理授權範圍、憑證生命週期及隱私規則 |
| [MCP_INTEGRATION.md](MCP_INTEGRATION.md) | MCP 連線、工具使用情境及寫入操作契約 |
| [DEVELOPMENT.md](DEVELOPMENT.md) | 原始工程規範、標準開發測試流程、文件寫作 |
| [DEPLOYMENT.md](DEPLOYMENT.md) | 本地環境、私人部署、回復關卡及可觀測性 |
| [ROADMAP.md](ROADMAP.md) | 發展目標與理由、現況缺口、優先順序與執行檢查表 |
| [PERSON_CENTERED_WORKSPACE.md](PERSON_CENTERED_WORKSPACE.md) | 跨空間整合的使用情境驗收與測試入口 |

外部桌面介入服務的產品與技術契約由 [Desktop Intervention](https://github.com/bear0330/desktop-intervention) 自行維護，整合責任見介入策略文件。
