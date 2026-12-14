# 資料模型

Compass Daily OS 的資料庫保存日記、九宮格、目標、指標、執行及回顧。資料可先獨立建立，再依實際需求關聯，使日常使用保持簡單。

## 核心關係

```mermaid
erDiagram
  space ||--o{ compass : owns
  space ||--o{ daily_entry : owns
  compass ||--o{ compass_item : contains
  compass_item ||--o{ compass_entry : categorizes
  daily_entry ||--o{ compass_entry : contains
  daily_entry ||--o{ success_entry : contains
  daily_entry ||--o{ pdca_entry : contains
  daily_entry o|--o{ action_item : groups
  daily_entry ||--o{ daily_entry_objective : links
  objective ||--o{ daily_entry_objective : links
  compass_entry ||--o{ compass_entry_objective : links
  objective ||--o{ compass_entry_objective : links
```

上圖聚焦每日記錄；目標規劃及執行彙總分別見[目標規劃資料模型](#目標規劃資料模型)與[執行記錄資料模型](#執行記錄資料模型)。

## 資料表慣例

採用類似 Django model 的獨立整數 ID 設計，並明確指定本專案的單數 snake_case 表名。

- 每張應用程式管理的表（包含關聯表及 migration 紀錄表）都有自己的 `id INTEGER PRIMARY KEY AUTOINCREMENT`。
- 表名與欄位名稱使用 snake_case；表名為單數，例如 `daily_entry`、`metric_log`。
- Foreign key（外鍵）欄位採 <entity>_id，例如 objective_id，建立參照完整性及查詢索引。
- 關聯表使用獨立 ID，另以 UNIQUE 約束組合避免重複關聯；自然鍵同樣作為唯一約束，而非主鍵。
- 日期為業務時區的 YYYY-MM-DD；時間戳記採 UTC ISO 8601。週期使用明確開始日與不含結束日的區間。
- 使用參數化 SQL、明確資料驗證、交易及 migration。Migration 是依版本演進資料結構與資料的可重複執行流程。

## 邏輯資料表

下表說明用途及重要欄位，正式 schema migration 是實體欄位、約束及索引的唯一實作來源。

| 表名 | 主要用途及欄位 |
| --- | --- |
| compass | space_id、羅盤名稱、排序、封存狀態 |
| compass_item | compass_id、標籤、格位、排序、封存狀態 |
| daily_entry | space_id、日期（空間內唯一）、日記文字、天氣、心情、飲水及運動狀態 |
| compass_entry | daily_entry_id、compass_item_id、文字 |
| success_entry | daily_entry_id、成功事項、選填點數 |
| pdca_entry | daily_entry_id、P/D/C/A 階段、內容、選填 ERRC |
| action_item | 選填 daily_entry_id、計畫中的自由行動、狀態；實際執行事件依執行記錄模型保存 |
| period_review | space_id、週期類型、開始日、結束日、檢討文字 |
| daily_entry_objective | daily_entry_id、objective_id |
| compass_entry_objective | compass_entry_id、objective_id |
| setting | 設定鍵（唯一）、值 |
| schema_migration | migration 版本（唯一）、套用時間 |

每張表皆遵循前述獨立自增 ID 規則。關聯依使用情境逐步建立，避免空目標或空指標造成假資料。新增關聯種類時採具外鍵的明確關聯表，維持參照完整性。刪除關聯只解除關係；有歷史引用的羅盤項目、目標及指標採封存，保留資料。

## 目標規劃資料模型

產品行為、時間集合的邊界與升版時機由 [GOAL_PLANNING.md](GOAL_PLANNING.md) 維護。此處定義邏輯資料結構，實體 schema、索引及 migration 在實作時確立。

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
| objective_state | objective_id、planning_set_id、選填 plan_version_id 或 planning_draft_id、標題、說明、選填 dimension_id、選填 parent_objective_id、配置類型、選填期間起迄、排序、選填文字達成條件；正式快照同時保存顯示所需的面向及父目標當時資訊 |
| draft_plan_set | planning_draft_id、planning_set_id、選填 base_version_id；記錄草稿涉及的集合與起始正式版本 |

上述各表均遵循[資料表慣例](#資料表慣例)。Objective 提供不隨安排變更的獨立 ID；Objective State 保存可修改的草稿狀態或不可變的正式版本內容。每筆狀態只能隸屬草稿或正式版本其中之一。正式規劃由各集合最新正式版本組成，草稿對受影響集合提供完整替代狀態；兩者共用相同資料結構與讀取服務。Draft Plan Set 即使集合被清空也保留其變更範圍。

### 一致性與保存

- 面向、目標、規劃集合與版本均受其空間約束；空間來源面向可跨空間，且展開關係無循環。目標面向及父目標屬同一空間，父子關係無循環。
- 同一目標在同一空間的有效正式規劃中最多有一個配置；草稿也遵守此規則。跨集合移動同時更新來源及目的集合。建立新目標時即分配穩定 ID。
- 草稿保存及正式儲存均為交易。正式儲存檢查各受影響集合的基準版本仍為最新版本，避免多視窗覆蓋；所有變更集合的完整快照、版本號及最新版本指標一併提交，成功後清理已提交草稿。
- 正式版本內容不可修改；還原舊版是以該版內容建立新草稿，若目標在其他集合已有配置，同步處理相關集合並提示使用者。歷史快照保留參照顯示值；目前名稱變更不修改歷史。
- 規劃集合的時間尺度使用領域列舉及規範化範圍鍵；日期使用前述資料表慣例。對年度集合，範圍代表整個跨年度集合；其餘時間尺度依產品規格定義。
- 同一 Durable Object 內的 SQLite 交易負責所有空間與版本一致性。以空間、集合、版本、目標 ID 和日期建立適當查詢索引。

## 初始化

首次建立私人工作環境時，以交易建立資料結構並套用一次性通用 seed（初始化預設資料）。空間及面向依 [GOAL_PLANNING.md](GOAL_PLANNING.md#2-空間與面向)，羅盤標籤及位置依 [PRODUCT.md](PRODUCT.md#九宮格初始範本)。正式 seed 由單一初始化模組管理，UI 從資料庫讀取設定。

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
| execution_record | space_id、選填 daily_entry_id、實際日期、選填執行時間、記錄時間、更新時間、標題、內容、選填完成狀態 |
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
