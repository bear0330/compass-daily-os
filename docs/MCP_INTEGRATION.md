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

Cloudflare Agents SDK 的 stateless handler 處理 MCP HTTP 傳輸。每次請求驗證憑證，從憑證取得各空間與個人共用授權範圍，只註冊已授權的工具。工具透過內部 Durable Object fetch 呼叫現有 HTTP API，API 再驗證同一憑證及權限；不直接存取 SQLite。無需獨立 MCP 服務、資料庫、安裝程序或助理端 Node.js。

## 連線設定

1. 登入 Compass Daily OS，在設定 → 外部助理建立憑證，選擇各空間的所需權限、個人共用權限與有效期限。
2. 在助理宿主設定 Remote MCP，傳輸方式選 Streamable HTTP。
3. URL 使用 Compass Worker origin 加上 `/mcp`，HTTP Header 為 `Authorization: Bearer <TOKEN>`。Token 由宿主的安全憑證儲存提供，不放在 URL、公開設定檔或對話紀錄。

單一憑證可明確授權多個空間。以 compass_spaces 查詢授權空間及其 ID；多空間憑證呼叫空間工具時必須傳入 spaceId，單一空間憑證可省略。共用工具不需要 spaceId。個別授權維持指定範圍，全權限模式見 [API_ACCESS.md](API_ACCESS.md#建立及管理)。撤銷或到期後，每次新請求都會拒絕。支援自訂 Bearer Header 的遠端 MCP Client 可使用此入口；僅支援 OAuth 授權流程的宿主需要另行整合 OAuth。權限細節見 [API_ACCESS.md](API_ACCESS.md)。

### 更新授權及工具清單

工具清單依每次請求的授權範圍產生。擁有者可在原憑證啟用全部助理權限，使新增工具自動納入授權；Token 字串維持不變。助理宿主重新呼叫 tools/list 即可取得最新清單；快取工具定義的宿主依其重新整理或重新連線機制處理。

共享連接器可能讓其他獲授權的使用者透過同一憑證存取資料。個人與企業權限應分別設定；只在確有需要且宿主使用範圍適當時開放日記等私人內容，詳見 [API_ACCESS.md](API_ACCESS.md)。

## 工具使用情境

| 情境 | 工具 |
| --- | --- |
| 理解規劃與父子關係 | compass_objectives、compass_plan_version |
| 了解七年終點與長期願景 | compass_horizon |
| 了解瓶頸與每天有沒有處理它 | compass_bottlenecks、compass_focus_days |
| 儲存使用者決定的瓶頸（明確寫入授權） | compass_save_bottleneck |
| 修改既有正式目標（明確寫入授權） | compass_update_objective |
| 新增目標標籤（明確寫入授權） | compass_create_label |
| 檢查每日安排與到期檢查點 | compass_daily_focus、compass_checkpoints |
| 設定或調整下一次檢查時刻（明確寫入授權） | compass_schedule_checkpoint |
| 安排每日 P 時間表（明確寫入授權） | compass_update_time_plan |
| 恢復暫停工作 | compass_resume_points、compass_work_states、compass_action_continuations |
| 查詢事實、指標與評估結果 | compass_execution_records、compass_metrics、compass_achievement |
| 新增及修改執行記錄（明確寫入授權） | compass_create_execution_record、compass_update_execution_record |
| 查詢預定執行與 [每日時間配置](DAILY_TIME_PLAN.md) | compass_schedule、compass_time_blocks、compass_daily_comparison |
| 查詢九宮格及每日紀錄 | compass_compasses、compass_compass_goals、compass_daily_entry、compass_daily_entry_dates |
| 回顧成果 | compass_review |
| 讀取特別授權的自訂欄位 | compass_custom_fields |

工具的精確名稱、描述、輸入及註冊條件由 [CompassTools.ts](../src/mcp/CompassTools.ts) 維護，呼叫時使用 MCP tools/list 回傳的當前授權工具契約。HTTP 契約及命名規則見 [ARCHITECTURE.md](ARCHITECTURE.md#api-first共用介面契約)。

## 檢查點調整

預設憑證只讀；要啟用 `compass_schedule_checkpoint`，另勾選「調整下一次檢查時刻」與每日核心安排權限。個別授權憑證維持原範圍；全權限憑證涵蓋此能力。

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

## 共用資料工具

| 工具 | 使用方式 |
| --- | --- |
| compass_spaces | 取得可存取的空間 ID |
| compass_personal_time_plan | 以 date 讀取統一時間表，回應 blocks 與不透明 busy 區間 |
| compass_update_personal_time_plan | 以 date、expected、upserts、removeIds 原子更新授權行程 |
| compass_personal_daily_summary | 以 date 讀取授權的共用每日欄位，PDCA 讀取包含 revision |
| compass_update_personal_pdca | 以 date、expectedRevision、changes 更新指定每日 PDCA 階段 |
| compass_personal_daily_focus | 以 date 讀取授權來源的核心承諾；以 hasPrivateFocus 與 needsResolution 表示不可見承諾及遷移衝突 |
| compass_awareness_day | 以 date 讀取[六時書](AWARENESS.md)當日記錄與種子 |
| compass_create_awareness_note | 依擁有者口述記下一筆，未提到的欄位留空 |
| compass_update_awareness_note | 以 date、noteId、expected、value 修改一筆；過期快照回傳 409 |

助理應先讀統一時間表及相關授權空間目標，再安排時間。expected 必須原樣帶回最近一次 compass_personal_time_plan 的 blocks 和 busy。upserts 每項含 spaceId（自由共用行程為 null，且兩個關聯 ID 都為 null），其他欄位沿用下方時間區塊格式。省略的區塊不變。未授權來源只顯示占用時間，不得猜測名稱或修改；操作未授權區塊回傳 403，快照過期回傳 409。寫入需要共用時間寫入權限，另對有來源的行程檢查來源與目的空間的寫入權限。更完整的權限界線由 [API_ACCESS.md](API_ACCESS.md) 維護。

九宮格選取正式目標或指定核心目標時系統已建立當日預設行動；舊有引用或明確安排的正式目標可使用 `compass_ensure_daily_goal_action`（沿用執行寫入授權）按日期取得或建立唯一預設行動；讀取 `compass_execution_records` 查找 `directObjectiveId` 與指定日期，直接透過既有更新工具補充實際分鐘及成果。參見 [EXECUTION_TRACKING.md](EXECUTION_TRACKING.md#4-記錄與目標的關聯)。

## 每日 PDCA 文字

先以 compass_personal_daily_summary 讀取工作日的 pdca 與 revision，再呼叫 compass_update_personal_pdca，傳入 date、expectedRevision 及 changes（每項含 phase 與 content，階段 1=P、2=D、3=C、4=A）。指定階段的完整文字會被替換；追加時先合併原文，省略階段保留。回傳最新日期、revision 與 PDCA；遇到 409 重新讀取並確認，待整理來源由擁有者處理。授權與資料保護規則見 [API_ACCESS.md](API_ACCESS.md#個人共用資料)。

## 每日 P 時間表（指定空間）

使用者另勾選「安排每日 P 時間表」及每日核心安排權限；讀取九宮格、目標及待辦還須授予對應的日記、規劃與執行資料權限。檢查點寫入權限與 P 時間表寫入權限獨立。

指定空間工具供既有單空間工作流程使用。助理先透過 `compass_time_blocks` 讀取該空間的完整區塊清單，再讀取已授權的九宮格、正式目標、待辦、核心成果和外部行事曆，自行安排優先次序。使用 `compass_update_time_plan`：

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

## 瓶頸

`compass_save_bottleneck` 與修改正式目標使用相同權限，保存使用者已決定的月或週瓶頸。先讀取 `compass_bottlenecks`，把該期間現有內容放入 expected（尚無瓶頸時為 null）；內容已變更時回傳 HTTP 409。瓶頸的意義與填寫規則見 [BOTTLENECK.md](BOTTLENECK.md)。

## 新增目標標籤

標籤（Label）是目標與執行任務共用的多選分類，定義見 [GOAL_PLANNING.md](GOAL_PLANNING.md#期限與標籤管理)。需另選「新增目標標籤」與「正式規劃與目標」。

助理先以 `compass_objectives` 讀取空間現有的 labels，優先沿用意義相同且未封存的標籤；需要新分類時呼叫 `compass_create_label`，傳入 name、color（#RRGGBB）及選填的 position，省略 position 時排在最後。回傳的標籤 ID 可放入 `compass_update_objective` 或執行紀錄工具的 labelIds，套用到目標或任務。標籤的重新命名、改色與封存由擁有者在空間設定管理。

## 執行紀錄寫入

另勾選「新增及修改執行記錄」及「執行記錄、指標及達成情況」。新建工具接受日期、標題、內容、完成狀態（1 未完成、2 完成、null 未設定）、實際投入分鐘、目標 ID、標籤 ID（labelIds）、量測及九宮格 ID；只記錄已知事實。修改工具接受 executionId、expected（由 compass_execution_records 取得的完整原紀錄）、changes（僅欲變更欄位）。可更新標題、內容、完成狀態、工時與關聯；日期、行動類型不變，檢查點回報及刪除不在此授權範圍。過期快照回傳 409；跨空間 ID 或引用會被拒絕。多空間憑證需指定 spaceId。授權模式見 [API_ACCESS.md](API_ACCESS.md#建立及管理)。
