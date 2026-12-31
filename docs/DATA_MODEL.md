# 資料模型

Compass Daily OS 保存個人每日狀態、各領域的目標與行動、量測及回顧。資料設計的核心是讓使用者可以先記錄，再逐步建立關聯；每筆實際成果只保存一次，目標規劃改變後仍可追溯當時的方向與成果。

## 核心關係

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

上圖表達邏輯關係。SQLite 實體表以 [src/infrastructure](../src/infrastructure) 的 migration（資料結構升級）程式為準；repository（資料存取模組）負責查詢、寫入與交易。下方的實體資料表名稱均對應現行程式。目標快照的 JSON 欄位、API 的物件與領域概念不一定各自對應一張 SQL 表。

資料責任依用途劃分：

| 資料 | 唯一主要來源 |
| --- | --- |
| 每日共用文字及狀態（含心情筆記） | personal_daily |
| 空間與九宮格筆記 | daily_entry、compass_entry |
| 六時書 | awareness_note、awareness_theme |
| 正式目標與草稿內容 | objective_state 及規劃版本 |
| 實際執行及量測 | execution_record、metric_log |
| 時間安排 | time_block |
| 核心承諾、檢查與回報 | daily_focus、checkpoint、check_in |
| 回顧文字 | personal_period_review、period_review；統計由原始記錄計算 |

產品層級與使用情境見 [PRODUCT.md](PRODUCT.md)，執行環境與資料存取分層見 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 資料表慣例

- 每張應用程式管理的表以獨立 `id INTEGER PRIMARY KEY AUTOINCREMENT` 作為穩定識別碼。表名為單數，表名及欄位名使用 snake_case（小寫底線分隔）。
- Foreign key（外鍵）欄位採 `<entity>_id`。需要獨立管理的關聯使用具外鍵的關聯表，以 UNIQUE 約束組合避免重複；自然鍵另設唯一約束。
- 結構化快照使用 JSON，內容以 [src/shared](../src/shared) 的契約及應用層驗證維護。JSON 中的參照由服務及 repository 驗證，與 SQLite 外鍵約束的責任不同。
- 業務日期使用 Asia/Taipei 的 YYYY-MM-DD；時間戳記依契約保存，例如業務事件使用 ISO 8601、認證資料使用整數時間。各查詢是否包含結束日以 API 契約為準。
- 參數化 SQL、資料驗證及 SQLite 交易共同維護一致性。重建資料表時維持原 ID、必要索引、外鍵及自增序號。

## 邏輯資料表

以下是每日筆記及羅盤的實體表。欄位、預設值及完整約束以相應 migration 為準。

| 表名 | 用途及重要欄位 |
| --- | --- |
| space | name、選填 source_dimension_id：由某面向展開的管理空間 |
| dimension | space_id、name、position、archived |
| compass | name、space_id：空間的羅盤 |
| compass_item | compass_id、dimension_id、position（1–9 或 null）；每羅盤面向及有效格位唯一 |
| daily_entry | space_id、date（組合唯一）、journal、goal：空間筆記；保留原生活狀態欄位作資料來源 |
| compass_entry | daily_entry_id、compass_item_id、content；同日同格唯一 |
| compass_entry_objective | compass_entry_id、objective_id：羅盤目標關聯 |
| personal_daily | date（唯一）、revision、content（共用欄位 JSON）、conflicts（待整理欄位 JSON） |
| personal_daily_source | personal_daily_id、source_entry_id（唯一）、space_id、space_name、content：原始來源快照 |
| success_entry、pdca_entry | 既有空間成功日記與 PDCA 原始資料；日常共用內容由 personal_daily 維護 |
| schema_migration | version（唯一）、applied_at：記錄已套用的資料升級 |

九宮格顯示名稱取 dimension.name。調整主要面向及格位時保留 compass_item.id 與其筆記、目標及執行引用；新面向首次選入時配置新 ID。面向及羅盤屬同一空間，主要格位的面向須先更換才可封存。規則來源：[CompassDimensionMigration.ts](../src/infrastructure/CompassDimensionMigration.ts)、[CompassDimensionRepository.ts](../src/infrastructure/CompassDimensionRepository.ts)。

## 個人每日資料與遷移

[PersonalDailyRepository.ts](../src/infrastructure/PersonalDailyRepository.ts) 以日期讀取 personal_daily，儲存時檢查 expectedRevision，並在同一交易內保存共用內容與各空間筆記。版本不符時拒絕整批寫入，由工作台取得最新資料、合併後重新儲存（見 [EXECUTION_CONTROL.md](EXECUTION_CONTROL.md#每日文字的合併)）。原始來源透過 personal_daily_source 保留；待整理欄位由擁有者明確選擇及儲存。個人與空間資料的授權語意見 [API_ACCESS.md](API_ACCESS.md)。

資料升級由 [Workspace 建構入口](../src/index.ts) 依序執行，使用 schema_migration 與 SQLite 交易維持重啟安全。維護既有正式資料時，須保留下列不變量：

- 同日相同共用欄位可以合併；不同值保留原快照與來源，標記待整理。
- 時間區塊保留 ID、來源及原有重疊安排；重建 SQLite 自增表須保留已配置 ID 的最高序號（包括已刪除 ID），防止新資料重用歷史 ID。
- 機器憑證依擁有者選定的個別或持續全權限模式解析授權，詳見 [API_ACCESS.md](API_ACCESS.md#建立及管理)。
- 正式資料升級遵循 [部署回復關卡](DEPLOYMENT.md#資料遷移與回復)。

遷移的核心驗證見 [CompassMigrationTest.ts](../tests/CompassMigrationTest.ts)。

## 六時書

awareness_note 保存一個時刻的記錄：business_date 與 minute_of_day（台北時間午夜後分鐘）、善念、煩惱、要做的事及其完成狀態、當日挑選標記、下次做法，以及選填的 execution_record_id。安排的行動以 execution_record 為唯一來源，刪除行動時只解除關聯。awareness_theme 保存使用者自訂的種子與順序，以 archived 封存，使既有記錄的種子 ID 持續有效。每日每類最多挑選三筆，由 [AwarenessPicks.ts](../src/domain/AwarenessPicks.ts) 維護。產品語意見 [AWARENESS.md](AWARENESS.md)。

## 目標規劃資料模型

使用者以日期安排目標，透過正式版本保留每次承諾的內容。Objective（目標）提供長期穩定 ID，Objective State（目標狀態）保存某個草稿或正式版本的內容。Planning Set（規劃集合）表示一組共同升版的時間範圍，集合的規則由 [GOAL_PLANNING.md](GOAL_PLANNING.md) 維護。

```mermaid
erDiagram
    space ||--o{ objective : owns
    space ||--o{ planning_set : owns
    space ||--o| planning_draft : edits
    space ||--o| planning_horizon : aims
    space ||--o{ bottleneck : limits
    space ||--o{ dimension : categorizes
    space ||--o{ label : defines
    planning_set ||--o{ plan_version : publishes
    objective ||--o{ objective_state : identifies
    planning_draft o|--o{ objective_state : stages
    plan_version o|--o{ objective_state : snapshots
```

| 表名 | 用途及重要欄位 |
| --- | --- |
| objective | space_id、穩定目標 ID；目標內容由 objective_state 保存 |
| planning_set | space_id、set_key（組合唯一）：規劃集合識別 |
| plan_version | planning_set_id、version、created_at；集合內版本號唯一 |
| planning_draft | space_id（唯一）、revision、active：空間完整工作稿 |
| objective_state | objective_id、plan_version_id 或 planning_draft_id（二者擇一）、payload（目標內容 JSON） |
| planning_horizon | space_id（唯一）、end_date、year_vision、week_vision、updated_at：固定的七年終點；終點目標的期間為空，只由此表保存終點日 |
| bottleneck | space_id、scale（月或週）、start_date（三者組合唯一）、content、evidence、next_action、change（與前一個瓶頸的關係）、updated_at |
| dimension、label | 空間的分類定義；label 額外保存 color |

objective_state.payload 保存目標標題、說明、父目標 ID、面向 ID、日期尺度、期間、期限、標籤 ID、順序、執行頻率、達成條件，以及快照顯示值（面向名稱、父目標標題、標籤名稱及顏色等）。這些 JSON 鍵的精確結構由 [PlanningContracts.ts](../src/shared/PlanningContracts.ts) 與 [ExecutionContracts.ts](../src/shared/ExecutionContracts.ts) 定義。自訂欄位套用及答案由下方自訂欄位資料模型保存。

### 一致性與保存

```mermaid
flowchart LR
    D[完整空間草稿及 revision] --> V[驗證目標及同空間參照]
    V --> C[按時間集合比較變更]
    C --> P[同一交易建立有變更集合的新版本]
    P --> R[更新 revision 並清理草稿]
    R --> S[各集合最大版本組成現行正式規劃]
```

[PlanningService.ts](../src/application/PlanningService.ts)、[PlanningRepository.ts](../src/infrastructure/PlanningRepository.ts) 及 [PlanningCalendar.ts](../src/domain/PlanningCalendar.ts) 負責驗證、分組及保存。

- 草稿以空間為單位保存完整目標集合；revision 檢查防止多視窗或助理覆蓋其他變更。七年終點與週期回顧以編輯開始時的內容（expected）檢查。內容已變更時 API 回傳 409，由[目標規劃的同時編輯規則](GOAL_PLANNING.md#同時編輯)處理。
- 目標父子關係及分類須符合空間邊界，父子關係維持無循環。應用層驗證 JSON 參照、日期、指標及目標 ID。
- 正式發行比較新舊集合內容與自訂欄位，為有變更的集合建立完整快照；跨集合移動及清空集合在同一交易完成。各集合以最大 version 取得最新版本。
- 歷史快照保留當時的顯示值與規則。還原歷史版本建立新草稿，正式儲存才產生新版本。原始執行事件持續引用穩定目標 ID。

## 初始化

首次建立資料結構時，migration 及 seed（初始化通用預設資料）建立可立即使用的空間、面向及九宮格。[Seed.ts](../src/infrastructure/Seed.ts) 定義羅盤初始範本，[WorkAssessmentSeed.ts](../src/infrastructure/WorkAssessmentSeed.ts) 定義工作必要性評估初始集合。使用者可自行調整設定；版本化初始化維持重啟安全與使用者資料。實際操作見 [PRODUCT.md](PRODUCT.md)。

## 執行記錄資料模型

執行記錄代表實際事件或待辦，與規劃快照有獨立生命週期。Metric（指標）定義量測名稱及單位，Metric Log（量測紀錄）保存執行事件上的實測值；達成條件與頻率保存在 objective_state.payload，由評估服務使用其規則計算。

```mermaid
erDiagram
    space ||--o{ execution_record : owns
    space ||--o{ metric : owns
    execution_record ||--o{ execution_objective : links
    objective ||--o{ execution_objective : links
    execution_record ||--o{ execution_label : classifies
    label ||--o{ execution_label : classifies
    execution_record ||--o{ metric_log : measures
    metric ||--o{ metric_log : defines
    compass_entry ||--o{ compass_execution : references
    execution_record ||--o{ compass_execution : references
```

| 表名 | 用途及重要欄位 |
| --- | --- |
| execution_record | space_id、business_date、title、content、completion、checklist、選填 daily_objective_id（由行動升成的正式日目標）、direct_objective_id（當日預設行動的正式目標）、human_effort_minutes、created_at、updated_at |
| execution_objective | execution_record_id、objective_id；組合唯一 |
| execution_label | execution_record_id、label_id；組合唯一，標籤與記錄屬於同一空間 |
| metric | space_id、name、unit |
| metric_log | execution_record_id、metric_id、value；日期沿用執行記錄 |
| compass_execution | compass_entry_id、execution_record_id；組合唯一 |

### 版本與資料一致性

實際事件可有多個目標關聯與量測，並可在九宮格引用同一事件。保存及修改使用交易；解除關聯與刪除實際事件各有獨立語意。日期、完成、量測、頻率、統計期間及去重規則見 [EXECUTION_TRACKING.md](EXECUTION_TRACKING.md)。規劃版本保存達成條件，實際事件修正後由共用評估服務重新計算。

實體來源：[ExecutionMigration.ts](../src/infrastructure/ExecutionMigration.ts)、[ChecklistMigration.ts](../src/infrastructure/ChecklistMigration.ts)、[ExecutionLabelMigration.ts](../src/infrastructure/ExecutionLabelMigration.ts)、[ExecutionRepository.ts](../src/infrastructure/ExecutionRepository.ts)。評估語意由 [AchievementEvaluator.ts](../src/domain/AchievementEvaluator.ts) 及共享契約維護。

預設行動的 `direct_objective_id` 以 space_id、business_date、direct_objective_id 唯一索引維持每目標每日一筆，並保存 execution_objective 關聯。原 daily_objective_id 獨立保存行動升成的正式日目標。新增欄位與索引保留既有 ID 及內容；操作語意見 [EXECUTION_TRACKING.md](EXECUTION_TRACKING.md#4-記錄與目標的關聯)。

## 執行控制資料模型

每日核心安排（Focus）記錄當日最重要的成果承諾與資源預算；Checkpoint（檢查點）是下一次檢視工作的時間；Check-in（回報）保存進度判斷及其實際執行事件。工作恢復及跨日延續則保存重新投入工作所需的背景。

```mermaid
erDiagram
    space ||--o{ daily_focus : owns
    objective ||--o{ daily_focus : focuses
    objective_state ||--o{ daily_focus : based_on
    daily_focus ||--o{ checkpoint : schedules
    daily_focus ||--o{ check_in : receives
    checkpoint o|--o{ check_in : answered_by
    execution_record ||--o| check_in : describes
    objective ||--o{ resume_point : resumes
    objective ||--o{ objective_work_state : tracks
    execution_record ||--o{ execution_work_state : tracks
    execution_record ||--o{ action_continuation : continues
```

| 表名 | 用途及重要欄位 |
| --- | --- |
| daily_focus | space_id、business_date、objective_id、objective_state_id、outcome、minimum_outcome、work_estimate_minutes、budget_minutes、next_action、reason、on_bottleneck（是否處理瓶頸，空值為未標記）、active、created_at |
| checkpoint | daily_focus_id、due_at、status、created_at、reason、replaces_checkpoint_id、assistant_token_id |
| check_in | daily_focus_id、execution_record_id（唯一）、選填 checkpoint_id、blocker、next_action、forecast、next_checkpoint_at |
| resume_point | objective_id、content、blocker、next_action、reference、reason、resume_at、created_at、resumed_at |
| objective_work_state | objective_id、status、note、created_at；最新狀態由 ID 取得 |
| execution_work_state | execution_record_id、status、note、next_action、reference、created_at；最新狀態由 ID 取得 |
| action_continuation | space_id、source_date、target_date、source_kind、source_id、execution_record_id；來源及目標日期組合唯一 |

每天跨空間只維持一筆現行核心承諾；更換或取消核心、檢查點及回報保存依 [EXECUTION_CONTROL.md](EXECUTION_CONTROL.md) 的業務語意。新檢查點保留原被替換 ID 與調整來源，回報的實際成果與工時由 execution_record 保存。檢查點狀態及回報的跨表變更在交易內完成。恢復及行動延續保留原有背景及來源，新的每日行動有獨立 ID。

實體來源：[FocusRepository.ts](../src/infrastructure/FocusRepository.ts)、[CheckpointMigration.ts](../src/infrastructure/CheckpointMigration.ts)、[ActionContinuationMigration.ts](../src/infrastructure/ActionContinuationMigration.ts)。介入策略的決策責任見 [INTERVENTION_POLICY.md](INTERVENTION_POLICY.md)。

## 自訂欄位資料模型

自訂欄位集合保存可重複使用的問題及輸入欄位。套用（Assignment）表示將一組定義用於某個空間、目標狀態或規劃集合，答案隨該位置保存。正式版本保存當時的定義及答案。

```mermaid
erDiagram
    custom_field_set ||--o{ custom_field : defines
    custom_field_set ||--o{ custom_field_assignment : applies
    custom_field_assignment ||--o{ custom_field_value : contains
    custom_field ||--o{ custom_field_value : identifies
    space o|--o{ custom_field_assignment : space_scope
    objective_state o|--o{ custom_field_assignment : objective_scope
    planning_draft o|--o{ custom_field_assignment : draft_scope
    plan_version o|--o{ custom_field_assignment : version_scope
```

| 表名 | 用途及重要欄位 |
| --- | --- |
| custom_field_set | name、description、archived |
| custom_field | custom_field_set_id、title、description、type、options（JSON）、position、archived |
| custom_field_assignment | custom_field_set_id、space_id / objective_state_id / plan_version_id / planning_draft_id（四者擇一）、set_key（草稿集合識別）、definition（定義快照 JSON） |
| custom_field_value | custom_field_assignment_id、custom_field_id、value（型別化 JSON）；組合唯一 |

草稿集合的套用透過 planning_draft_id 與 set_key 區分。目標層套用屬於 objective_state，正式規劃集合層屬於 plan_version。快照保存欄位 ID、型別與選項，空白及答案語意由 [CUSTOM_FIELDS.md](CUSTOM_FIELDS.md) 與 [CustomFieldContracts.ts](../src/shared/CustomFieldContracts.ts) 維護。實體來源：[CustomFieldMigration.ts](../src/infrastructure/CustomFieldMigration.ts)、[CustomFieldRepository.ts](../src/infrastructure/CustomFieldRepository.ts)。

## 週期回顧與機器憑證

| 表名 | 用途及重要欄位 |
| --- | --- |
| period_review | space_id、period、start_date、end_date、reflection、improvement、updated_at；空間、週期及起日唯一 |
| personal_period_review | period、start_date、end_date、reflection、improvement、updated_at；週期及起日唯一 |
| access_token | name、digest（唯一）、grants、personal_scopes、created_at、expires_at、revoked_at；space_id、scopes 為已存在的資料關聯及舊憑證所需欄位 |

回顧保存使用者文字，摘要依 [PERIOD_REVIEW.md](PERIOD_REVIEW.md) 從原始資料計算。機器憑證保存雜湊及授權 JSON；永久有效在資料庫以空的 expires_at 表示，API 轉換為 null。grants 的 JSON 陣列保存個別空間授權；全權限模式保存含 fullAccess 與原 grants 的 JSON 物件，personal_scopes 保留個別共用授權。既有 grants 為 null 的憑證依原空間範圍解讀。授權模式切換維持 digest、效期及撤銷欄位不變；若回退至不支援全權限物件的舊程式版本，依部署回復流程先備份並將所有 fullAccess JSON 物件還原成內部 grants 陣列（包含已撤銷及到期憑證），保留 digest、personal_scopes、效期及撤銷狀態。權限語意及撤銷見 [API_ACCESS.md](API_ACCESS.md)，實體來源為 [AccessRepository.ts](../src/infrastructure/AccessRepository.ts)。

帳號認證表 user、session、account、verification、rate_limit 由 [AuthSchema.ts](../src/infrastructure/AuthSchema.ts) 與 Better Auth 管理，安全邊界見 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 每日時間配置

```mermaid
erDiagram
    space o|--o{ time_block : source
    objective o|--o{ time_block : planned_goal
    execution_record o|--o{ time_block : planned_action
```

time_block 保存 business_date、title、start_minute、duration_minutes 及選填 space_id、objective_id、execution_id。無空間行程為個人自由安排，目標與執行引用均為空；有關聯的行程須符合來源空間。兩項關聯採外鍵 ON DELETE SET NULL，保留行程時間及文字。

共用時間表的批次儲存以 expected 快照驗證並原子更新；授權及不透明 busy 區間見 [API_ACCESS.md](API_ACCESS.md)，時間粒度及 P/D 對照語意見 [DAILY_TIME_PLAN.md](DAILY_TIME_PLAN.md)。實體來源：[PersonalTimeBlockMigration.ts](../src/infrastructure/PersonalTimeBlockMigration.ts)、[TimeBlockRepository.ts](../src/infrastructure/TimeBlockRepository.ts)。

