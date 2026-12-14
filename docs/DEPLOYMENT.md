# 本地開發與私人部署

Compass Daily OS 透過 Cloudflare Workers 運行，SQLite-backed Durable Object 保存個人資料。Better Auth 管理私人登入。部署者建立一次性擁有者帳號後，即可透過日常登入使用工作台。

## 標準流程

```mermaid
flowchart TD
  A[安裝依賴] --> B[建立私人環境設定]
  B --> C[建置與驗證測試]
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

本地使用 gitignore 保護的 .dev.vars 檔；正式環境由 Worker Secrets 提供。所有值以部署者的私人環境為準。密鑰至少使用 32 bytes 的安全亂數。完成建置及測試後，以 Cloudflare CLI 登入目標帳戶，執行 `npx cf deploy --secrets-file .dev.vars`（正式環境檔內使用正式 origin 與獨立憑證）。完成後確認 Worker 網址、SQLite 綁定及未登入 API 的拒絕回應。

首次開啟登入頁選擇「首次使用？初始化帳號」，輸入擁有者電子郵件、自己設定的至少 12 字元密碼及初始化代碼。建立帳號後，日常使用電子郵件與密碼登入。帳號初始化只允許空白帳號資料庫，並核對部署設定。憑證與私人資料安全邊界見 [ARCHITECTURE.md](ARCHITECTURE.md)。

驗收必須先確認真實登入、未授權 API、持久化、登出及核心瀏覽器情境，再投入個人資料。
