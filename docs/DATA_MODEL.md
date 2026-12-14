# 資料模型

Compass Daily OS 的資料庫保存日記、九宮格、目標、指標、執行及回顧。資料可先獨立建立，再依實際需求關聯，使日常使用保持簡單。

## 核心關係

```mermaid
erDiagram
  space ||--o{ compass : owns
  space ||--o{ daily_entry : owns
  space ||--o{ metric : owns
  compass ||--o{ compass_item : contains
  compass_item ||--o{ compass_entry : categorizes
  daily_entry ||--o{ compass_entry : contains
  daily_entry ||--o{ success_entry : contains
  daily_entry ||--o{ pdca_entry : contains
  daily_entry o|--o{ action_item : groups
  objective ||--o{ objective_metric : links
  metric ||--o{ objective_metric : links
  metric ||--o{ target : defines
  metric ||--o{ metric_log : measures
  daily_entry ||--o{ daily_entry_objective : links
  objective ||--o{ daily_entry_objective : links
  action_item ||--o{ action_objective : links
  objective ||--o{ action_objective : links
  compass_entry ||--o{ compass_entry_objective : links
  objective ||--o{ compass_entry_objective : links
```

上圖聚焦每日記錄與後續指標整合；目標規劃獨立關係見下方[目標規劃資料模型](#目標規劃資料模型)。記錄與目標的關聯是後續整合設計。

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
| action_item | 選填 daily_entry_id、標題、執行說明、狀態、選填完成日期 |
| metric | space_id、名稱、單位、計算方式、有效狀態 |
| target | metric_id、週期、起迄日、比較方式、目標值或範圍 |
| metric_log | metric_id、記錄日期、實際值、選填說明 |
| period_review | 週期類型、開始日、結束日、檢討文字 |
| objective_metric | objective_id、metric_id |
| daily_entry_objective | daily_entry_id、objective_id |
| action_objective | action_item_id、objective_id |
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
  planning_draft ||--o{ objective_state : stages
  plan_version ||--o{ objective_state : snapshots
```

| 表名 | 用途及主要欄位 |
| --- | --- |
| space | 名稱、排序、選填 source_dimension_id、封存狀態 |
| dimension | space_id、名稱、排序、封存狀態 |
| objective | space_id、穩定的目標識別碼及建立時間；可由各版內容追溯生命週期 |
| planning_set | space_id、時間尺度、範圍識別鍵、latest_version_id；空間內尺度及範圍組合唯一 |
| planning_draft | space_id（唯一）、基準版本資訊、修改時間 |
| plan_version | planning_set_id、version_number、正式儲存時間；集合內版本號唯一 |
| objective_state | objective_id、planning_set_id、選填 plan_version_id 或 planning_draft_id、標題、說明、選填 dimension_id、選填 parent_objective_id、配置類型、選填期間起迄、排序、選填達成條件；正式快照同時保存顯示所需的面向及父目標當時資訊 |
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

## 指標與週期計算

Metric 是量測定義，Target 是該量測在日期區間內的達成條件，Metric Log 是實際觀測值。每日值可供週、月、季、年共用；計算服務是統計規則的唯一來源。

第一階段指標引擎採 SUM（加總）、COUNT（有效紀錄次數）、AVG（平均）、LATEST（最新值）；其他類型如 RATIO（分子除以分母）與 RANGE（區間判斷）依實際使用情境補充。缺少實測資料與實測為 0 分開處理，平均值分母採實際有效紀錄數。週期按使用者時區計算，週從星期一開始。目標條件支援上下限及區間，達成率與比較語意須相符。

目標值變更具有有效期間；保留過去的 target，使歷史回顧使用當時標準。相同指標與週期層級的有效區間需避免歧義。衍生統計由來源紀錄計算，避免重複保存造成不一致。

資料存取分層及 API 見 [ARCHITECTURE.md](ARCHITECTURE.md)。
