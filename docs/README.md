# Compass Daily OS 文件入口

Compass Daily OS 是個人管理與持續改善系統，提供日常記錄、方向整理、目標設定、指標追蹤和週期回顧。透過一般網頁文字輸入持續累積私人資料，使用者可依實際需要逐步建立關聯。未來 AI 助理可經由標準介面取得資料，協助回顧與決策。

## 整體概念

```mermaid
flowchart TD
  A[目標規劃：空間、面向、日期、版本] --> B[每日執行控制：核心目標、預算、檢查]
  B --> C[執行記錄：實際行動與量測]
  C --> D[達成評估：週期彙總]
  D --> B
  D --> E[回顧與改善]
  E --> A
  F[自訂欄位集合] -. 補充規劃 .-> A
  G[AI 助理介入] -. 提醒及重新決策 .-> B
  H[九宮格與自由日記] --> C
```

每個環節均可獨立使用，關聯依需求建立。

## 閱讀順序與維護責任

| 文件 | 唯一維護的內容 |
| --- | --- |
| [PRODUCT.md](PRODUCT.md) | 產品定位、每日記錄、九宮格及整體功能範圍 |
| [GOAL_PLANNING.md](GOAL_PLANNING.md) | 空間、面向、目標、時間規劃、草稿及正式版本 |
| [EXECUTION_TRACKING.md](EXECUTION_TRACKING.md) | 執行記錄、頻率、達成條件、彙總及九宮格整合 |
| [DAILY_TIME_PLAN.md](DAILY_TIME_PLAN.md) | 每日 PDCA P、時間區塊與九宮格拖曳操作 |
| [EXECUTION_CONTROL.md](EXECUTION_CONTROL.md) | 每日核心目標、時間預算、檢查點、回報及工作恢復 |
| [CUSTOM_FIELDS.md](CUSTOM_FIELDS.md) | 自訂欄位集合、套用位置、答案與版本規則 |
| [INTERVENTION_POLICY.md](INTERVENTION_POLICY.md) | AI 介入策略、外部提示及獨立實作交接 |
| [UI_THEMES.md](UI_THEMES.md) | 介面樣式、字型、主題與樣式分層 |
| [PERIOD_REVIEW.md](PERIOD_REVIEW.md) | 週期回顧與私人資料匯出 |
| [MCP_INTEGRATION.md](MCP_INTEGRATION.md) | 外部助理遠端 MCP 與連線設定 |
| [API_ACCESS.md](API_ACCESS.md) | 外部助理授權憑證、API 權限及操作 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 分層架構、HTTP API、未來 MCP、部署及安全邊界 |
| [DATA_MODEL.md](DATA_MODEL.md) | 資料表、ID、關聯、初始化及資料一致性 |
| [DEPLOYMENT.md](DEPLOYMENT.md) | 本地設定、私人帳號初始化及部署 |
| [DEVELOPMENT.md](DEVELOPMENT.md) | 開發規範、測試策略、交付流程與文件寫作規則 |

各文件引用相關規格；同一項規則由其責任文件維護。實作入口見根目錄 [AGENTS.md](../AGENTS.md)。

## 下一版架構設計（尚未實作）

[以人為中心的工作台與管理空間](PERSON_CENTERED_WORKSPACE.md)：共用每日資料、頁面子層空間切換、資料遷移與多空間授權的改版設計。
