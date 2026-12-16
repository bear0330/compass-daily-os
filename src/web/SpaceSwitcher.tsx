import { useLayoutEffect, useRef, useState } from "react";
import type { Space } from "../shared/PlanningContracts.ts";

class SpaceTabLayout {
    static visible(spaces: Space[], widths: number[], available: number, overflowWidth: number, gap: number, selectedId: number | undefined) {
        const total = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, spaces.length - 1) * gap;
        if (total <= available) {
            return spaces.map(space => space.id);
        }

        const visible: number[] = [];
        let remaining = available - overflowWidth;
        for (const [index, space] of spaces.entries()) {
            const required = widths[index] + gap;
            if (required > remaining) {
                break;
            }

            visible.push(space.id);
            remaining -= required;
        }

        const selectedIndex = spaces.findIndex(space => space.id === selectedId);
        if (selectedIndex < 0 || visible.includes(spaces[selectedIndex].id)) {
            return visible;
        }

        const required = widths[selectedIndex] + gap;
        while (visible.length && required > remaining) {
            const removedIndex = visible.length - 1;
            visible.pop();
            remaining += widths[removedIndex] + gap;
        }

        if (required <= remaining) {
            visible.push(spaces[selectedIndex].id);
        }

        return visible;
    }
}

function SpaceTab({ space, selected, onSelect, disabled }: {
    space: Space; selected: boolean; onSelect: (id: number) => void; disabled?: boolean;
}) {
    return <button type="button" className="space-tab" aria-pressed={selected} title={space.name} disabled={disabled} onClick={() => onSelect(space.id)}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1"/>
            <rect x="14" y="3" width="7" height="7" rx="1"/>
            <rect x="3" y="14" width="7" height="7" rx="1"/>
            <rect x="14" y="14" width="7" height="7" rx="1"/>
        </svg>
        <span>{space.name}</span>
    </button>;
}

export function SpaceSwitcher({ spaces, selectedId, onSelect, disabled }: {
    spaces: Space[]; selectedId: number | undefined; onSelect: (id: number) => void; disabled: boolean;
}) {
    const container = useRef<HTMLDivElement>(null);
    const measurement = useRef<HTMLDivElement>(null);
    const [visibleIds, setVisibleIds] = useState<number[]>([]);

    useLayoutEffect(() => {
        const element = container.current!;
        const measure = measurement.current!;

        function update() {
            const widths = Array.from(measure.querySelectorAll(".space-tab"), tab => tab.getBoundingClientRect().width);
            const overflowWidth = measure.querySelector(".space-overflow")!.getBoundingClientRect().width;
            const gap = Number.parseFloat(getComputedStyle(measure).columnGap);
            const ids = SpaceTabLayout.visible(spaces, widths, element.clientWidth, overflowWidth, gap, selectedId);

            setVisibleIds(previous => previous.length === ids.length && previous.every((id, index) => id === ids[index]) ? previous : ids);
        }

        const observer = new ResizeObserver(update);
        observer.observe(element);
        observer.observe(measure);
        update();

        return () => observer.disconnect();
    }, [spaces, selectedId]);

    const visible = spaces.filter(space => visibleIds.includes(space.id));
    const overflow = spaces.filter(space => !visibleIds.includes(space.id));
    const selectedOverflow = overflow.find(space => space.id === selectedId);

    return <div ref={container} className="space-switcher" role="group" aria-label="管理空間">
        <div className="space-switcher-measure" ref={measurement} aria-hidden="true" inert>
            {spaces.map(space => <SpaceTab key={space.id} space={space} selected={false} onSelect={onSelect}/>)}
            <select className="space-overflow" tabIndex={-1} defaultValue=""><option value="">其他</option></select>
        </div>
        {visible.map(space => <SpaceTab key={space.id} space={space} selected={space.id === selectedId} onSelect={onSelect} disabled={disabled}/>)}
        {overflow.length > 0 && <select className="space-overflow" aria-label="其他空間" title={selectedOverflow?.name ?? "其他空間"} data-selected={!!selectedOverflow} disabled={disabled} value={selectedOverflow?.id ?? ""} onChange={event => {
            if (event.target.value) {
                onSelect(Number(event.target.value));
            }
        }}>
            <option value="" disabled>其他</option>
            {overflow.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}
        </select>}
    </div>;
}
