# 個人共用資料改版驗收

產品層級、介面、資料及授權的定案規格已移入 [PRODUCT.md](PRODUCT.md)、[UI_THEMES.md](UI_THEMES.md)、[DATA_MODEL.md](DATA_MODEL.md)、[API_ACCESS.md](API_ACCESS.md) 與 [MCP_INTEGRATION.md](MCP_INTEGRATION.md)。本文件只保留跨模組上線驗收清單。

## 正式遷移關卡

- 確認隔離資料庫測試涵蓋不同舊每日值、跨空間重疊行程、ID 保留、重啟及舊憑證不擴權。
- 合併前確認正式 Durable Object 的可回復備份／PITR 時點。若未取得可用回復方案，不合併觸發正式遷移。
- 部署前後檢查匿名 API/MCP、OpenAPI 契約與遷移錯誤。正式環境只由擁有者確認真實資料，不以測試憑證或測試行程污染資料庫。
- 資料庫回復與 Worker 版本回復須協調；回復到舊時點可能捨棄其後寫入，不能把單獨回退程式當作完整資料回復。

## 使用情境與驗收

依 CODE_PRINCIPLES.md、OO、DRY、SoC、Rule 20；驗證階段及 TESTING.md 適用方式依 [DEVELOPMENT.md](DEVELOPMENT.md)。以下是交付的驗收條件，實際結果以 GitHub Actions 與 PR 審查為準。

| 情境 | 預期 |
| --- | --- |
| 在企業羅盤輸入文字，再切換個人 | 只切換該空間的羅盤，未儲存共用文字保留；回到企業時原文字仍可保存 |
| 在個人空間記錄飲水、心情，再查看企業 | 兩邊顯示同一份日期資料，重新登入後一致 |
| 從不同空間拖曳目標、加入午休 | 一份時間表、三筆來源清楚的安排；拖移後不因切換羅盤而消失 |
| 分別選擇個人及企業的核心目標 | 全日僅一筆現行核心；舊承諾與完成回報保留 |
| 從今日與目標規劃點空間齒輪 | 設定目前選定的空間；全站齒輪不受該選擇限制 |
| 螢幕縮放、新增空間 | 子層 Tabs 自動呈現；全站 Header 無空間控制；溢出選單只含放不下的空間 |
| 編輯企業草稿後切換規劃空間 | 保留草稿，未儲存變更依既有規則保護 |
| 舊資料同日內容不同、行程重疊 | 原始值和來源保留，衝突可整理，不無聲丟棄 |
| 助理有企業寫入、個人讀取、共用時間讀寫 | 可跨空間安排授權目標，不能修改個人目標或未授權行程 |
| 舊單空間憑證、到期、撤銷與匿名請求 | 不自動擴權，失效及匿名憑證不能讀寫私人內容 |

現行責任文件：[PRODUCT.md](PRODUCT.md)、[UI_THEMES.md](UI_THEMES.md)、[DATA_MODEL.md](DATA_MODEL.md)、[DAILY_TIME_PLAN.md](DAILY_TIME_PLAN.md)、[EXECUTION_CONTROL.md](EXECUTION_CONTROL.md)、[API_ACCESS.md](API_ACCESS.md)、[MCP_INTEGRATION.md](MCP_INTEGRATION.md)。
