# 開發與測試標準

Compass Daily OS 的工程流程以實際使用情境為核心。每次交付應保持架構責任清楚、規則一致且可驗證。

## 開發規範來源

實作人員與 coding agent 開始工作前須取得專案適用的 CODE_PRINCIPLES.md 與 TESTING.md，並完整閱讀。兩份原始規範由其權責來源維護，透過經授權的私人位置提供；專案公開文件只記錄專案適用的決策。CODE_PRINCIPLES.md 的完整版本及 Rule 20 的原文為正式實作前必備資料。

採 OO（物件導向）、DRY（共用邏輯單一維護來源）、SoC（關注點分離），測試程式碼適用同樣標準。命名、註解、錯誤處理與格式遵循 CODE_PRINCIPLES.md；資料庫命名及 ID 契約見 [DATA_MODEL.md](DATA_MODEL.md)。架構依賴方向見 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 標準工作流程

```mermaid
flowchart TD
  A[閱讀產品、架構與原始規範] --> B[定義實際使用情境與驗收條件]
  B --> C[實作最小完整功能及相關測試]
  C --> D[執行受影響測試與 Core Flow]
  D --> E[依 Rule 20 進行最後格式檢查]
  E --> F[檢視 diff 確認只有排版變更]
  F --> G[重跑測試及靜態檢查]
  G --> H[驗收並提交]
```

已知 bug 的流程為先寫回歸測試、確認因正確原因失敗（red）、修正、重跑確認通過（green），再執行相關測試與核心流程。永久保留可防止重犯的回歸測試。每次重構後重跑測試。Rule 20 最後檢查只允許排版修改，確認 diff 並重跑測試。

## 測試分層

| 類型 | 驗證範圍 |
| --- | --- |
| Core Flow E2E | 主要使用情境，真實瀏覽器、運行中的 Worker、真實 SQLite-backed Durable Object 測試資料庫 |
| 其他 E2E | 核心流程之外的實際操作與錯誤情境 |
| API integration | HTTP 路由、驗證、回應及持久化結果 |
| Unit | 核心計算、複雜邏輯及不適合用 E2E 窮舉的邊界 |

E2E（End-to-End）是從使用者真實入口操作至資料保存的完整流程。以 TESTING.md 的真實瀏覽器要求為基準，TypeScript 專案使用 Playwright 驅動 Chromium，Workers 測試環境使用持久化、隔離的 SQLite Durable Object 測試儲存。Django 專用的 test runner、測試 Client 與 Python 目錄慣例對應至本專案的 TypeScript/Workers 工具鏈；不直接依賴 Django。核心瀏覽器測試以獨立 test mode 啟動 Worker、使用本地 SQLite Durable Object，測試資料與正式資料隔離。CI 由 GitHub Actions 執行。

測試使用真實系統優先；外部有副作用的服務在具備測試憑證時使用真實測試環境，其餘依 TESTING.md 採隔離替代。至少一個流程驗證真實認證路徑。測試不得存取正式資料；憑證透過環境變數提供。共享瀏覽器管理、登入、資料準備、頁面物件及驗證 helper，避免冗餘測試與重複基礎設施。UI 透過穩定 id/name 與條件等待操作，驗證頁面結果和資料庫狀態。

## 核心驗收情境

| 情境 | 驗收重點 |
| --- | --- |
| 初次登入 | 兩組九宮格存在；目標與個人記錄為空；可直接記錄 |
| 記錄、重新開啟 | 真實保存、刷新後仍存在 |
| 修改九宮格 | 名稱、位置可變更；歷史資料仍可查詢；重啟保留修改 |
| 延後關聯 | 已有日記或行動後建立目標並連結；解除連結保留內容 |
| 指標追蹤 | 單次實際值支援不同週期統計，驗證空資料、0、區間與目標變更 |
| 權限 | 未授權的網頁、API 與替代入口無法存取個人資料 |

第一個核心瀏覽器測試在最早可執行的垂直功能完成時建立，涵蓋登入、空白工作空間、輸入及重開確認。後續功能加入獨有情境；每個測試必須提供獨立的驗證價值。API 回應與資料庫結果共同驗證。MCP 階段追加以 MCP client 呼叫已驗證 API 的整合情境。

## 測試命令

| 命令 | 用途 |
| --- | --- |
| `npm test` | 核心資料契約與領域邏輯測試 |
| `npm run test:e2e` | Core Flow 真實 Chromium 操作與 API 持久化驗證 |
| `npm run test:all` | 完整測試 |
| `npm run build` | Worker 與前端建置 |

初次準備測試環境執行 `npm install`、`npx playwright install chromium`。瀏覽器測試建立短期測試設定，使用不持久化的獨立本地資料庫，完成後清除測試設定。CI 產生 JUnit 報告。正式部署設定見 [DEPLOYMENT.md](DEPLOYMENT.md)。

## 文件寫作

本 docs 目錄是持續維護的專案知識入口。

1. 每份文件先解釋專案目的與主題，使用淺白語言由整體到細節。
2. 專案術語或縮寫首次出現時解釋其用途。
3. 描述理想的標準流程與有效規格，以正向表述為主；重大容易誤解的限制明確提示。
4. 保留長期有用的規則、設計理由、陷阱及注意事項；交付歷史由 Git commit 與 PR 管理。
5. 同一規格只有一個維護來源；其他文件使用相對連結引用。
6. 架構、流程及關係優先使用 Mermaid、SVG 或清楚的 ASCII 圖，再補充文字。
7. 文件與程式契約同步更新；實作後以可執行契約為技術細節的唯一來源。

文件責任與閱讀順序見 [README.md](README.md)。
