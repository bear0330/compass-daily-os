# Compass Daily OS 文件入口

Compass Daily OS 是個人管理與持續改善系統，提供日常記錄、方向整理、目標設定、指標追蹤和週期回顧。透過一般網頁文字輸入持續累積私人資料，使用者可依實際需要逐步建立關聯。未來 AI 助理可經由標準介面取得資料，協助回顧與決策。

## 整體概念

```mermaid
flowchart TD
  A[每日思考與執行記錄] --> B[整理方向與建立目標]
  B --> C[定義指標與週期目標]
  C --> D[回顧結果及改善行動]
  D --> A
  A --> E[私人資料庫]
  B --> E
  C --> E
  D --> E
```

每個環節均可獨立使用，關聯依需求建立。

## 閱讀順序與維護責任

| 文件 | 唯一維護的內容 |
| --- | --- |
| [PRODUCT.md](PRODUCT.md) | 產品定位、每日記錄、九宮格及整體功能範圍 |
| [GOAL_PLANNING.md](GOAL_PLANNING.md) | 空間、面向、目標、時間規劃、草稿及正式版本 |
| [EXECUTION_TRACKING.md](EXECUTION_TRACKING.md) | 執行記錄、頻率、達成條件、彙總及九宮格整合 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 分層架構、HTTP API、未來 MCP、部署及安全邊界 |
| [DATA_MODEL.md](DATA_MODEL.md) | 資料表、ID、關聯、初始化及資料一致性 |
| [DEPLOYMENT.md](DEPLOYMENT.md) | 本地設定、私人帳號初始化及部署 |
| [DEVELOPMENT.md](DEVELOPMENT.md) | 開發規範、測試策略、交付流程與文件寫作規則 |

各文件引用相關規格；同一項規則由其責任文件維護。實作入口見根目錄 [AGENTS.md](../AGENTS.md)。
