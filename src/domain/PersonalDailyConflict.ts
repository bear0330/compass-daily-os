export class PersonalDailyConflict extends Error {
    constructor(message: string) {
        super(message);
        this.name = "PersonalDailyConflict";
    }
}
