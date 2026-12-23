# 開發與測試標準

Compass Daily OS 的工程流程以實際使用情境為核心，透過清楚的架構責任、可執行契約及自動化驗收維護可靠的私人管理系統。

## 開發規範來源

開始修改程式碼或測試前，取得並完整閱讀授權的私人 `CODE_PRINCIPLES.md` 與 `TESTING.md`。兩份規範由其權責來源維護，本文件定義 Compass 的適用方式。OO（物件導向）、DRY（共用邏輯單一維護來源）、SoC（關注點分離）及 Rule 20（依語意區隔程式碼邏輯單元）依原文執行。資料庫規則見 [DATA_MODEL.md](DATA_MODEL.md)，依賴方向見 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 標準工作流程

```mermaid
flowchart TD
    A[閱讀需求、產品規格及工程規範] --> B[定義真實使用情境與驗收條件]
    B --> C{已知 Bug}
    C -->|是| R[Red：同一情境重現錯誤]
    C -->|新功能或重構| I[實作及更新測試]
    R --> I
    I --> G[Green：相關測試及 Core Flow 通過]
    G --> D[審查架構與同步責任文件]
    D --> F[Rule 20：只調整排版]
    F --> V[確認差異並重跑測試與建置]
    V --> P[PR 審查與交付]
```

不貳過：已知 Bug 在修改正式程式前建立回歸測試，確認因報告的原因失敗（Red），修正原因後重跑同一測試（Green），保留該測試與 Red/Green 證據於 PR。每次重構重新執行受影響測試及核心流程。Rule 20 最後檢查依原文執行，獨立確認只改變排版並重跑驗證。

Pull Request（PR）是提交程式變更供審查的 GitHub 機制。本專案採單人開發模式，實作者確認最新提交的必要驗收結果後直接合併及部署。資料遷移與正式發布關卡見 [DEPLOYMENT.md](DEPLOYMENT.md)。

## 測試架構

E2E（End-to-End，端到端測試）從使用者實際入口走完整操作。Core Flow 是可獨立執行的核心情境驗證，以 Playwright（瀏覽器自動化工具）驅動 Chromium，使用真實本地 Worker、HTTP、SQLite Durable Object 及 MCP Client。

```mermaid
flowchart LR
    P[Playwright 真實瀏覽器] --> W[本地 Worker]
    M[MCP Client] --> W
    W --> DB[(隔離 SQLite Durable Object)]
    U[Node 單元與遷移測試] --> C[共享契約及核心邏輯]
```

| 驗證層次 | 程式入口與責任 |
| --- | --- |
| Core Flow E2E | [CoreFlow.spec.ts](../tests/e2e/CoreFlow.spec.ts)：最精簡的主要流程，從登入、規劃、執行到助理讀取與登出；每次修改都執行 |
| 使用情境 E2E | [DailyWorkspace.spec.ts](../tests/e2e/DailyWorkspace.spec.ts)、[GoalPlanning.spec.ts](../tests/e2e/GoalPlanning.spec.ts)、[AssistantAccess.spec.ts](../tests/e2e/AssistantAccess.spec.ts)、[AssistantWork.spec.ts](../tests/e2e/AssistantWork.spec.ts)：依領域分組，每個情境自行準備資料，可單獨執行 |
| 情境基底 | [WorkspaceScenario.ts](../tests/e2e/WorkspaceScenario.ts)：已登入的資料存取、工作資料準備、助理連線及專屬工作日；[Owner.setup.ts](../tests/e2e/Owner.setup.ts) 執行一次帳號初始化並提供登入狀態 |
| 共用瀏覽器操作 | [BrowserPages.ts](../tests/e2e/BrowserPages.ts)：頁面操作、定位與等待 |
| MCP 整合 | [RemoteMCPClient.ts](../tests/e2e/RemoteMCPClient.ts)：真實工具呼叫 |
| 資料庫測試輔助 | [LocalWorkspaceFixture.ts](../tests/e2e/LocalWorkspaceFixture.ts)：隔離測試資料庫的特殊資料情境 |
| Unit / migration | [tests](../tests)：重要計算、契約、更新衝突、遷移及時間布局等獨立邊界 |
| CI（持續整合） | [prototype-check.yml](../.github/workflows/prototype-check.yml)：單元測試、建置、瀏覽器情境及報告 |

依 TESTING.md，以真實系統及使用情境優先，每個測試提供獨立驗證價值；共用基礎設施，測試程式遵循與產品相同的工程規則。真實認證至少由核心流程驗證，瀏覽器操作使用穩定定位與條件等待；驗證使用者畫面及資料保存結果。外部副作用服務依私人測試規範配置測試帳號或隔離替代。

## 本地驗證

在專案根目錄執行 `npm install`、`npx playwright install chromium`。實際命令由 [package.json](../package.json) 維護。

| 命令 | 用途 |
| --- | --- |
| `npm test` | Node 單元及資料遷移等測試 |
| `npm run test:e2e` | 全部瀏覽器及 MCP 情境 |
| `npm run test:e2e -- CoreFlow` | 單獨執行核心流程，檔名可換成其他情境 |
| `npm run test:all` | 上述兩組完整測試 |
| `npm run build` | Worker 與前端正式建置 |
| `npm run typecheck` | TypeScript 靜態型別檢查 |

[RunBrowserTests.mjs](../tests/RunBrowserTests.mjs) 建立短期 .dev.vars.test 並於結束清理；[playwright.config.ts](../playwright.config.ts) 在 localhost:8788 啟動獨立 test mode Worker；[vite.config.ts](../vite.config.ts) 設定 persistState: false，讓該次執行使用隔離、可在測試期間保存資料的 SQLite Durable Object，執行間不沿用既有本地或正式資料。

所有情境共用同一個伺服器與資料庫，並各自使用不同的工作日，因此每日資料互不影響。新增情境時由 WorkspaceScenario 準備資料，為目標及行動使用該情境專屬的名稱，並以查找特定資料的方式驗證結果；需要目前或未來日期時設定 Workday 選項。CI 將情境平均分到兩台機器，各自使用獨立的伺服器與資料庫；同一台機器內依序執行。

JUnit XML（測試結果報告）由 Playwright 產生於 test-results/junit.xml。

使用情境依 [產品規格](PRODUCT.md) 及各責任文件；跨空間整合驗收見 [PERSON_CENTERED_WORKSPACE.md](PERSON_CENTERED_WORKSPACE.md)。正式安全確認由部署流程維護。

## 文件寫作

文件的目的是讓人類及新 coding agent 能獨立理解、使用及維護專案。

1. 先說明專案目的、主題解決的問題與使用價值，採深入淺出的語言。
2. 專有名詞、縮寫或特定工具首次出現時，先解釋其概念、用途及責任。
3. 知識文件保存現行規格與長期知識；修改經過、一次性證據與驗收結果由 PR、commit 或 issue 保存。
4. 以正向語句描述理想設計、標準操作與有效契約；重大安全風險或容易誤解的限制應明確警示。
5. 以已定案的標準流程為主；尚未落實的設計須明確標為規劃，現況差異只在維護所需且取得確認時記載。
6. 保存重要設計理由、來源、資料不變量、操作陷阱及工程規則，讓後續工作沿用正確決策。
7. DRY（單一維護來源）：每項規格由 [文件責任表](README.md#文件責任與維護來源) 指定的文件或程式契約維護，其他位置以連結引用。
8. 大架構、關係與流程先以 Mermaid、SVG、PNG 或 ASCII 圖表達，再補充文字。
9. 依目的、整體架構、模組責任、使用流程、技術細節的順序組織內容。

程式碼註解遵循相同原則，解釋現行契約、不變量及非顯而易見的設計理由；介面文案依 [介面文案規範](UI_THEMES.md#介面文案) 維護。

每次實作同步更新責任文件，確認連結、名詞、圖及程式契約一致。精確欄位、路由、工具與執行設定以可執行契約為技術細節的唯一來源。
