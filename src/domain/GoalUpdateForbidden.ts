export class GoalUpdateForbidden extends Error {
    constructor() {
        super("Custom field permission required");
        this.name = "GoalUpdateForbidden";
    }
}
