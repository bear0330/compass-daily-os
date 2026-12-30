import { useState } from "react";

enum Theme {
    Atlas = 1,
    Paper = 2,
    Night = 3,
}

const themes = {
    [Theme.Atlas]: { key: "atlas", label: "Atlas · 清新青綠" },
    [Theme.Paper]: { key: "paper", label: "Paper · 手帳" },
    [Theme.Night]: { key: "night", label: "Night · 深色" },
};

export class ThemePreference {
    static read(): Theme {
        const stored = Number(localStorage.getItem("compass-theme"));
        return Object.hasOwn(themes, stored) ? stored as Theme : Theme.Atlas;
    }

    static apply(theme: Theme) {
        document.documentElement.dataset.theme = themes[theme].key;
        // The phone's status bar continues the page header.
        document.querySelector<HTMLMetaElement>("meta[name=theme-color]")!.content = getComputedStyle(document.documentElement).getPropertyValue("--header").trim();
        localStorage.setItem("compass-theme", String(theme));
    }
}

export function ThemePicker() {
    const [theme, setTheme] = useState(ThemePreference.read);

    function change(value: Theme) {
        ThemePreference.apply(value);
        setTheme(value);
    }

    return <label className="theme-picker">主題
        <select aria-label="主題" value={theme} onChange={event => change(Number(event.target.value) as Theme)}>
            {Object.entries(themes).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select>
    </label>;
}
