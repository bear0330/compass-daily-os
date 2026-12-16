export class TimePlanConflict extends Error {
    constructor() {
        super("The time plan has changed. Read the latest blocks before proposing changes.");
        this.name = "TimePlanConflict";
    }
}
