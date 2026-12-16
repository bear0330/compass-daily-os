import { useEffect, useState } from "react";
import { SettingsIcon } from "./SettingsIcon.tsx";
import type { Compass } from "../shared/Contracts.ts";
import type { PlanningState, Space } from "../shared/PlanningContracts.ts";
import type { FieldSet } from "../shared/CustomFieldContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";
import { SpaceCreation } from "./SpaceCreation.tsx";
import { SpaceSettings } from "./SpaceSettings.tsx";
import { CompassEditor } from "./CompassEditor.tsx";
import { CustomFieldSettings } from "./CustomFieldEditor.tsx";
import { MetricSettings } from "./MetricSettings.tsx";
import { ThemePicker } from "./Theme.tsx";
import { AccountSettings } from "./AccountSettings.tsx";
import { AccessPanel } from "./AccessPanel.tsx";

enum SettingSection {
    Spaces = 1,
    Dimensions = 2,
    Compasses = 3,
    Fields = 4,
    Metrics = 5,
    Appearance = 6,
    Account = 7,
    Integrations = 8,
}

const labels = {
    [SettingSection.Spaces]: "空間",
    [SettingSection.Dimensions]: "面向與標籤",
    [SettingSection.Compasses]: "九宮格",
    [SettingSection.Fields]: "自訂欄位集合",
    [SettingSection.Metrics]: "共用指標",
    [SettingSection.Appearance]: "外觀與主題",
    [SettingSection.Account]: "帳號",
    [SettingSection.Integrations]: "外部助理",
};

function SpaceProfile({ client, space, onRenamed }: { client: HTTPClient; space: Space; onRenamed: (space: Space) => void }) {
    const [name, setName] = useState(space.name);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function save() {
        setBusy(true);
        setError("");
        try {
            const updated = await client.renameSpace(space.id, name);
            setName(updated.name);
            onRenamed(updated);
        } catch (reason) {
            console.error("Space rename failed", reason);
            setError("未能修改空間名稱");
        } finally {
            setBusy(false);
        }
    }

    return <fieldset disabled={busy}>
        <label className="field">空間名稱<input value={name} onChange={event => setName(event.target.value)}/></label>
        {error && <Notice error>{error}</Notice>}
        <button type="button" disabled={!name.trim() || name === space.name} onClick={save}>儲存名稱</button>
    </fieldset>;
}

export function SettingsPage({ client, spaces, space, compasses, local = false, onCreated, onCompassSaved, onLogout, onConfigure, onRenamed }: {
    client: HTTPClient; spaces: Space[]; space: Space; compasses: Compass[]; local?: boolean;
    onCreated?: (value: Space) => void; onCompassSaved?: (value: Compass) => void; onLogout?: () => void;
    onConfigure?: (spaceId: number) => void; onRenamed?: (value: Space) => void;
}) {
    const [section, setSection] = useState(SettingSection.Spaces);
    const [state, setState] = useState<PlanningState>();
    const [definitions, setDefinitions] = useState<FieldSet[]>();
    const [error, setError] = useState("");

    useEffect(() => {
        if (!local) {
            return;
        }

        let active = true;
        Promise.all([client.readPlanning(space.id), client.listFieldSets()]).then(([plan, sets]) => {
            if (active) {
                setState(plan);
                setDefinitions(sets);
                setError("");
            }
        }).catch(reason => {
            console.error("Settings load failed", reason);
            if (active) {
                setError("設定資料讀取失敗");
            }
        });

        return () => { active = false; };
    }, [client, space.id, local]);

    const sections = local ? [SettingSection.Spaces, SettingSection.Dimensions, SettingSection.Compasses, SettingSection.Fields, SettingSection.Metrics] : [SettingSection.Spaces, SettingSection.Appearance, SettingSection.Account, SettingSection.Integrations];

    return <div className="settings-layout">
        <aside className="settings-menu" aria-label="設定分類">
            {sections.map(item => <button type="button" key={item} aria-current={section === item ? "page" : undefined} onClick={() => setSection(item)}>{labels[item]}</button>)}
        </aside>
        <div className="settings-content">
            <h2>{labels[section]}</h2>
            {error && <Notice error>{error}</Notice>}
            {section === SettingSection.Spaces && (local ? <SpaceProfile client={client} space={space} onRenamed={onRenamed!}/> : <>
                <ul className="settings-list">{spaces.map(item => <li key={item.id}><strong>{item.name}</strong><button type="button" className="settings-trigger" aria-label={"設定空間：" + item.name} title={"設定 " + item.name} onClick={() => onConfigure!(item.id)}><SettingsIcon/></button></li>)}</ul>
                <SpaceCreation client={client} space={space} onCreated={onCreated!}/>
            </>)}
            {section === SettingSection.Dimensions && state && <SpaceSettings client={client} space={space} state={state} onChange={setState}/>}
            {section === SettingSection.Compasses && state && compasses.map(compass => <CompassEditor key={compass.id} compass={compass} dimensions={state.dimensions} client={client} spaceId={space.id} onSaved={onCompassSaved!}/>)}
            {section === SettingSection.Fields && definitions && <CustomFieldSettings client={client} spaceId={space.id} definitions={definitions} onDefinitions={setDefinitions}/>}
            {section === SettingSection.Metrics && <MetricSettings client={client} spaceId={space.id}/>}
            {section === SettingSection.Appearance && <section className="section settings-form"><ThemePicker/><p className="muted">主題偏好保存在這個瀏覽器。</p></section>}
            {section === SettingSection.Account && <AccountSettings client={client} onLogout={onLogout!}/>}
            {section === SettingSection.Integrations && <AccessPanel client={client} spaces={spaces}/>}
        </div>
    </div>;
}
