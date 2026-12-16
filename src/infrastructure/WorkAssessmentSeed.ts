import { FieldType } from "../shared/CustomFieldContracts.ts";
import { CustomFieldRepository } from "./CustomFieldRepository.ts";

export class WorkAssessmentSeed {
    private static readonly name = "工作必要性評估";
    private static readonly questions = [
        "這件事對哪個上層目標有幫助？",
        "現在做的必要性與延後成本",
        "可採用的較簡單方案",
        "最低可接受成果與品質底線",
        "尚未釐清的問題及相依性",
        "可否交給其他人或 AI 處理？",
    ];

    static run(storage: DurableObjectStorage) {
        storage.transactionSync(() => {
            const sql = storage.sql;
            if (sql.exec("SELECT id FROM schema_migration WHERE version=16").toArray().length) {
                return;
            }

            const repository = new CustomFieldRepository(storage);
            if (!sql.exec("SELECT id FROM custom_field_set WHERE name IN (?,?)", this.name, "工作規劃核心問題").toArray().length) {
                const definition = repository.saveSet({ name: this.name, description: "評估工作對目標的貢獻、必要性及可行方式；所有問題皆選填。" });

                for (const [position, title] of this.questions.entries()) {
                    repository.saveField(definition.id, { title, description: "", type: FieldType.Multiline, options: [], position });
                }
            }

            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (16,?)", new Date().toISOString());
        });
    }
}
