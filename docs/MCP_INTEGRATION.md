# MCP 助理整合

Compass Daily OS 保存私人規劃、實際執行事件、每日核心安排與檢查點。MCP（Model Context Protocol）讓 AI 助理以標準工具呼叫取得這些資料，使用者可以據此讓助理協助檢查進度、分析上層目標影響與恢復工作。

## 架構

```mermaid
flowchart LR
    H[AI 助理宿主] -->|MCP stdio| M[獨立 MCP 轉接程式]
    M -->|HTTPS GET + Bearer Token| A[Compass Worker HTTP API]
    A --> S[共用服務與權限驗證]
    S --> D[(私人 SQLite)]
```

stdio 是由助理宿主啟動本地程序、透過標準輸入與輸出交換 MCP 訊息的傳輸方式。轉接程式位於 `integrations/mcp`，使用官方 TypeScript MCP SDK。它只轉送已定義的唯讀 API 請求，不包含資料庫或業務計算。介入策略及電話、裝置提醒由 [INTERVENTION_POLICY.md](INTERVENTION_POLICY.md) 定義。

## 安裝及設定

1. 在執行 AI 助理的主機取得專案原始碼，使用 Node.js 24 或以上版本，於專案根目錄執行 `npm install --prefix integrations/mcp`。
2. 依 [API_ACCESS.md](API_ACCESS.md) 建立指定空間的唯讀憑證，保存到助理宿主的秘密管理機制。
3. 於宿主的 MCP server 設定填入命令 `node`，參數 `--experimental-transform-types` 及 `/絕對路徑/compass-daily-os/integrations/mcp/src/index.ts`，並由宿主安全地提供下列環境變數。

| 變數 | 用途 |
| --- | --- |
| COMPASS_BASE_URL | Compass Worker 的 HTTPS origin |
| COMPASS_SPACE_ID | 憑證所授權的空間 ID |
| COMPASS_API_TOKEN | 所建立的唯讀憑證 |

同時監控不同空間時，分別建立具獨立授權的 MCP server 設定。憑證由 Worker 檢查有效期限、撤銷狀態及權限。MCP 工具接收的參數只有日期、目標 ID 等查詢條件，目標 origin、空間及憑證由宿主設定。程序的 stdout 保留給 MCP 通訊。

## 工具使用情境

| 情境 | 工具 |
| --- | --- |
| 理解規劃與父子關係 | compass_objectives、compass_plan_version |
| 檢查每日安排與到期檢查點 | compass_daily_focus、compass_checkpoints |
| 恢復暫停工作 | compass_resume_points、compass_work_states、compass_action_continuations |
| 查詢事實、指標與評估結果 | compass_execution_records、compass_metrics、compass_achievement |
| 查詢預定執行與 [每日時間配置](DAILY_TIME_PLAN.md) | compass_schedule、compass_time_blocks、compass_daily_comparison |
| 查詢九宮格及每日紀錄 | compass_compasses、compass_compass_goals、compass_daily_entry、compass_daily_entry_dates |
| 回顧成果 | compass_review |
| 讀取特別授權的自訂欄位 | compass_custom_fields |

各工具的參數契約由轉接程式註冊時提供。HTTP API 的機器可讀規格可由 Worker 的 `/api/openapi.json` 取得，授權範圍依 [API_ACCESS.md](API_ACCESS.md)。

可先使用 [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector) 驗證連線、工具清單及唯讀查詢。正式助理部署採實際宿主支援的傳輸方式；本模組提供可由本地程序或容器宿主啟動的 stdio 入口。

