export class ExecutionConflict extends Error {
    constructor() {
        super("Execution record has changed; read the latest record before updating");
        this.name = "ExecutionConflict";
    }
}
