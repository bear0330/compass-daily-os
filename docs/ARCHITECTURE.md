# 系統架構

Compass Daily OS 將每日記錄、目標、執行成果與回顧整合為私人工作系統。人類使用網頁，外部 AI 助理使用標準工具介面；兩種入口共用業務服務與資料，維持一致的行為。

## 整體架構與執行位置

```mermaid
flowchart TD
    U[使用者瀏覽器：React] -->|HTTPS /api| W
    U -->|網頁與靜態資源| A
    AI[外部助理] -->|HTTPS /mcp| M
    subgraph CF[Cloudflare Workers]
        A[Static Assets]
        W[Worker：HTTP 轉送]
        M[Remote MCP：工具與授權身分]
        W -->|Durable Object fetch| API
        M -->|內部 HTTP fetch| API
        subgraph DO[私人 Workspace Durable Object]
            API[WorkspaceAPI：Hono 路由、認證、授權]
            API --> APP[Application services]
            APP --> D[Domain rules]
            APP --> P[Repository interfaces]
            I[SQLite repositories] -. implements .-> P
            I --> DB[(SQLite)]
        end
    end
```

Cloudflare Worker 是處理網路請求的伺服器端程式。Static Assets 是隨部署提供的前端網頁與資源。Durable Object 是具有獨立執行個體及持久化儲存的 Cloudflare 服務；本專案以固定名稱 owner 取得單一私人 Workspace，SQLite 資料庫位於該物件內。不同管理空間是同一資料庫中的邏輯邊界，支持跨空間時間表與原子交易。

HTTP API 是以 HTTP 方法與 JSON 交換資料的介面。MCP（Model Context Protocol）是 AI 助理呼叫外部工具的協定。Worker 的入口 [src/index.ts](../src/index.ts) 提供靜態資源、轉送 /api/ 請求至 Workspace，並處理 /mcp；MCP 透過同一 Workspace 的 HTTP 契約執行業務操作。Workspace 建構時執行資料遷移並組合服務與 repository（資料存取介面及實作）。

## 分層與責任

| 層次 | 責任與程式入口 |
| --- | --- |
| Presentation | [src/web](../src/web)：React 元件、頁面狀態、HTTPClient；[介面規格](UI_THEMES.md) |
| API / Transport | [src/api](../src/api)：WorkspaceAPI、APIRoutes、驗證、授權、錯誤回應及功能路由 |
| MCP / Transport | [src/mcp](../src/mcp)：RemoteMCP、CompassTools、CompassAPIClient；[MCP 規格](MCP_INTEGRATION.md) |
| Application | [src/application](../src/application)：使用情境、服務協調、資料存取契約及原子操作 |
| Domain | [src/domain](../src/domain)：目標、週期、評估、權限及一致性等核心規則 |
| Infrastructure | [src/infrastructure](../src/infrastructure)：SQLite repository、migration（資料結構升級）、seed（初始資料）、OwnerAuth |
| Shared contracts | [src/shared](../src/shared)：Zod（執行期資料驗證函式庫）契約、TypeScript 型別與領域列舉 |
| Composition root | [src/index.ts](../src/index.ts)：集中建立具體 repository、服務及路由 |

採物件導向封裝相關責任，依依賴方向分隔介面、業務邏輯與儲存。共用規則只有一個實作來源，例如達成評估及 P/D 對照由共用服務計算。跨多表一致性由 SQLite 交易維護；[資料模型](DATA_MODEL.md) 說明資料關係及不變量，[開發標準](DEVELOPMENT.md) 提供完整工程規範入口。

## 業務模組地圖

| 業務模組 | 應用服務與主要規格 |
| --- | --- |
| 空間與個人每日記錄 | WorkspaceService、PersonalDailyService；[產品](PRODUCT.md) |
| 六時書 | AwarenessService；[六時書](AWARENESS.md) |
| 正式規劃 | PlanningService；[目標規劃](GOAL_PLANNING.md) |
| 執行與達成 | ExecutionService、AchievementEvaluator；[執行記錄](EXECUTION_TRACKING.md) |
| 核心安排與回報 | FocusService；[執行控制](EXECUTION_CONTROL.md) |
| 時間配置及 P/D 對照 | TimeBlockService、DailyComparisonService；[每日時間安排](DAILY_TIME_PLAN.md) |
| 自訂欄位 | CustomFieldService；[自訂欄位](CUSTOM_FIELDS.md) |
| 回顧與匯出 | ReviewService；[週期回顧](PERIOD_REVIEW.md) |
| 助理授權 | AccessService、AccessPolicy；[API 存取](API_ACCESS.md) |

## API First：共用介面契約

API First 代表系統先確立共用操作與資料契約，再由各入口呼叫。資源依層級分為帳號 /api/v1、空間 /api/v1/spaces/{spaceId}、個人共用 /api/v1/personal；登入由 /api/auth 管理。

精確路徑、HTTP 方法、請求、回應及安全宣告由 [APIRoutes.ts](../src/api/APIRoutes.ts)、[WorkspaceAPI.ts](../src/api/WorkspaceAPI.ts)、各功能 API 與 [shared contracts](../src/shared) 產生 OpenAPI 3.1（機器可讀的 HTTP 介面規格），於站點 /api/openapi.json 取得。使用該契約查詢實際路由與欄位，授權語意見 [API_ACCESS.md](API_ACCESS.md)，MCP 工具契約見 [MCP_INTEGRATION.md](MCP_INTEGRATION.md)。

資源名稱使用複數名詞、HTTP 方法表示操作；執行期 JSON 鍵使用 camelCase，URL 查詢參數使用 snake_case。錯誤回應使用明確 HTTP 狀態及 message；多視窗或助理更新衝突由 revision（修訂序號）或 expected（預期原始快照）驗證，依各操作契約處理。

## 認證、授權及安全邊界

Better Auth 是帳號認證函式庫，搭配 Drizzle ORM（物件與資料庫欄位映射）及 Durable SQLite adapter。擁有者使用電子郵件、密碼及 Session Cookie（登入憑證）；初始化見 [DEPLOYMENT.md](DEPLOYMENT.md)。WorkspaceAPI 檢查瀏覽器寫入來源、擁有者 Session 或助理 Bearer Token（HTTP 授權憑證）。助理的權限與範圍由 [API_ACCESS.md](API_ACCESS.md) 統一維護，實際檢查集中於 [AccessPolicy.ts](../src/domain/AccessPolicy.ts)。

私人 API 回應採 no-store 快取策略。公開 GitHub Repository 保存原始碼及通用文件，個人記錄、認證資料、密鑰、備份及私人工程規範存於各自授權環境；測試與正式資料隔離。部署與日誌安全見 [DEPLOYMENT.md](DEPLOYMENT.md)。

## 技術來源

實際依賴及命令由 [package.json](../package.json) 維護，部署資源由 [cloudflare.config.ts](../cloudflare.config.ts) 維護。前端使用 React、TypeScript、Vite；HTTP 路由使用 Hono；SQLite 儲存使用 Cloudflare Durable Object。

平台參考：[Durable Object SQLite Storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)、[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)、[Better Auth](https://www.better-auth.com/docs/introduction)。
