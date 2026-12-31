import type { BottleneckPeriod } from "../shared/BottleneckContracts.ts";

/** Goals cannot be published before the owner names what limits their periods. */
export class BottleneckMissing extends Error {
    constructor(readonly periods: BottleneckPeriod[]) {
        super("Write down the bottleneck before publishing these goals");
        this.name = "BottleneckMissing";
    }
}
