# 外部助理的 API 存取

Compass Daily OS 是保存私人目標、執行記錄及每日工作安排的管理系統。外部 AI 助理可透過授權的 HTTP API 取得所需資料，再依獨立的 [介入策略](INTERVENTION_POLICY.md) 提供建議。

## 整體架構

```mermaid
flowchart LR
    U[擁有者登入] --> T[建立指定空間的授權憑證]
    T --> M[Worker 遠端 MCP 入口]
    M -->|Internal HTTP + Bearer| A[Compass HTTP API]
    A --> V[憑證驗證、權限與空間檢查]
    V --> S[共用業務服務]
    S --> D[(私人 SQLite)]
    U -->|撤銷| V
```

Bearer Token 是 HTTP 請求附帶的存取憑證。外部助理保存其憑證，MCP（Model Context Protocol）整合層將工具呼叫轉成已授權的 API 請求。核心網站使用擁有者登入 Session；機器憑證則有獨立生命週期。

## 建立及管理

登入後進入設定 → 外部助理。設定名稱、單一空間、需要的權限及 1–90 天有效期限。建立後只顯示一次完整憑證，將其保存於外部助理的秘密管理機制。憑證以 HTTPS Authorization: Bearer 標頭傳送。資料庫只保存隨機憑證的 SHA-256 雜湊及授權設定；擁有者可隨時撤銷。到期或撤銷後，憑證無法繼續讀取或修改資料。

## 權限範圍

| 權限 | 授權資源（相對於 /api/v1/spaces/{spaceId}/） |
| --- | --- |
| 正式規劃與目標 | objectives、plan-versions/{id} |
| 執行資料 | metrics、execution-records（含每日行動狀態與恢復背景）、action-continuations、execution-schedule（同時需正式規劃）、objectives/{id}/achievement |
| 每日執行控制 | daily-focus/{date}、checkpoints、resume-points、work-states、time-blocks/{date}、daily-comparison/{date}（同時需執行資料權限） |
| 私人日記 | compasses、daily-entries、daily-entries/{date}、compass-goals |
| 週期回顧 | period-reviews（同時需要正式規劃及執行資料權限） |
| 調整下一次檢查時刻（預設關閉） | PUT daily-focus/{date}/checkpoint（同時需要每日執行控制權限） |
| 安排每日 P 時間表（預設關閉） | PUT time-blocks/{date}（同時需要每日執行控制權限） |
| 修改既有正式目標（預設關閉） | PUT objectives/{id}（需正式規劃；私人自訂欄位另需該權限） |
| 私人自訂欄位 | custom-fields、正式規劃回應中的欄位與答案（同時需要正式規劃權限） |

授權以指定空間及明確允許的 HTTP 方法與資源為界線；未授權自訂欄位時，正式目標、歷史版本及回顧中的欄位集合與答案會從機器憑證回應移除。憑證管理、除專用目標修改、檢查點與 P 批次時間表入口以外的寫入、草稿、私人完整匯出及其他空間資料只由擁有者 Session 存取。助理所需的權限依實際工作選用；例如每日核心目標監控通常使用正式規劃、執行資料與每日執行控制。

憑證代表空間及權限，不代表助理宿主中的個別操作者。若連接器及其憑證可由其他同事共用，應假設他們可能使用相同授權範圍；個人空間及私人日記宜使用獨立、限制使用者的連接器。九宮格目標關聯目前與日記同屬一個讀取權限，授權前須考慮此範圍。

## 呼叫範例

```bash
curl -H "Authorization: Bearer $COMPASS_API_TOKEN" \
  "$COMPASS_BASE_URL/api/v1/spaces/$COMPASS_SPACE_ID/daily-focus/2027-01-04"
```

環境變數由外部助理的部署設定提供。API 認證失敗、權限不足、到期或撤銷回應 401。資料的產品語意及完整 API 資源見 [ARCHITECTURE.md](ARCHITECTURE.md)；介入時機及外部工具責任見 [INTERVENTION_POLICY.md](INTERVENTION_POLICY.md)。

Worker 遠端 MCP 連線設定見 [MCP_INTEGRATION.md](MCP_INTEGRATION.md)。排程與介入執行器使用本文件的憑證與 API 契約。其他寫入能力另行授權及定義操作稽核。

