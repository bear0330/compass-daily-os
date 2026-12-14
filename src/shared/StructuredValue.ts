export class StructuredValue {
    private static normalize(value: unknown): unknown {
        if (Array.isArray(value)) {
            return value.map(item => this.normalize(item));
        }
        if (value !== null && typeof value === "object") {
            return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, this.normalize(item)]));
        }
        return value;
    }

    static equals(left: unknown, right: unknown) {
        return JSON.stringify(this.normalize(left)) === JSON.stringify(this.normalize(right));
    }
}
