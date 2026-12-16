# 本地開發與私人部署

Compass Daily OS 透過 Cloudflare Workers 運行，SQLite-backed Durable Object 保存個人資料。Better Auth 管理私人登入。部署者建立一次性擁有者帳號後，即可透過日常登入使用工作台。

## 標準流程

```mermaid
flowchart TD
  A[安裝依賴] --> B[建立私人環境設定]
  B --> C[建置]
  C --> D[部署 Worker 與 Secret]
  D --> E[登入頁建立擁有者帳號]
  E --> F[正常登入與記錄]
```

在專案根目錄執行 `npm install`。Cloudflare CLI 的本地開發命令為 `npm run dev`；測試與驗收流程見 [DEVELOPMENT.md](DEVELOPMENT.md)。

## 環境設定

| 變數 | 用途 |
| --- | --- |
| BETTER_AUTH_SECRET | 高強度隨機值，用於認證簽章 |
| BETTER_AUTH_URL | 使用者實際開啟的站點 origin，例如 https://your-worker.example |
| OWNER_EMAIL | 唯一擁有者的電子郵件 |
| OWNER_SETUP_TOKEN | 高強度隨機一次性帳號初始化代碼 |

本地使用 gitignore 保護的 .dev.vars 檔；正式環境由 Worker Secrets 提供。所有值以部署者的私人環境為準。密鑰至少使用 32 bytes 的安全亂數。正式部署使用 [GitHub Actions](../.github/workflows/verify.yml)。

## 持續整合與部署

GitHub Actions 是在 GitHub 執行專案建置與部署的服務。依 [DEVELOPMENT.md](DEVELOPMENT.md#開發階段與啟用條件)，正式測試階段先驗證 PR 最新 commit 的單元測試、建置及完整 Core Flow，再合併。main 分支更新或手動執行部署 workflow 時，安裝依賴、建置及部署。部署工作設定十分鐘上限；含資料遷移的版本另需可回復備份或 PITR 時點確認。

在個人 Cloudflare 帳戶建立部署 API token，授權範圍限定該帳戶及必要的 Workers 編輯權限。於 GitHub Repository Settings → Secrets and variables → Actions 建立以下 Secrets：

| 名稱 | 用途 |
| --- | --- |
| CLOUDFLARE_API_TOKEN | Cloudflare 部署專用 token |
| CLOUDFLARE_ACCOUNT_ID | 目標 Cloudflare 帳戶 ID |
| BETTER_AUTH_SECRET | 前述私人認證密鑰 |
| BETTER_AUTH_URL | 正式站點 origin |
| OWNER_EMAIL | 私人帳號電子郵件 |
| OWNER_SETUP_TOKEN | 前述初始化代碼 |

Workflow 使用 Cloudflare CLI 的 `cf deploy --secrets-file` 將私人執行環境設定與版本一同部署。驗證、部署憑證與正式執行環境各自隔離。部署後保留單次未登入 API 回傳 401 的安全確認，設定連線及請求逾時上限；首次上線另以人工操作確認登入與資料保存。可從 GitHub Actions 查看執行結果，亦可手動執行 workflow。

首次開啟登入頁選擇「首次使用？初始化帳號」，輸入擁有者電子郵件、自己設定的至少 12 字元密碼及初始化代碼。建立帳號後，日常使用電子郵件與密碼登入。帳號初始化只允許空白帳號資料庫，並核對部署設定。憑證與私人資料安全邊界見 [ARCHITECTURE.md](ARCHITECTURE.md)。

投入個人資料前，人工確認真實登入、未授權 API、持久化及登出。正式測試階段的自動化驗收依 [DEVELOPMENT.md](DEVELOPMENT.md) 執行。

公開 OpenAPI 規格端點 /api/openapi.json 提供機器可讀介面，部署流程確認規格可讀及匿名業務 API 回應 401。遠端 MCP 連線與驗證見 [MCP_INTEGRATION.md](MCP_INTEGRATION.md)。

## 可觀測性

Worker 設定明確啟用 Workers Logs、Invocation Logs 及 Traces；開發迭代期間保留 100% 取樣，並隱藏 URL 查詢字串。可於 Cloudflare Dashboard 的 Observability 查看請求結果及耗時。依使用量調整取樣率以控制儲存及攝取成本。日誌不得記錄日記、目標內容、密碼、Session 或 API 憑證。
