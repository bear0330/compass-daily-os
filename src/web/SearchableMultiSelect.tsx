import { useId } from "react";
import Select, { type StylesConfig } from "react-select";

type Option = { value: number; label: string };

const styles: StylesConfig<Option, true> = {
    control: (base, state) => ({ ...base, minHeight: 44, background: "var(--surface)", borderColor: state.isFocused ? "var(--focus)" : "var(--line)", boxShadow: "none" }),
    input: base => ({ ...base, color: "var(--ink)" }),
    menu: base => ({ ...base, background: "var(--surface)", zIndex: 5 }),
    option: (base, state) => ({ ...base, color: "var(--ink)", background: state.isFocused ? "var(--accent-soft)" : "var(--surface)" }),
    multiValue: base => ({ ...base, background: "var(--accent-soft)", maxWidth: "100%" }),
    multiValueLabel: base => ({ ...base, color: "var(--ink)", whiteSpace: "normal", overflowWrap: "anywhere" }),
    multiValueRemove: base => ({ ...base, color: "var(--ink)" }),
    placeholder: base => ({ ...base, color: "var(--muted)" }),
};

export function SearchableMultiSelect({ label, options, value, onChange, disabled = false }: {
    label: string; options: Option[]; value: number[]; onChange: (value: number[]) => void; disabled?: boolean;
}) {
    const id = useId();
    const byId = new Map(options.map(option => [option.value, option]));
    const selected = value.map(id => byId.get(id) ?? { value: id, label: "已關聯項目 #" + id });

    return <div className="field searchable-multi-select">
        <label htmlFor={id}>{label}</label>
        <Select<Option, true> inputId={id} instanceId={id} classNamePrefix="search-select" styles={styles}
            isMulti isSearchable isDisabled={disabled} closeMenuOnSelect={false} menuPlacement="auto" maxMenuHeight={240}
            options={options} value={selected} getOptionValue={option => String(option.value)}
            onChange={items => onChange(items.map(item => item.value))}
            placeholder="搜尋或選擇…" noOptionsMessage={() => "找不到符合的選項"}/>
    </div>;
}
