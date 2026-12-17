import { useId } from "react";
import Select, { type Props, type StylesConfig } from "react-select";

type Key = string | number;
type Option<T extends Key> = { value: T; label: string };
type PickerProps<T extends Key> = { label: string; options: Option<T>[]; disabled?: boolean; placeholder?: string };

function pickerStyles<T extends Key, Multi extends boolean>(): StylesConfig<Option<T>, Multi> {
    return {
        control: (base, state) => ({ ...base, minHeight: 44, background: "var(--surface)", borderColor: state.isFocused ? "var(--focus)" : "var(--line)", boxShadow: "none" }),
        input: base => ({ ...base, color: "var(--ink)" }),
        singleValue: base => ({ ...base, color: "var(--ink)" }),
        menu: base => ({ ...base, background: "var(--surface)", zIndex: 5 }),
        option: (base, state) => ({ ...base, color: "var(--ink)", background: state.isFocused || state.isSelected ? "var(--accent-soft)" : "var(--surface)" }),
        multiValue: base => ({ ...base, background: "var(--accent-soft)", maxWidth: "100%" }),
        multiValueLabel: base => ({ ...base, color: "var(--ink)", whiteSpace: "normal", overflowWrap: "anywhere" }),
        multiValueRemove: base => ({ ...base, color: "var(--ink)" }),
        placeholder: base => ({ ...base, color: "var(--muted)" }),
    };
}

class PickerOptions {
    static selected<T extends Key>(options: Option<T>[], values: T[]) {
        const byId = new Map(options.map(option => [option.value, option]));

        return values.map(value => byId.get(value) ?? { value, label: "已關聯項目 #" + value });
    }
}

function SearchableControl<T extends Key, Multi extends boolean>({ label, ...props }: Props<Option<T>, Multi> & { label: string }) {
    const id = useId();

    return <div className="field searchable-select">
        <label htmlFor={id}>{label}</label>
        <Select<Option<T>, Multi> inputId={id} instanceId={id} classNamePrefix="search-select" styles={pickerStyles<T, Multi>()}
            isSearchable menuPlacement="auto" maxMenuHeight={240}
            getOptionValue={option => String(option.value)} placeholder="搜尋或選擇…" noOptionsMessage={() => "找不到符合的選項"}
            {...props}/>
    </div>;
}

export function SearchableSelect<T extends Key>({ label, options, selectedOptions = options, value, onChange, disabled = false, placeholder = "搜尋或選擇…" }: PickerProps<T> & {
    value: T | undefined; onChange: (value: T | undefined) => void; selectedOptions?: Option<T>[];
}) {
    const selected = value === undefined ? null : PickerOptions.selected(selectedOptions, [value])[0];

    return <SearchableControl<T, false> label={label} options={options} value={selected} isDisabled={disabled} placeholder={placeholder}
        isClearable onChange={item => onChange(item?.value)}/>;
}

export function SearchableMultiSelect({ label, options, selectedOptions = options, value, onChange, disabled = false }: PickerProps<number> & {
    value: number[]; onChange: (value: number[]) => void; selectedOptions?: Option<number>[];
}) {
    const selected = PickerOptions.selected(selectedOptions, value);

    return <SearchableControl<number, true> label={label} options={options} value={selected} isDisabled={disabled}
        isMulti closeMenuOnSelect={false} onChange={items => onChange(items.map(item => item.value))}/>;
}
