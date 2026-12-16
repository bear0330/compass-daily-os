export class GoalUpdateConflict extends Error {
    constructor() {
        super("Planning has changed or contains an active draft. Read the current plan before updating; an owner draft must be resolved first.");
        this.name = "GoalUpdateConflict";
    }
}
