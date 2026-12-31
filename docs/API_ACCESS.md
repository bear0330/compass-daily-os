# 外部助理的 API 存取

Compass Daily OS 是保存私人目標、執行記錄及每日工作安排的管理系統。外部 AI 助理可透過授權的 HTTP API 取得所需資料，再依獨立的 [介入策略](INTERVENTION_POLICY.md) 提供建議。

## 整體架構

```mermaid
flowchart LR
    U[擁有者登入] --> T[建立空間及共用授權憑證]
    T --> M[Worker 遠端 MCP 入口]
    M -->|Internal HTTP + Bearer| A[Compass HTTP API]
    A --> V[憑證驗證、權限與空間檢查]
    V --> S[共用業務服務]
    S --> D[(私人 SQLite)]
    U -->|撤銷| V
```

Bearer Token 是 HTTP 請求附帶的存取憑證。外部助理保存其憑證，MCP（Model Context Protocol）整合層將工具呼叫轉成已授權的 API 請求。核心網站使用擁有者登入 Session；機器憑證則有獨立生命週期。

## 建立及管理

登入後進入設定 → 外部助理。設定名稱、每個所需空間的獨立權限、個人共用權限及有效期限（預設 60 天，可選 1–90 天或永久有效直到撤銷）。API validDays 為 null 代表永久，回應 expiresAt 為 null。各空間及個人共用權限可各自全選／取消全選；全選所有權限會選取目前全部空間及個人共用的讀寫授權，不改變效期設定。「全部助理權限（含未來新增）」是持續授權模式，每次請求解析當前全部空間與助理權限；既有憑證可直接切換此模式，保留原 Token、效期及個別授權，取消時恢復原個別授權；直接建立全權限的憑證沒有原個別授權。預設採個別授權且未勾選任何權限。建立後只顯示一次完整憑證，將其保存於外部助理的秘密管理機制。憑證以 HTTPS Authorization: Bearer 標頭傳送。資料庫只保存隨機憑證的 SHA-256 雜湊及授權設定；擁有者可隨時撤銷。到期或撤銷後，憑證無法繼續讀取或修改資料。

## 權限範圍

| 權限 | 授權資源（相對於 /api/v1/spaces/{spaceId}/） |
| --- | --- |
| 正式規劃與目標 | objectives、horizon（七年終點，只能讀取）、bottlenecks、plan-versions/{id} |
| 執行資料 | metrics、execution-records（含每日行動狀態與恢復背景）、action-continuations、execution-schedule（同時需正式規劃）、objectives/{id}/achievement |
| 每日執行控制 | daily-focus/{date}、focus-days、checkpoints、resume-points、work-states、time-blocks/{date}、daily-comparison/{date}（同時需執行資料權限） |
| 私人日記 | compasses、daily-entries、daily-entries/{date}、compass-goals（空間筆記、羅盤及改版前日記；不是目前共用日記） |
| 週期回顧 | period-reviews（同時需要正式規劃及執行資料權限） |
| 調整下一次檢查時刻（預設關閉） | PUT daily-focus/{date}/checkpoint（同時需要每日執行控制權限） |
| 安排每日 P 時間表（預設關閉） | PUT time-blocks/{date}（同時需要每日執行控制權限） |
| 修改既有正式目標（預設關閉） | PUT objectives/{id}、PUT bottlenecks（需正式規劃；私人自訂欄位另需該權限） |
| 新增及修改執行記錄（預設關閉） | POST execution-records、PUT execution-records/{id}/changes（需執行資料讀取權限） |
| 新增目標標籤（預設關閉） | POST labels（需正式規劃讀取權限） |
| 私人自訂欄位 | custom-fields、正式規劃回應中的欄位與答案（同時需要正式規劃權限） |

授權以各自授予的空間、共用權限及明確允許的 HTTP 方法與資源為界線；未授權自訂欄位時，正式目標、歷史版本及回顧中的欄位集合與答案會從機器憑證回應移除。憑證管理、除明確授權的執行紀錄、專用目標修改、標籤新增、檢查點、P 批次時間表與每日 PDCA 專用入口以外的寫入、草稿、私人完整匯出及其他空間資料只由擁有者 Session 存取。助理所需的權限依實際工作選用；例如每日核心目標監控通常使用正式規劃、執行資料與每日執行控制。

憑證代表空間及權限，不代表助理宿主中的個別操作者。若連接器及其憑證可由其他同事共用，應假設他們可能使用相同授權範圍；只向確實需要的助理授予個人空間及私人內容；共享宿主應限制使用者。九宮格目標關聯目前與日記同屬一個讀取權限，授權前須考慮此範圍。

### 個人共用資料

個人資源以 /api/v1/personal/ 為前綴；與空間權限分開選取，預設皆未授權。個別授權憑證維持指定範圍；全權限憑證依建立及管理章節自動涵蓋新增空間與能力。

| 共用權限 | 資源與方法 |
| --- | --- |
| 讀取統一時間表 | GET time-plan/{date} |
| 安排統一時間表 | PUT time-plan/{date}；需要讀取統一時間表 |
| 天氣、心情與健康狀態 | GET daily-summary/{date} 的 weather、mood、water、exercise、wishReview（當天是否看過願望清單） |
| 今日目標與自由筆記 | 同上，goal、journal |
| 每日 PDCA | 同上，pdca 與每日 revision |
| 新增及修改每日 PDCA | PUT daily-pdca/{date}；需每日 PDCA 讀取權限 |
| 成功日記 | 同上，success |
| 六時書 | GET awareness-days/{date}，當日記錄與種子名稱 |
| 新增及修改六時書 | POST awareness-days/{date}/notes、PUT awareness-days/{date}/notes/{id}；需六時書讀取權限 |
| 跨空間今日核心目標 | GET daily-focus/{date}，只顯示具每日執行控制授權的空間內容 |

GET authorized-spaces 列出當前授權空間。共用時間表可讀取無空間行程；有來源的行程需要該空間的每日執行控制讀取權限，否則只回傳開始及占用分鐘，不提供 ID、名稱或關聯。寫入有來源的行程另需來源及目的空間的安排每日 P 時間表權限；禁止操作未授權 ID。共用時間表採 expected 快照與原子批次。共用摘要只回傳所授權欄位及其待整理欄位，不回傳歷史來源。完整共用日記、來源快照、整體回顧及私人匯出僅擁有者可讀寫。核心檢查點仍由來源空間的獨立寫入授權管理。舊單空間 MCP 工具保有原範圍，不讀取新共用資料。

PDCA 寫入依 expectedRevision 檢查每日資料版本，只替換指定階段；其他內容及來源快照保留。待整理的每日資料由擁有者先處理。全權限只涵蓋助理明確開放的 API，擁有者登入、憑證管理與完整私人資料入口仍保有原安全邊界。

六時書修改依 expected 快照檢查；刪除記錄、由記錄安排行動與調整種子僅擁有者可操作；助理讀取記錄時可看到所安排行動的日期、名稱與完成狀態。需要讓某個助理看不到六時書時，使用個別授權。

心情筆記屬於擁有者每日紀錄，透過擁有者每日完整資料讀寫；外部助理的狀態與筆記授權維持表列範圍。每日新增目標候選 `goal-choices` 整合正式規劃、草稿移除及完成狀態，供擁有者工作台使用。

## 呼叫範例

```bash
curl -H "Authorization: Bearer $COMPASS_API_TOKEN" \
  "$COMPASS_BASE_URL/api/v1/spaces/$COMPASS_SPACE_ID/daily-focus/2027-01-04"
```

環境變數由外部助理的部署設定提供。API 認證失敗、權限不足、到期或撤銷回應 401。資料的產品語意及完整 API 資源見 [ARCHITECTURE.md](ARCHITECTURE.md)；介入時機及外部工具責任見 [INTERVENTION_POLICY.md](INTERVENTION_POLICY.md)。

Worker 遠端 MCP 連線設定見 [MCP_INTEGRATION.md](MCP_INTEGRATION.md)。排程與介入執行器使用本文件的憑證與 API 契約。其他寫入能力另行授權及定義操作稽核。

執行寫入搭配正式規劃讀取授權時，可透過 `PUT objectives/{id}/daily-action/{date}` 取得或建立指定正式目標的唯一當日待辦。其業務規則見 [EXECUTION_TRACKING.md](EXECUTION_TRACKING.md#4-記錄與目標的關聯)。
