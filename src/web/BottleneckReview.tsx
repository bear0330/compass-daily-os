import { useState } from "react";
import { BottleneckTimeline } from "../domain/BottleneckTimeline.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { bottleneckChangeLabels, type BottleneckPeriod } from "../shared/BottleneckContracts.ts";
import { ReviewPeriod } from "../shared/ReviewContracts.ts";
import { Scale, type Space } from "../shared/PlanningContracts.ts";
import { BottleneckDialog } from "./BottleneckDialog.tsx";
import { BottleneckLabels } from "./BottleneckLabels.ts";
import { Notice } from "./Fields.tsx";
import { HTTPClient } from "./HTTPClient.ts";
import { useRemoteData } from "./useRemoteData.ts";

const scales = new Map<ReviewPeriod, BottleneckPeriod["scale"]>([[ReviewPeriod.Week, Scale.Week], [ReviewPeriod.Month, Scale.Month]]);

/** Closes the loop of a week or month: what the days did about the bottleneck, and what the next period aims at. */
export function BottleneckReview({ client, spaces, period, from, to }: { client: HTTPClient; spaces: Space[]; period: ReviewPeriod; from: string; to: string }) {
    const scale = scales.get(period);
    if (scale === undefined) {
        return null;
    }

    return <>
        {spaces.map(space => <SpaceBottleneckReview key={space.id} client={client} space={space} scale={scale} from={from} to={to}/>)}
        <DailyChecks client={client} from={from} to={to}/>
    </>;
}

function SpaceBottleneckReview({ client, space, scale, from, to }: { client: HTTPClient; space: Space; scale: BottleneckPeriod["scale"]; from: string; to: string }) {
    const [deciding, setDeciding] = useState(false);
    const [revision, setRevision] = useState(0);

    const { data, failed } = useRemoteData(async () => {
        const [bottlenecks, days] = await Promise.all([client.listBottlenecks(space.id), client.listFocusDays(space.id, from, to)]);
        return { timeline: new BottleneckTimeline(bottlenecks), days };
    }, [client, space.id, from, to, revision]);

    if (failed) {
        return <Notice error>{space.name}的瓶頸讀取失敗，請重新整理。</Notice>;
    }
    if (!data) {
        return null;
    }

    const { timeline, days } = data;

    const next: BottleneckPeriod = { scale, period: PlanningCalendar.addDays(to, 1) };
    const bottleneck = timeline.find({ scale, period: from }) ?? timeline.findCurrent(to);
    if (!bottleneck) {
        return null;
    }

    const decided = timeline.find(next);
    const nextLabel = scale === Scale.Week ? "下週" : "下個月";
    const worked = days.filter(day => day.onBottleneck).length;

    return <section className="bottleneck-review" aria-label={space.name + "的瓶頸"}>
        <h3>瓶頸 · {space.name}</h3>
        <p className="bottleneck-name">{bottleneck.content}</p>
        <p className="muted">事實：{bottleneck.evidence}</p>
        <p className="muted">下一步：{bottleneck.nextAction}</p>
        <p className="bottleneck-count">有核心目標的 <strong>{days.length}</strong> 天裡，<strong>{worked}</strong> 天在處理這個瓶頸。</p>
        {days.length > 0 && <ul className="bottleneck-days">{days.map(day => <li key={day.date}>
            <span className="muted">{BottleneckLabels.describeDate(day.date)}</span>
            <span>{day.outcome}{day.blockers.map((blocker, index) => <small key={index}>卡在：{blocker}</small>)}</span>
            <span className={day.onBottleneck ? "bottleneck-hit" : "muted"}>{BottleneckLabels.describeMark(day.onBottleneck)}</span>
        </li>)}</ul>}
        <div className="bottleneck-next">
            {decided && <p><strong>{nextLabel}：</strong>{decided.change !== null && bottleneckChangeLabels[decided.change] + " · "}{decided.content}</p>}
            <button type="button" className={decided ? undefined : "primary"} onClick={() => setDeciding(true)}>{decided ? "修改" : "決定" + nextLabel + "的瓶頸"}</button>
        </div>
        {deciding && <BottleneckDialog client={client} spaceId={space.id} target={next} timeline={timeline} onClose={() => setDeciding(false)} onSaved={() => { setDeciding(false); setRevision(value => value + 1); }}/>}
    </section>;
}

function DailyChecks({ client, from, to }: { client: HTTPClient; from: string; to: string }) {
    const { data: checks = [], failed } = useRemoteData(() => client.listDailyChecks(from, to), [client, from, to]);

    if (failed) {
        return <Notice error>每天的 C 讀取失敗，請重新整理。</Notice>;
    }
    if (!checks.length) {
        return null;
    }

    return <section className="bottleneck-review" aria-label="每天寫下的 C">
        <h3>每天寫下的 C</h3>
        <p className="muted">同一個阻礙出現好幾次，它可能才是真正的瓶頸。</p>
        <ul className="bottleneck-days">{checks.map(check => <li key={check.date}><span className="muted">{BottleneckLabels.describeDate(check.date)}</span><span className="bottleneck-check">{check.content}</span></li>)}</ul>
    </section>;
}
