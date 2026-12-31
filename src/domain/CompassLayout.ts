/** The nine-grid: positions run from 1 to 9 and the middle one holds the core question. */
export class CompassLayout {
    static readonly size = 9;
    static readonly center = 5;

    static isCenter({ position }: { position: number }) {
        return position === this.center;
    }
}
