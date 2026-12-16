import type { Space } from "../shared/PlanningContracts.ts";
import { SpaceSwitcher } from "./SpaceSwitcher.tsx";
import { SettingsIcon } from "./SettingsIcon.tsx";

export function SpaceSectionBar({ spaces, selectedId, onSelect, onSettings, disabled = false }: {
    spaces: Space[]; selectedId: number; onSelect: (id: number) => void; onSettings: () => void; disabled?: boolean;
}) {
    const selected = spaces.find(space => space.id === selectedId);

    return <div className="space-section-bar">
        <SpaceSwitcher spaces={spaces} selectedId={selectedId} onSelect={onSelect} disabled={disabled}/>
        <button type="button" className="settings-trigger" title={"設定 " + selected?.name} aria-label="設定目前空間" disabled={disabled} onClick={onSettings}><SettingsIcon/></button>
    </div>;
}
