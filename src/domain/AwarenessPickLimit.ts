export class AwarenessPickLimit extends Error {
    constructor() {
        super("The day already has the maximum number of picked moments");
        this.name = "AwarenessPickLimit";
    }
}
