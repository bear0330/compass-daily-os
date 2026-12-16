# 系統架構

Compass Daily OS 以 Cloudflare Workers 提供私人網頁與 HTTP API，使用 SQLite-backed Durable Object 儲存資料。架構以 API 為共同入口，使人類操作的 Web UI 及未來 AI 助理使用相同業務功能。

## 整體架構

```mermaid
flowchart TD
  UI[Web UI] --> API[HTTP API v1]
  AI[AI Assistant] --> MCP[Worker remote MCP]
  MCP --> API
  subgraph Worker[Cloudflare Worker]
    API --> AUTH[Authentication and authorization]
    AUTH --> APP[Application service contracts]
  end
  APP -->|Durable Object binding / RPC| SVC
  subgraph DO[Private Durable Object]
    SVC[Application services] --> DOMAIN[Domain rules]
    SVC --> PORT[Repository interfaces]
    ADAPTER[SQLite repositories] -. implements .-> PORT
    ADAPTER --> DB[(SQLite)]
  end
```

Cloudflare Worker 是執行 HTTP 請求的伺服器端程式。Durable Object 是具獨立持久化儲存與一致性邊界的執行個體；本專案使用單一固定私人帳號的物件，內含多個邏輯管理空間，透過 binding（Cloudflare 提供的內部資源連接）存取。RPC 是跨執行個體的型別化方法呼叫；它屬內部傳輸機制。

## 分層與責任

| 層次 | 責任 |
| --- | --- |
| Presentation | 頁面、元件、使用者操作與 API client |
| API / Transport | HTTP 路由、認證、授權、資料驗證、DTO 轉換及錯誤回應 |
| Application | 使用情境、流程協調、交易範圍、資料存取契約 |
| Domain | 目標、指標、週期計算、記錄關聯的核心規則 |
| Infrastructure | Durable Object 入口、SQLite repository、migration、seed、平台設定 |
| Composition root | 組合具體實作與注入依賴 |

DTO（Data Transfer Object）是介面交換資料的明確結構。Repository interface 定義資料存取契約，具體 SQLite repository 實作契約。Domain 維持獨立於 React、HTTP 與 Cloudflare。Application 透過契約協調 Domain 及 Repository；Infrastructure 提供實作，Composition root 組裝。跨多表的資料變更由 Application 定義原子操作，並在 Durable Object 內完成 SQLite 交易。

採 OO（Object-Oriented，物件導向）、DRY（Don't Repeat Yourself，單一規則單一維護來源）、SoC（Separation of Concerns，關注點分離）。依實際功能建立類別與介面，以清楚責任及可測試性為目的。

## API First

HTTP API 是以 HTTP 和 JSON 傳輸資料與操作的公開契約（公開指文件化介面，存取仍須認證）。使用 /api/v1 路徑、明確請求及回應 DTO、統一錯誤格式、HTTP 狀態碼、日期區間與分頁。OpenAPI 是描述 HTTP API 的機器可讀規格，正式開發每項功能時同步維護此契約。Web UI 經過 API 取得及更新資料。

主要 HTTP API 資源如下。空間資源的共同前綴為 /api/v1/spaces/{spaceId}/。

| 資源（相對於空間前綴） | 功能 |
| --- | --- |
| compasses、compasses/{id} | GET 羅盤與 PUT 設定 |
| daily-entries、daily-entries/{date} | GET 日期區間及空間筆記／舊紀錄（完整舊寫入已退役） |
| dimensions、labels 及各自的 {id} | POST 新增、PUT 修改、DELETE 封存 |
| objectives | GET 正式規劃、POST 配置新目標 ID |
| planning-draft | GET/PUT 規劃草稿 |
| planning-publications | POST 正式儲存 |
| plan-versions/{id} | GET 歷史快照、目標及集合自訂欄位 |
| planning-draft/restorations | POST 依版本 ID 與目前 revision 還原為草稿 |
| custom-fields | GET/PUT 空間自訂欄位答案 |
| metrics | GET/POST 共用指標 |
| compass-goals、compass-goals/{id} | GET/POST 目標引用、DELETE 解除引用 |
| compass-executions、compass-executions/{itemId}/{executionId} | POST/DELETE 實際執行引用 |
| action-continuations | GET 前日未完成候選（date、source_date）、POST 延續選取項目 |
| execution-records/{id}/work-state | PUT 每日待辦狀態與恢復背景 |
| execution-records、execution-records/{id} | GET 日期區間、POST 新增、PUT 修正、DELETE 刪除事件 |
| objectives/{id}/achievement | GET 達成情況；date、選填 version_id |
| execution-schedule | GET 指定日期的預期執行清單 |
| time-blocks/{date}、time-blocks/{date}/{id} | GET/POST 當日時間配置、PUT 批次更新當日配置（快照驗證）、PUT/DELETE 個別區塊；見 [DAILY_TIME_PLAN.md](DAILY_TIME_PLAN.md) |
| daily-comparison/{date} | GET [PDCA D 執行對照](DAILY_TIME_PLAN.md#d事實與執行落差) |
| daily-focus/{date} | GET/PUT 當日核心安排、歷史與回報；DELETE（focus_id）取消現行核心安排，保留歷史 |
| daily-focus/{date}/checkpoint | PUT 僅安排下一個檢查點，檢查當前承諾與待檢查 ID、保存來源及原因 |
| checkpoints | GET 日期區間檢查點 |
| check-ins | POST 進度回報 |
| work-states、objectives/{id}/work-state | GET 現行狀態或指定目標歷史、PUT 狀態 |
| resume-points、resume-points/{id}/resumption | GET/POST 恢復點、PUT 恢復 |
| period-reviews | GET 摘要、PUT 回顧內容 |
| exports | GET 所選期間私人 JSON 匯出 |

個人資源前綴為 /api/v1/personal/：

| 資源 | 功能 |
| --- | --- |
| daily-entries、daily-entries/{date} | GET 日期索引／共用日記，PUT revision 與空間筆記原子儲存（擁有者） |
| time-blocks/{date}、time-blocks/{date}/{id} | GET/POST、PUT/DELETE 統一時間表個別行程（擁有者） |
| time-plan/{date} | GET 授權時間表、PUT 快照比對批次更新 |
| daily-summary/{date} | GET 授權共用欄位 |
| daily-focus/{date} | GET 授權跨空間核心狀態、PUT 擁有者整理舊核心 |
| authorized-spaces | GET 授權空間 |
| daily-comparison/{date} | GET 跨空間 P/D 對照（擁有者） |
| period-reviews、exports | GET 整體回顧及私人匯出、PUT 回顧文字（擁有者） |

個人資源與空間資源共享領域服務與資料表；權限依 [API_ACCESS.md](API_ACCESS.md) 驗證。共用每日狀態的唯一資料來源及遷移見 [DATA_MODEL.md](DATA_MODEL.md)。

帳號層資源包含 /api/v1/spaces（GET/POST，PUT /{spaceId} 重新命名）、/api/v1/custom-field-sets（GET/POST，子資源支援修改與封存）及 /api/v1/access-tokens（GET/POST，DELETE /{id} 撤銷）。認證資源由 Better Auth 管理。

API 以複數資源命名；SQL 表名規則見 [DATA_MODEL.md](DATA_MODEL.md)。執行期請求及回應的鍵採 camelCase，日期區間等 URL 查詢參數採 snake_case。共享輸入驗證與資料型別由 src/shared 的 Contracts 模組維護，路由由 src/api 登錄。OpenAPI 3.1 規格由實際路由註冊與共享 Zod 資料契約產生，於 /api/openapi.json 取得；此端點只包含介面規格。

## 執行記錄服務與來源擴充

執行記錄服務協調事件、量測及關聯的保存；達成評估服務使用正式規劃條件與原始記錄，集中處理週期彙總。九宮格、目標頁、工作台及未來 AI 均經共同 API 使用這些服務。外部試算表與自訂轉換器屬後續來源適配層，統一轉換為既有執行記錄與量測契約；其產品規格見 [EXECUTION_TRACKING.md](EXECUTION_TRACKING.md#7-外部資料來源與自訂轉換後續擴充)。

## 執行控制與自訂欄位服務

每日執行安排服務協調核心目標、預算與檢查點；回報及恢復服務沿用執行記錄與目標契約，提供可查詢的當日狀態。正式目標變更仍由規劃服務發行版本。自訂欄位服務集中管理欄位集合、型別驗證、套用及答案；空間設定與規劃草稿 API 保存其各自的套用值，正式規劃服務負責快照。標籤由空間設定管理，目標標籤關聯由規劃草稿維護。

行為規格見 [EXECUTION_CONTROL.md](EXECUTION_CONTROL.md) 與 [CUSTOM_FIELDS.md](CUSTOM_FIELDS.md)，資料保存見 [DATA_MODEL.md](DATA_MODEL.md)。外部助理介入的責任與交接見 [INTERVENTION_POLICY.md](INTERVENTION_POLICY.md)；外部提示工具經授權整合，不直接操作 SQLite。核心業務 API 提供指定空間、日期的現行核心安排、檢查點狀態、回報與父子目標查詢，供獨立介入策略使用。

## MCP 整合

MCP（Model Context Protocol）是 AI 助理與工具、資源互通的標準協定。[Worker 遠端 MCP](MCP_INTEGRATION.md) 以授權 API client 身分呼叫 HTTP API，提供例如列出目標、按空間與版本查詢規劃、查詢日期區間日記、執行記錄、各目標達成情況、當日核心安排與檢查點等工具。API 服務層是共同業務邏輯的唯一來源。預設唯讀，檢查點調整與 P 時間表更新採獨立寫入授權；其他寫入能力另行授權。

## 部署及資料安全

- 個人 Cloudflare 帳戶部署 Workers、Static Assets 與 SQLite-backed Durable Object。
- GitHub Public Repository 儲存可公開原始碼與通用文件；私人目標、實際資料、密鑰、備份與內部規範放在經授權的私人位置。
- Better Auth 提供電子郵件與密碼登入、Session Cookie（登入狀態憑證）、密碼變更與登入頻率限制。認證和資料操作均在私人 Durable Object 內處理。首次帳號建立須同時符合部署設定的擁有者電子郵件及一次性初始化代碼，且資料庫尚無使用者；其餘公開註冊入口關閉。業務 API 驗證擁有者 Session 或符合範圍的機器憑證。Session 寫入檢查同源；明確授權的 Bearer Token 只允許明確授權的專用檢查點與 P 批次時間表寫入入口。外部助理使用獨立、可撤銷且有範圍的授權憑證，管理及授權規則見 [API_ACCESS.md](API_ACCESS.md)。
- 私人 API 回應使用適當的禁止快取標頭，敏感文字與憑證不進入一般日誌。
- 開發、測試與正式環境使用獨立物件及資料。
- 個人時區預設 Asia/Taipei，可由設定管理；資料日期規則見 [DATA_MODEL.md](DATA_MODEL.md)。

參考：[Cloudflare SQLite-backed Durable Object Storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)、[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)、[Better Auth](https://www.better-auth.com/docs/introduction)。

## 建議技術與目錄

以 TypeScript 為主，前端採 React、Vite；HTTP routing 採 Hono；認證採 Better Auth 搭配 Drizzle ORM 的 Durable SQLite adapter；Workers Static Assets 與 Durable Objects 為部署與儲存基礎。版本、建置及測試工具在實作時確認並鎖定。目錄依責任與功能組織，依需求建立。

```text
src/
  web/              # UI and API client
  api/              # HTTP routes, DTOs and validation
  application/      # Use cases and repository interfaces
  domain/           # Entities and domain rules
  infrastructure/   # Durable Object, persistence, migration and seed
  shared/           # Shared contracts used across boundaries
tests/              # Scenario-based browser, API and selective unit tests
docs/               # Project design and standards
```

介面主題與 CSS 責任見 [UI_THEMES.md](UI_THEMES.md)。開發及測試標準見 [DEVELOPMENT.md](DEVELOPMENT.md)。

外部助理可在獨立寫入授權下使用 PUT objectives/{id} 修改單一正式目標的指定欄位。共用規劃驗證與版本交易，要求 expectedRevision 且不覆蓋擁有者未完成的草稿。
