export class EditConflict extends Error {
    constructor(subject: string) {
        super(subject + " has changed; read the latest version before saving");
        this.name = "EditConflict";
    }
}
