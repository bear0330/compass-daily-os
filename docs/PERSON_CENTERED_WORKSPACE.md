# 跨空間整合驗收

Compass Daily OS 以個人日期整合每日安排，並以空間管理各領域的資料。本文件以跨模組操作情境驗證 [產品規格](PRODUCT.md)、[資料模型](DATA_MODEL.md) 及 [助理授權](API_ACCESS.md) 的整合結果。正式資料遷移的回復與部署關卡見 [DEPLOYMENT.md](DEPLOYMENT.md#資料遷移與回復)。

## 使用情境與驗收

測試流程及執行方式見 [DEVELOPMENT.md](DEVELOPMENT.md)，情境實作見 [DailyWorkspace.spec.ts](../tests/e2e/DailyWorkspace.spec.ts)、[AssistantWork.spec.ts](../tests/e2e/AssistantWork.spec.ts) 及 [CompassMigrationTest.ts](../tests/CompassMigrationTest.ts)。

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
