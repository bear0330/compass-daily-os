import type { Horizon, HorizonContent } from "../shared/HorizonContracts.ts";
import { ConcurrentMerge, type KnownVersions } from "./ConcurrentMerge.ts";

/** The seven-year horizon as edited; endDate is null until the owner has fixed one. */
export class HorizonDraft {
    static of(horizon: Horizon | null): HorizonContent {
        return { endDate: horizon?.endDate ?? null, yearVision: horizon?.yearVision ?? "", weekVision: horizon?.weekVision ?? "" };
    }

    /** An end date fixed elsewhere stays fixed; moving it is a decision the owner makes again on the merged version. */
    static merge(known: KnownVersions<HorizonContent>, local: HorizonContent, latest: HorizonContent) {
        const { value, combined } = ConcurrentMerge.texts(["yearVision", "weekVision"], known, local, latest);
        const movedElsewhere = ![known.base.endDate, known.attempted?.endDate, local.endDate].includes(latest.endDate);

        return {
            value: { ...value, endDate: movedElsewhere ? latest.endDate : local.endDate },
            combined: [...combined, ...(movedElsewhere && local.endDate !== known.base.endDate ? ["endDate" as const] : [])],
        };
    }
}
