export class CheckpointConflict extends Error {
    constructor() {
        super("The focus or pending checkpoint has changed. Read the latest state before scheduling again.");
        this.name = "CheckpointConflict";
    }
}
