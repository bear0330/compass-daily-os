# 資料模型

Compass Daily OS 的資料庫保存日記、九宮格、目標、指標、執行及回顧。資料可先獨立建立，再依實際需求關聯，使日常使用保持簡單。

## 核心關係

資料以個人日期與管理空間兩個層級組織。個人共用日記、統一時間表及整體回顧有各自的資料來源；空間保存目標、羅盤及實際執行。目標 ID 表示長期存在的目標，規劃版本保存當時的目標內容。執行事件與量測以穩定 ID 引用目標，讓規劃更新後仍能查閱歷史成果。

```mermaid
flowchart TD
    P[個人工作日] --> PD[personal_daily：共用每日資料]
    P --> TB[time_block：統一時間表]
    P --> PR[personal_period_review：整體回顧]
    S[space：管理空間] --> D[dimension：面向]
    D --> CI[compass_item：羅盤面向與格位]
    S --> DE[daily_entry：空間筆記]
    DE --> CE[compass_entry：各格記錄]
    CI --> CE
    S --> O[objective：穩定目標 ID]
    O --> OS[objective_state：規劃快照]
    S --> ER[execution_record：行動與事實]
    ER --> ML[metric_log：實測值]
    ER -->|execution_objective| O
    ER -->|compass_execution| CE
    TB -. 可選來源 .-> O
    TB -. 可選來源 .-> ER
```

圖為邏輯關係總覽，精確外鍵、索引及欄位由 [src/infrastructure](../src/infrastructure) 的 migration 與 repository 維護。規劃及執行的完整關係見下方各資料模型。

## 資料表慣例

每筆資料使用穩定整數 ID（識別碼），便於跨時間、版本及資料關聯。採單數 snake_case（小寫、底線分隔）表名及欄位名。

- 每張應用程式管理的表（包含關聯表及 migration 紀錄表）都有自己的 `id INTEGER PRIMARY KEY AUTOINCREMENT`。
- 表名與欄位名稱使用 snake_case；表名為單數，例如 `daily_entry`、`metric_log`。
- Foreign key（外鍵）欄位採 `<entity>_id`，例如 objective_id，建立參照完整性及查詢索引。
- 關聯表使用獨立 ID，另以 UNIQUE 約束組合避免重複關聯；自然鍵同樣作為唯一約束，而非主鍵。
- 日期為 Asia/Taipei 業務日期（YYYY-MM-DD）；時間戳記採 UTC ISO 8601。各查詢的日期範圍與是否包含結束日依實際 API 契約，週期回顧的邊界見 [PERIOD_REVIEW.md](PERIOD_REVIEW.md)。
- 使用參數化 SQL、明確資料驗證、交易及 migration。Migration 是依版本演進資料結構與資料的可重複執行流程。

## 邏輯資料表

下表說明用途及重要欄位，正式 schema migration 是實體欄位、約束及索引的唯一實作來源。

| 表名 | 主要用途及欄位 |
| --- | --- |
| compass | space_id、羅盤名稱、排序、封存狀態 |
| compass_item | compass_id、dimension_id、選填 position（1–9 為主要面向，null 為未選入）；每羅盤面向及有效格位唯一 |
| personal_daily | 日期唯一、revision、共用每日欄位 JSON、待整理欄位 JSON |
| personal_daily_source | personal_daily_id、原 daily_entry ID（唯一）、原空間 ID 與名稱、原共用欄位快照 |
| daily_entry | space_id、日期（空間內唯一）、空間日記與目標；保留改版前生活狀態欄位作為歷史資料 |
| compass_entry | daily_entry_id、compass_item_id、文字 |
| success_entry | 改版前的空間成功事項與點數，原值保留；當日共用成功事項由 personal_daily 保存 |
| pdca_entry | 改版前的空間 PDCA 原值；當日共用四階段由 personal_daily 保存 |
| action_item | 選填 daily_entry_id、計畫中的自由行動、狀態；實際執行事件依執行記錄模型保存 |
| period_review | space_id、週期類型、開始日、結束日、檢討文字 |
| daily_entry_objective | daily_entry_id、objective_id |
| compass_entry_objective | compass_entry_id、objective_id |
| setting | 設定鍵（唯一）、值 |
| schema_migration | migration 版本（唯一）、套用時間 |

每張表皆遵循前述獨立自增 ID 規則。關聯依使用情境逐步建立，避免空目標或空指標造成假資料。新增關聯種類時採具外鍵的明確關聯表，維持參照完整性。刪除關聯只解除關係；有歷史引用的羅盤項目、目標及指標採封存，保留資料。

## 個人每日資料與遷移

`personal_daily` 以日期唯一識別共用每日資料。儲存時比對 expectedRevision，可在同一交易內提交各空間的新筆記及羅盤文字；衝突拒絕整批寫入。`daily_entry` 保存空間筆記及各格記錄；`personal_daily_source` 保存原始來源與快照。助理依獨立授權讀取共用或空間資料，見 [API_ACCESS.md](API_ACCESS.md)。

資料升級（migration）按版本與交易執行，由 `schema_migration` 記錄，確保重啟安全。遷移既有正式資料須維持以下不變量：

- 同日共用欄位的相同值可合併；不同值保留來源及快照，標記待整理，由擁有者明確選擇並儲存。
- 時間區塊保留 ID、來源及原有重疊安排。重建 SQLite 自增表須保留已配置 ID 的最高序號（包括已刪除 ID），防止歷史引用指向新資料。
- 既有憑證的有效授權範圍保持不變；新權限由擁有者授予。
- 資料升級與正式版本切換遵循 [部署回復關卡](DEPLOYMENT.md#資料遷移與回復)。

實際遷移順序由 [Workspace 建構入口](../src/index.ts) 維護；核心遷移測試見 [CompassMigrationTest.ts](../tests/CompassMigrationTest.ts)。

## 目標規劃資料模型

產品行為、時間集合的邊界與升版時機由 [GOAL_PLANNING.md](GOAL_PLANNING.md) 維護。此處定義邏輯資料結構，精確欄位、索引及約束由 migration 程式維護。

```mermaid
erDiagram
  space ||--o{ dimension : owns
  dimension o|--o{ space : expands
  space ||--o{ objective : owns
  space ||--o{ planning_set : owns
  space ||--o| planning_draft : edits
  planning_set ||--o{ plan_version : publishes
  planning_set ||--o{ objective_state : allocates
  objective ||--o{ objective_state : identifies
  objective o|--o{ objective_state : parent
  dimension o|--o{ objective_state : categorizes
  planning_draft o|--o{ objective_state : stages
  plan_version o|--o{ objective_state : snapshots
```

| 表名 | 用途及主要欄位 |
| --- | --- |
| space | 名稱、排序、選填 source_dimension_id、封存狀態 |
| dimension | space_id、名稱、排序、封存狀態 |
| objective | space_id、穩定的目標識別碼及建立時間；可由各版內容追溯生命週期 |
| planning_set | space_id、時間尺度、範圍識別鍵、latest_version_id；空間內尺度及範圍組合唯一 |
| planning_draft | space_id（唯一）、基準版本資訊、修改時間 |
| plan_version | planning_set_id、version_number、正式儲存時間；集合內版本號唯一 |
| objective_state | objective_id、planning_set_id、選填 plan_version_id 或 planning_draft_id、標題、說明、選填 dimension_id、選填 parent_objective_id、配置類型、選填期間起迄、選填 deadline_date、deadline_at、deadline_kind、排序、選填文字達成條件；正式快照同時保存顯示所需的面向及父目標當時資訊 |
| draft_plan_set | planning_draft_id、planning_set_id、選填 base_version_id；記錄草稿涉及的集合與起始正式版本 |
| label | space_id、名稱、顏色、排序、封存狀態 |
| objective_state_label | objective_state_id、label_id；組合唯一，正式快照保存當時名稱與顏色 |

上述各表均遵循[資料表慣例](#資料表慣例)。Objective 提供不隨安排變更的獨立 ID；Objective State 保存可修改的草稿狀態或不可變的正式版本內容。每筆狀態只能隸屬草稿或正式版本其中之一。正式規劃由各集合最新正式版本組成，草稿對受影響集合提供完整替代狀態；兩者共用相同資料結構與讀取服務。Draft Plan Set 即使集合被清空也保留其變更範圍。

### 一致性與保存

- 面向、目標、規劃集合與版本均受其空間約束；空間來源面向可跨空間，且展開關係無循環。目標面向及父目標屬同一空間，父子關係無循環。
- 同一目標在同一空間的有效正式規劃中最多有一個配置；草稿也遵守此規則。跨集合移動同時更新來源及目的集合。建立新目標時即分配穩定 ID。
- 草稿保存及正式儲存均為交易。正式儲存檢查各受影響集合的基準版本仍為最新版本，避免多視窗覆蓋；所有變更集合的完整快照、版本號及最新版本指標一併提交，成功後清理已提交草稿。
- 正式版本內容不可修改；還原舊版是以該版內容建立新草稿，若目標在其他集合已有配置，同步處理相關集合並提示使用者。歷史快照保留參照顯示值；目前名稱變更不修改歷史。
- 規劃集合的時間尺度使用領域列舉及規範化範圍鍵；日期使用前述資料表慣例。對年度集合，範圍代表整個跨年度集合；其餘時間尺度依產品規格定義。
- 同一 Durable Object 內的 SQLite 交易負責所有空間與版本一致性。以空間、集合、版本、目標 ID 和日期建立適當查詢索引。

標籤定義與目標狀態分開保存；標籤關聯隨草稿與正式快照複製，歷史快照保留顯示值。期限按業務日期及可選 UTC 時刻保存，配置期間和期限各自驗證，允許跨日工作。自訂欄位資料見[自訂欄位資料模型](#自訂欄位資料模型)。

## 初始化

首次建立私人工作環境時，以交易建立資料結構並套用一次性通用 seed（初始化預設資料）。空間及面向依 [GOAL_PLANNING.md](GOAL_PLANNING.md#2-空間與面向)，主要面向及九宮格位置依 [PRODUCT.md](PRODUCT.md#九宮格初始範本)。標籤初始值依 [GOAL_PLANNING.md](GOAL_PLANNING.md#期限與標籤管理)。通用初始值由 [Seed.ts](../src/infrastructure/Seed.ts)、各資料遷移及 [WorkAssessmentSeed.ts](../src/infrastructure/WorkAssessmentSeed.ts) 定義，UI 從資料庫讀取設定。

使用唯一 migration/seed 版本保證重複啟動安全；使用者重新命名、調整格位及封存的設定必須持續保留。目標、正式版本、草稿、指標、日記、執行紀錄和回顧從空集合開始。正式資料從私人工作空間建立。

## 執行記錄資料模型

使用情境及計算語意以 [EXECUTION_TRACKING.md](EXECUTION_TRACKING.md) 為準。本節定義支援自由記錄、執行頻率、可選量測及版本化達成條件的邏輯結構。

```mermaid
erDiagram
  space ||--o{ execution_record : owns
  space ||--o{ metric : owns
  objective_state ||--o| execution_schedule : schedules
  objective_state ||--o{ target : evaluates
  metric o|--o{ target : source
  execution_record ||--o{ execution_objective : links
  objective ||--o{ execution_objective : links
  execution_record ||--o{ metric_log : measures
  metric ||--o{ metric_log : defines
  compass_entry ||--o{ compass_execution : references
  execution_record ||--o{ compass_execution : references
  daily_entry o|--o{ execution_record : groups
```

| 表名 | 用途及主要欄位 |
| --- | --- |
| execution_schedule | objective_state_id（唯一）、重複規則、適用起迄日期、選填星期及指定日期設定；隨所屬規劃狀態保存 |
| target | objective_state_id、選填 metric_id、來源類型、評估期間類型及選填日期範圍、彙總方法、比較方式、選填目標值或範圍；隨所屬規劃狀態保存 |
| execution_record | space_id、實際日期、標題、內容、完成狀態、checklist（待辦標記）、daily_objective_id（選填正式日目標）、human_effort_minutes（選填實際人類投入）、記錄與更新時間；精確欄位見 migration |
| execution_objective | execution_record_id、objective_id；組合唯一 |
| metric | space_id、名稱、量測單位、有效狀態 |
| metric_log | execution_record_id、metric_id、數值、選填說明；每個實測值獨立 ID，日期沿用來源執行記錄 |
| compass_execution | compass_entry_id、execution_record_id；組合唯一，同一執行事件可在不同視圖引用 |

全部表遵循[資料表慣例](#資料表慣例)。自由記錄可沒有目標或實測值；完成及事件計數可使用直接目標關聯；量化評估透過共用 metric_log 取得數值。目標與指標的量測關聯由 target 定義，作為同一份維護來源。單位語意改變時建立新指標，保留原指標實測值的解讀方式。

### 版本與資料一致性

- execution_schedule 及 target 隸屬 objective_state，草稿可編輯，正式快照不可變。正式發行與跨集合移動使用[目標規劃資料模型](#目標規劃資料模型)定義的交易，保存相應設定。
- execution_record、execution_objective 與 metric_log 獨立於規劃版本；以穩定目標與指標 ID 關聯。所有關聯及量測須符合空間邊界；選填日記關聯須符合空間及業務日期。
- 執行與實測值的保存及修改使用交易；同一筆實際事件在九宮格、工作台及目標頁共享 ID。純思考與目標關聯可使用 compass_entry_objective，實際執行則透過 compass_execution，兩者語意分離。
- 評估以正式版本的 target、execution_schedule 及實際資料計算；彙總服務集中處理期間、去重、單位、缺少資料與比較規則。正式規劃快照保存規則及指標顯示資訊。規劃升版獨立於執行資料變更。
- 指標來源以同空間的 metric_log ID 去重，直接事件來源以 execution_record ID 去重；有效記錄與期間依產品規格篩選。計算結果為衍生資料，原始資料及正式條件為唯一來源。
- 以 space_id、日期、objective_id、metric_id 及關聯組合建立查詢索引；外部來源識別及轉換版本在後續整合專項確立。

資料存取分層及 API 見 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 執行控制資料模型

產品行為由 [EXECUTION_CONTROL.md](EXECUTION_CONTROL.md) 維護。此模型將當日資源分配與規劃快照、實際事件分離，使用穩定目標 ID 保持關聯。

```mermaid
erDiagram
  space ||--o{ daily_focus : owns
  objective ||--o{ daily_focus : focuses
  objective_state ||--o{ daily_focus : based_on
  daily_focus ||--o{ checkpoint : schedules
  daily_focus ||--o{ check_in : receives
  checkpoint o|--o| check_in : answered_by
  execution_record ||--o| check_in : describes
  objective ||--o{ resume_point : resumes
  daily_focus o|--o{ resume_point : context
```

| 表名 | 用途及主要欄位 |
| --- | --- |
| daily_focus | space_id、business_date、objective_id、objective_state_id（承諾當時的正式狀態）、預期成果、選填最低成果與下一步、選填 budget_minutes、minimum_outcome、work_estimate_minutes、狀態、建立與更新時間、選填變更原因及前次安排 ID |
| checkpoint | daily_focus_id、due_at、狀態、建立時間、選填完成或取消時間 |
| check_in | daily_focus_id、選填 checkpoint_id、execution_record_id（唯一）、卡點、下一步、可行性、選填完成比例；實際成果與時間由 execution_record 保存 |
| resume_point | objective_id、選填 daily_focus_id、目前狀態、卡點、下一個動作、選填背景參照、等待原因、預計恢復時間、建立時間、選填恢復時間 |

各表遵循[資料表慣例](#資料表慣例)。新操作跨空間每日期最多一筆現行核心安排；舊資料多筆現行承諾由擁有者明確整理；更換核心或修改承諾時保留先前安排與變更理由，原安排的檢查點及回報仍可查詢。單純記錄實際進度不建立正式規劃版本。目標期限與標籤隨 objective_state 版本保存。

檢查時刻採 UTC 時戳並依業務時區顯示；每筆檢查點具有穩定 ID 和待回報、已回報或取消狀態，逾期由時刻及狀態推導。更新下一次檢查時保留歷史，已取消或已回報的檢查點不重複觸發。完成回報、更新檢查點、建立下一次檢查及實際事件保存採同一交易。助理可查詢現行安排、已到期檢查點及其回報。時間預算以分鐘保存；execution_record 增加選填 human_effort_minutes（實際人類投入），可後續擴充獨立計時資料，避免與量測數值及經過時間混淆。

同一目標可跨日重複安排；每日核心、回報、恢復點及執行事件均受空間邊界約束。恢復點以穩定目標 ID 查詢，保留原工作背景。實際工作狀態可由執行記錄及最近恢復／狀態事件取得，避免改寫正式規劃快照。介入策略端的儲存責任見 [INTERVENTION_POLICY.md](INTERVENTION_POLICY.md)。

## 自訂欄位資料模型

產品語意由 [CUSTOM_FIELDS.md](CUSTOM_FIELDS.md) 維護。欄位定義可重用，套用及答案屬各個位置。

```mermaid
erDiagram
  custom_field_set ||--o{ custom_field : defines
  custom_field_set ||--o{ custom_field_assignment : applies
  custom_field_assignment ||--o{ custom_field_value : contains
  custom_field ||--o{ custom_field_value : identifies
  space o|--o{ custom_field_assignment : space_scope
  objective_state o|--o{ custom_field_assignment : objective_scope
  draft_plan_set o|--o{ custom_field_assignment : draft_scope
  plan_version o|--o{ custom_field_assignment : version_scope
```

| 表名 | 用途及主要欄位 |
| --- | --- |
| custom_field_set | 名稱、說明、排序、封存狀態；私人帳號內共享 |
| custom_field | custom_field_set_id、標題、說明、型別、選項、排序、封存狀態 |
| custom_field_assignment | custom_field_set_id、四種選填位置外鍵（space_id、objective_state_id、draft_plan_set_id、plan_version_id）、集合名稱及欄位定義快照 |
| custom_field_value | custom_field_assignment_id、custom_field_id、型別化值；組合唯一 |

每筆套用只選一個位置，使用明確外鍵與唯一約束維持完整性；規劃草稿的位置為 draft_plan_set，正式集合的位置為 plan_version，個別目標的位置為 objective_state。集合名稱及欄位定義快照可採結構化 JSON，保存所有欄位 ID、型別、選項及順序，包含尚未填寫者。欄位答案以型別化值驗證，空白保持 null 或無答案列。歷史欄位 ID 透過封存保留。正式儲存時將套用、定義快照及答案一併複製並凍結；舊版還原沿用所選版本內容。空間層級的套用獨立保存，更新定義時以穩定 ID 處理相容答案。套用集合到規劃或目標須驗證空間權限及版本一致性。

## 週期回顧與機器憑證

| 表名 | 主要欄位與責任 |
| --- | --- |
| period_review | space_id、period、start_date、end_date、reflection、improvement、updated_at；空間、週期與起日唯一 |
| personal_period_review | period、start_date、end_date、reflection、improvement、updated_at；週期與起日唯一 |
| access_token | name、digest（唯一 SHA-256 雜湊）、grants（空間 ID 與權限集合）、personal_scopes、created_at、expires_at、revoked_at；舊 space_id/scopes 供遷移前憑證與歷史關聯 |

回顧的文字獨立儲存，摘要依 [PERIOD_REVIEW.md](PERIOD_REVIEW.md) 計算。機器憑證的權限與有效性規則見 [API_ACCESS.md](API_ACCESS.md)。各表使用獨立自動遞增 ID；匯出規格見 [PERIOD_REVIEW.md](PERIOD_REVIEW.md)。

工作狀態表 `objective_work_state` 保存 objective_id、status、note、created_at，以每次狀態變更的獨立自動遞增 ID 保留歷史。現行狀態取同一目標最新一筆；業務語意見 [EXECUTION_CONTROL.md](EXECUTION_CONTROL.md#6-中斷平行工作與恢復)。

## 每日時間配置

`time_block` 具有獨立自動遞增 ID，包含選填 space_id、business_date、title、start_minute、duration_minutes、選填 objective_id 與 execution_id，並依空間、日期、開始分鐘及全日日期建立索引。無空間行程不得關聯目標或執行記錄；有關聯時必須屬同一來源空間。兩項選填關聯採外鍵 ON DELETE SET NULL，保留行程文字與時間。產品操作及時間語意見 [DAILY_TIME_PLAN.md](DAILY_TIME_PLAN.md)。

每日行動的狀態歷史由 `execution_work_state` 保存 execution_record_id、status、note、next_action、reference、created_at；最新 ID 為現行狀態。`action_continuation` 保存 space_id、source_date、target_date、source_kind、source_id、execution_record_id，空間、來源與目標日期組合唯一，指向今日的執行記錄。兩表均具獨立自動遞增 ID。跨日操作語意見 [EXECUTION_CONTROL.md](EXECUTION_CONTROL.md#6-中斷平行工作與恢復)。

`checkpoint` 同時保存安排原因 `reason`、被替換的 `replaces_checkpoint_id` 及執行調整的 `assistant_token_id`（擁有者為 null）。調整以交易取消原待檢查列並新增新列，既有 ID 與歷史保留，不新增 check_in 或 execution_record。來源憑證名稱從 access_token 取得。

九宮格的顯示名稱來自 `dimension.name`，`compass_item` 僅保存羅盤、面向與位置的關聯。更換主要面向保留原 `compass_item.id` 與其日記、目標和執行引用；新面向初次選入時分配新關聯 ID。面向及羅盤同空間，已選入的面向須先更換才能封存。
