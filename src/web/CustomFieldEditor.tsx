import { ActionIcon, ActionIconButton } from "./ActionIconButton.tsx";
import { useEffect, useState } from "react";
import { FieldType, fieldTypeLabels, type FieldAssignment, type FieldSet, type FieldValue, type CustomField, type FieldInput } from "../shared/CustomFieldContracts.ts";
import { StructuredValue } from "../shared/StructuredValue.ts";
import { CustomFieldValidation } from "../domain/CustomFieldValidation.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";

export function FieldValueInput({ field, value, onChange }: { field: CustomField; value: FieldValue; onChange: (value: FieldValue) => void }) {
    switch (field.type) {
        case FieldType.Multiline:
            return <textarea value={String(value ?? "")} onChange={event => onChange(event.target.value || null)}/>;
        case FieldType.Boolean:
            return <select value={value === null ? "" : String(value)} onChange={event => onChange(event.target.value === "" ? null : event.target.value === "true")}><option value="">未填寫</option><option value="true">是</option><option value="false">否</option></select>;
        case FieldType.Select:
            return <select value={String(value ?? "")} onChange={event => onChange(event.target.value || null)}><option value="">未填寫</option>{field.options.map(option => <option key={option}>{option}</option>)}</select>;
        case FieldType.Number:
            return <input type="number" step="any" value={value === null ? "" : String(value)} onChange={event => onChange(event.target.value === "" ? null : Number(event.target.value))}/>;
        case FieldType.Date:
            return <input type="date" value={String(value ?? "")} onChange={event => onChange(event.target.value || null)}/>;
        default:
            return <input value={String(value ?? "")} onChange={event => onChange(event.target.value || null)}/>;
    }
}

export function AssignmentEditor({ definitions, value, onChange }: { definitions: FieldSet[]; value: FieldAssignment[]; onChange: (value: FieldAssignment[]) => void }) {
    const [selected, setSelected] = useState("");

    function updateValue(setId: number, fieldId: number, answer: FieldValue) {
        onChange(value.map(item => item.definition.id === setId ? { ...item, values: [...item.values.filter(old => old.fieldId !== fieldId), { fieldId, value: answer }] } : item));
    }

    function apply() {
        const definition = definitions.find(item => item.id === Number(selected));
        if (!definition) {
            return;
        }

        onChange([...value, { definition, values: [] }]);
        setSelected("");
    }

    function refresh(assignment: FieldAssignment, definition: FieldSet) {
        const values = assignment.values.filter(answer => answer.value !== null);
        const compatible = values.every(answer => {
            const field = definition.fields.find(item => item.id === answer.fieldId);
            return field && CustomFieldValidation.accepts(field, answer.value);
        });
        if (!compatible) {
            window.alert("新版欄位與原有答案不相容，請先確認或清空相關答案。");
            return;
        }

        onChange(value.map(item => item.definition.id === definition.id ? { ...item, definition, values } : item));
    }

    return <div>
        {value.map(assignment => {
            const current = definitions.find(item => item.id === assignment.definition.id);
            return <div className="planning-editor" key={assignment.definition.id}>
                <h3>{assignment.definition.name}</h3>
                <p className="muted">{assignment.definition.description}</p>
                {assignment.definition.fields.map(field => <label className="field" key={field.id}>{field.title}
                    {field.description && <small>{field.description}</small>}
                    <FieldValueInput field={field} value={assignment.values.find(item => item.fieldId === field.id)?.value ?? null} onChange={answer => updateValue(assignment.definition.id, field.id, answer)}/>
                </label>)}
                <div className="goal-actions">
                    {current && !StructuredValue.equals(current, assignment.definition) && <button type="button" onClick={() => refresh(assignment, current)}>採用最新欄位</button>}
                    <button type="button" onClick={() => onChange(value.filter(item => item.definition.id !== assignment.definition.id))}>移除集合</button>
                </div>
            </div>;
        })}
        <div className="goal-actions"><select aria-label="套用欄位集合" value={selected} onChange={event => setSelected(event.target.value)}><option value="">選擇欄位集合</option>{definitions.filter(item => !value.some(assignment => assignment.definition.id === item.id)).map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select><button type="button" disabled={!selected} onClick={apply}>套用集合</button></div>
    </div>;
}

export function CustomFieldSettings({ client, spaceId, definitions, onDefinitions }: { client: HTTPClient; spaceId: number; definitions: FieldSet[]; onDefinitions: (value: FieldSet[]) => void }) {
    const [name, setName] = useState("");
    const [selected, setSelected] = useState<number>();
    const [field, setField] = useState<FieldInput>({ title: "", description: "", type: FieldType.Text, options: [], position: 0 });
    const [fieldId, setFieldId] = useState<number>();
    const [assignments, setAssignments] = useState<FieldAssignment[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const definition = definitions.find(item => item.id === selected);

    useEffect(() => {
        let active = true;
        client.readSpaceFields(spaceId).then(value => {
            if (active) {
                setAssignments(value);
                setLoaded(true);
            }
        }).catch(reason => {
            console.error("Space fields failed", reason);
            if (active) {
                setError("空間欄位讀取失敗");
            }
        });
        return () => { active = false; };
    }, [client, spaceId]);

    async function run(action: () => Promise<void>) {
        setBusy(true);
        setError("");

        try {
            await action();
            onDefinitions(await client.listFieldSets());
        } catch (reason) {
            console.error("Custom field operation failed", reason);
            setError("欄位操作未完成");
        } finally {
            setBusy(false);
        }
    }

    function resetField(position: number) {
        setFieldId(undefined);
        setField({ title: "", description: "", type: FieldType.Text, options: [], position });
    }

    function update<K extends keyof FieldInput>(key: K, value: FieldInput[K]) {
        setField(previous => ({ ...previous, [key]: value }));
    }

    return <section className="section settings-form">
        <fieldset disabled={busy}>
            <div className="goal-actions"><input aria-label="集合名稱" value={name} onChange={event => setName(event.target.value)}/><button disabled={!name.trim()} onClick={() => run(async () => {
                const saved = await client.saveFieldSet({ name, description: "" });
                setSelected(saved.id);
                setName("");
                resetField(0);
            })}>新增集合</button></div>
            <label className="field">編輯集合<select value={selected ?? ""} onChange={event => {
                const id = Number(event.target.value);
                setSelected(id || undefined);
                resetField(definitions.find(item => item.id === id)?.fields.length ?? 0);
            }}><option value="">選擇集合</option>{definitions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            {definition && <>
                <div className="goal-actions"><ActionIconButton icon={ActionIcon.Edit} label="修改集合" onClick={() => {
                    const title = window.prompt("集合名稱", definition.name);
                    const description = title?.trim() ? window.prompt("集合說明", definition.description) : null;
                    if (title?.trim() && description !== null) {
                        void run(async () => { await client.saveFieldSet({ name: title, description }, definition.id); });
                    }
                }}/><ActionIconButton icon={ActionIcon.Archive} label="封存集合" onClick={() => {
                    if (window.confirm("封存此集合？已保存的答案仍保留。")) {
                        void run(async () => { await client.archiveFieldSet(definition.id); setSelected(undefined); });
                    }
                }}/></div>
                {definition.fields.map(item => <div className="goal-actions" key={item.id}><span>{item.title} · {fieldTypeLabels[item.type]}</span><ActionIconButton icon={ActionIcon.Edit} label="編輯" onClick={() => { setField(item); setFieldId(item.id); }}/><ActionIconButton icon={ActionIcon.Archive} label="封存" onClick={() => run(async () => { await client.archiveField(definition.id, item.id); })}/></div>)}
                <div className="planning-form-grid">
                    <label className="field">欄位名稱<input value={field.title} onChange={event => update("title", event.target.value)}/></label>
                    <label className="field">欄位型別<select value={field.type} onChange={event => update("type", Number(event.target.value) as FieldType)}>{Object.entries(fieldTypeLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
                    <label className="field">提示<input value={field.description} onChange={event => update("description", event.target.value)}/></label>
                    <label className="field">排序<input type="number" min={0} value={field.position} onChange={event => update("position", Number(event.target.value))}/></label>
                    {field.type === FieldType.Select && <label className="field">選項（每行一項）<textarea value={field.options.join("\n")} onChange={event => update("options", event.target.value.split("\n"))}/></label>}
                </div>
                <button disabled={!field.title.trim()} onClick={() => run(async () => {
                    const saved = await client.saveField(definition.id, { ...field, options: field.options.map(option => option.trim()).filter(Boolean) }, fieldId);
                    resetField(saved.fields.length);
                })}>{fieldId ? "儲存欄位" : "新增欄位"}</button>
            </>}
            <h3>空間自訂欄位</h3>
            {loaded && <><AssignmentEditor definitions={definitions} value={assignments} onChange={setAssignments}/><button className="primary" onClick={() => run(async () => { setAssignments(await client.saveSpaceFields(spaceId, assignments)); })}>儲存空間欄位</button></>}
            {error && <Notice error>{error}</Notice>}
        </fieldset>
    </section>;
}
