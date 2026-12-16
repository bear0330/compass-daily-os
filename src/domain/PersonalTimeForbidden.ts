export class PersonalTimeForbidden extends Error {
    constructor() {
        super("Time block is outside the credential's writable scope");
        this.name = "PersonalTimeForbidden";
    }
}
