type PermissionOption<T extends number> = { id: T; label: string };

export class PermissionSelection {
    static options<T extends number>(labels: Record<T, string>): PermissionOption<T>[] {
        return Object.entries(labels).map(([id, label]) => ({ id: Number(id) as T, label: String(label) }));
    }

    static allSelected<T extends number>(options: PermissionOption<T>[], selected: T[]) {
        return options.length > 0 && options.every(option => selected.includes(option.id));
    }

    static all<T extends number>(options: PermissionOption<T>[]) {
        return options.map(option => option.id);
    }
}

export function PermissionGroup<T extends number>({ name, options, value, onChange }: {
    name: string; options: PermissionOption<T>[]; value: T[]; onChange: (value: T[]) => void;
}) {
    const allSelected = PermissionSelection.allSelected(options, value);

    return <fieldset aria-label={name} className="planning-editor">
        <legend>{name}</legend>
        <div className="permission-group-actions">
            <button type="button" onClick={() => onChange(allSelected ? [] : PermissionSelection.all(options))}>{allSelected ? "取消全選" : "全選"}</button>
        </div>
        {options.map(option => <label key={option.id} className="check-field">
            <input type="checkbox" checked={value.includes(option.id)} onChange={event => onChange(event.target.checked ? [...value, option.id] : value.filter(id => id !== option.id))}/>
            {option.label}
        </label>)}
    </fieldset>;
}
