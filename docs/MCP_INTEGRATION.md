# MCP 助理整合

Compass Daily OS 提供遠端唯讀 MCP（Model Context Protocol）服務，讓外部助理取得私人規劃、時間安排、實際執行及工作恢復資訊。

## 整體架構

```mermaid
flowchart LR
    H[AI 助理] -->|Streamable HTTP + Bearer| M[Worker /mcp]
    M --> V[Token 驗證與工具清單]
    V -->|共用 HTTP API 契約| A[Workspace API]
    A --> S[業務服務與存取政策]
    S --> D[(私人 SQLite)]
```

Cloudflare Agents SDK 的 stateless handler 處理 MCP HTTP 傳輸。每次請求驗證憑證，從憑證取得唯一空間與授權範圍，只註冊可讀取的工具。工具透過內部 Durable Object fetch 呼叫現有 HTTP API，API 再驗證同一憑證及權限；不直接存取 SQLite。無需獨立 MCP 服務、資料庫、安裝程序或助理端 Node.js。

## 連線設定

1. 登入 Compass Daily OS，在設定 → 外部助理建立唯讀憑證，選擇空間、所需權限與有效期限。
2. 在助理宿主設定 Remote MCP，傳輸方式選 Streamable HTTP。
3. URL 使用 Compass Worker origin 加上 `/mcp`，HTTP Header 為 `Authorization: Bearer <TOKEN>`。Token 由宿主的安全憑證儲存提供，不放在 URL、公開設定檔或對話紀錄。

憑證綁定單一空間；不須另外設定 Space ID。多空間使用各自的憑證及連線設定。撤銷或到期後，每次新請求都會拒絕。支援自訂 Bearer Header 的遠端 MCP Client 可使用此入口；僅支援 OAuth 授權流程的宿主需要另行整合 OAuth。權限細節見 [API_ACCESS.md](API_ACCESS.md)。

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

各工具由 `src/mcp/CompassTools.ts` 註冊，工具輸入以 camelCase，HTTP 查詢參數以 snake_case。底層 API 契約位於 `/api/openapi.json`。

## 驗證

以隔離的本機 Worker、真實瀏覽器及官方 MCP Client 執行 `npm run test:e2e`。核心情境涵蓋擁有者建立資料、授權、遠端讀取、空間限制及撤銷。正式部署另檢查匿名 MCP 請求必須回傳 401，不使用私人資料或正式 Token 進行自動化測試。
