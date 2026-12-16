# MCP 助理整合

Compass Daily OS 提供遠端 MCP（Model Context Protocol）服務，讓外部助理取得私人規劃、時間安排、實際執行及工作恢復資訊。

## 整體架構

```mermaid
flowchart LR
    H[AI 助理] -->|Streamable HTTP + Bearer| M[Worker /mcp]
    M --> V[Token 驗證與工具清單]
    V -->|共用 HTTP API 契約| A[Workspace API]
    A --> S[業務服務與存取政策]
    S --> D[(私人 SQLite)]
```

Cloudflare Agents SDK 的 stateless handler 處理 MCP HTTP 傳輸。每次請求驗證憑證，從憑證取得唯一空間與授權範圍，只註冊已授權的工具。工具透過內部 Durable Object fetch 呼叫現有 HTTP API，API 再驗證同一憑證及權限；不直接存取 SQLite。無需獨立 MCP 服務、資料庫、安裝程序或助理端 Node.js。

## 連線設定

1. 登入 Compass Daily OS，在設定 → 外部助理建立憑證，選擇空間、所需權限與有效期限。
2. 在助理宿主設定 Remote MCP，傳輸方式選 Streamable HTTP。
3. URL 使用 Compass Worker origin 加上 `/mcp`，HTTP Header 為 `Authorization: Bearer <TOKEN>`。Token 由宿主的安全憑證儲存提供，不放在 URL、公開設定檔或對話紀錄。

憑證綁定單一空間；不須另外設定 Space ID。多空間使用各自的憑證及連線設定。撤銷或到期後，每次新請求都會拒絕。支援自訂 Bearer Header 的遠端 MCP Client 可使用此入口；僅支援 OAuth 授權流程的宿主需要另行整合 OAuth。權限細節見 [API_ACCESS.md](API_ACCESS.md)。

### 更新授權及工具清單

工具清單由目前使用的 Token 授權範圍決定。啟用新的寫入能力須建立包含對應權限的新憑證，在助理宿主更新憑證並重新整理或重新連線，再確認工具清單包含所需工具。僅更改 URL 查詢參數不會增加既有 Token 權限；宿主若快取工具清單，依其重新整理機制處理。

共享連接器可能讓其他獲授權的使用者透過同一憑證存取資料。個人與企業空間應分開授權；只在確有需要且宿主使用範圍適當時開放日記等私人內容，詳見 [API_ACCESS.md](API_ACCESS.md)。

## 工具使用情境

| 情境 | 工具 |
| --- | --- |
| 理解規劃與父子關係 | compass_objectives、compass_plan_version |
| 修改既有正式目標（明確寫入授權） | compass_update_objective |
| 檢查每日安排與到期檢查點 | compass_daily_focus、compass_checkpoints |
| 設定或調整下一次檢查時刻（明確寫入授權） | compass_schedule_checkpoint |
| 安排每日 P 時間表（明確寫入授權） | compass_update_time_plan |
| 恢復暫停工作 | compass_resume_points、compass_work_states、compass_action_continuations |
| 查詢事實、指標與評估結果 | compass_execution_records、compass_metrics、compass_achievement |
| 查詢預定執行與 [每日時間配置](DAILY_TIME_PLAN.md) | compass_schedule、compass_time_blocks、compass_daily_comparison |
| 查詢九宮格及每日紀錄 | compass_compasses、compass_compass_goals、compass_daily_entry、compass_daily_entry_dates |
| 回顧成果 | compass_review |
| 讀取特別授權的自訂欄位 | compass_custom_fields |

各工具由 `src/mcp/CompassTools.ts` 註冊，工具輸入以 camelCase，HTTP 查詢參數以 snake_case。底層 API 契約位於 `/api/openapi.json`。

## 檢查點調整

預設憑證只讀；要啟用 `compass_schedule_checkpoint`，另勾選「調整下一次檢查時刻」與每日核心安排權限。既有憑證不自動升權。

助理先呼叫 `compass_daily_focus`，讀取當日 active focus、checkpoints 和最新進度。呼叫 `compass_schedule_checkpoint` 的參數：

| 參數 | 語意 |
| --- | --- |
| date | 工作日期（台北 YYYY-MM-DD） |
| focusId | 最新核心目標承諾 ID |
| expectedCheckpointId | 當前 focus 的待檢查（status 1）checkpoint ID；若不存在則為 null |
| dueAt | 下一個檢查時刻，ISO 8601 含時區偏移 |
| reason | 實際調整原因（必填） |

成功回傳新檢查點 ID、dueAt、來源憑證名稱、reason 及替換的檢查點 ID。舊檢查點保留並標示取消。若 focus 或待檢查 ID 已改變，回傳 HTTP 409 的工具錯誤；助理必須先重新讀取並重新判斷，而非盲目重試。不能調整過去工作日，也不能設定過去時刻。

工具只保存檢查時刻，不產生回報、執行紀錄或工時，也不改變核心目標、最低成果、期限或時間預算。助理須依成功回傳的 dueAt 更新自己的喚起排程；見 [INTERVENTION_POLICY.md](INTERVENTION_POLICY.md)。

## 每日 P 時間表

使用者另勾選「安排每日 P 時間表」及每日核心安排權限；讀取九宮格、目標及待辦還須授予對應的日記、規劃與執行資料權限。檢查點寫入權限與 P 時間表寫入權限獨立。

助理先透過 `compass_time_blocks` 讀取完整時間表，再讀取已授權的九宮格、正式目標、待辦、核心成果和外部行事曆，自行安排優先次序。使用 `compass_update_time_plan`：

| 參數 | 語意 |
| --- | --- |
| date | 台北工作日期 YYYY-MM-DD |
| expectedBlocks | 原樣傳回最近一次 compass_time_blocks 的完整陣列，空表為 [] |
| upserts | 新增或更新的區塊，含 title、startMinute、durationMinutes、objectiveId、executionId；有 id 時更新，無 id 時新增 |
| removeIds | 明確要移除的區塊 ID 陣列；不移除時傳 [] |

例如新增 11:00 至 12:00 的會議，startMinute=660、durationMinutes=60、objectiveId=null、executionId=null。正式目標或待辦則使用原 ID 關聯。開始及長度以午夜後分鐘與 15 分鐘粒度表示，範圍 07:00–24:00。最多每次新增或更新 100 項、移除 100 項；一個 ID 不可重複操作。整批在同一 SQLite 交易內驗證及保存，回傳完整最新時間表；未指定的區塊不變。若其他人已修改時間表，回傳 HTTP 409，重新讀取再決策，不盲目重試。

助理應先保留會議及使用者既有安排，按 [DAILY_TIME_PLAN.md](DAILY_TIME_PLAN.md) 分配工作、休息及緩衝；重疊可用於有意安排的平行工作。此工具不修改外部日曆、正式目標、核心承諾或執行成果。

## 驗證

以隔離的本機 Worker、真實瀏覽器及官方 MCP Client 執行 `npm run test:e2e`。核心情境涵蓋擁有者建立資料、授權、遠端讀取、檢查點及時間表寫入、使用者手動調整、衝突、批次回滾、空間限制及撤銷。正式部署另檢查匿名 MCP 請求必須回傳 401，不使用私人資料或正式 Token 進行自動化測試。

## 修改既有正式目標

需另選「修改既有正式目標」與「正式規劃與目標」。`compass_update_objective` 接受 objectiveId、expectedRevision（最近一次 compass_objectives 的 revision）及 changes。changes 可指定 title、description、dimensionId、parentId、labelIds、scale、period、deadline、deadlineAt、deadlineKind、position、schedule、targets、customFields。未指定欄位保留；私人自訂欄位另需對應權限。追加外部連結應先保留原描述，再傳入新描述。

沿用正式規劃驗證與版本交易，保留目標 ID、既有正式版本及執行紀錄。父目標標題等衍生快照資訊可同步更新。若已有擁有者草稿或 revision 不符，回傳 HTTP 409，不擅自發行草稿。本工具不新增或移除目標。
