import { DailyEntry } from "../domain/DailyEntry.ts";
import type { WorkspaceRepository } from "../application/WorkspaceService.ts";
import type { Compass, CompassInput, CompassItem, DailyInput } from "../shared/Contracts.ts";

export class SQLiteWorkspaceRepository implements WorkspaceRepository {
    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    listCompasses(spaceId: number): Compass[] {
        return this.sql.exec<{ id: number; name: string }>("SELECT id,name FROM compass WHERE space_id=? ORDER BY id", spaceId).toArray().map(compass => ({
            ...compass,
            items: this.sql.exec<CompassItem>("SELECT id,label,position FROM compass_item WHERE compass_id=? ORDER BY position", compass.id).toArray(),
        }));
    }

    updateCompass(spaceId: number, id: number, value: CompassInput): Compass {
        return this.storage.transactionSync(() => {
            const current = this.listCompasses(spaceId).find(compass => compass.id === id);
            if (!current || value.items.some(item => !current.items.some(existing => existing.id === item.id))) {
                throw new RangeError("Compass or item not found");
            }

            this.sql.exec("UPDATE compass SET name=? WHERE id=?", value.name, id);
            this.sql.exec("UPDATE compass_item SET position=position+9 WHERE compass_id=?", id);
            for (const item of value.items) {
                this.sql.exec("UPDATE compass_item SET label=?,position=? WHERE id=? AND compass_id=?", item.label, item.position, item.id, id);
            }
            return { id, ...value };
        });
    }

    readDaily(spaceId: number, date: string) {
        const row = this.sql.exec<{ id: number; date: string; journal: string; goal: string; weather: string; mood: string; water: number; exercise: number }>(
            "SELECT id,date,journal,goal,weather,mood,water,exercise FROM daily_entry WHERE space_id=? AND date=?", spaceId, date).toArray()[0];
        if (!row) {
            return undefined;
        }

        const success = this.sql.exec<{ content: string; points: number | null }>("SELECT content,points FROM success_entry WHERE daily_entry_id=?", row.id).toArray()[0];
        const reflections = this.sql.exec<{ itemId: number; content: string }>("SELECT compass_item_id AS itemId,content FROM compass_entry WHERE daily_entry_id=?", row.id).toArray();
        const pdca = this.sql.exec<DailyInput["pdca"][number]>("SELECT phase,content FROM pdca_entry WHERE daily_entry_id=? ORDER BY phase", row.id).toArray();
        return {
            ...DailyEntry.createEmpty(date), ...row, exercise: Boolean(row.exercise),
            success: success?.content ?? "", points: success?.points ?? null, reflections,
            pdca: DailyEntry.createEmpty(date).pdca.map(item => pdca.find(saved => saved.phase === item.phase) ?? item),
        };
    }

    saveDaily(spaceId: number, date: string, value: DailyInput) {
        return this.storage.transactionSync(() => {
            const { journal, goal, weather, mood, water, exercise, success, points, reflections, pdca } = value;
            const validItems = new Set(this.listCompasses(spaceId).flatMap(compass => compass.items.map(item => item.id)));
            if (reflections.some(item => !validItems.has(item.itemId))) {
                throw new RangeError("Compass item belongs to another space");
            }

            const entry = this.sql.exec<{ id: number }>(
                "INSERT INTO daily_entry(space_id,date,journal,goal,weather,mood,water,exercise) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(space_id,date) DO UPDATE SET journal=excluded.journal,goal=excluded.goal,weather=excluded.weather,mood=excluded.mood,water=excluded.water,exercise=excluded.exercise RETURNING id",
                spaceId, date, journal, goal, weather, mood, water, Number(exercise)).one();

            this.sql.exec("INSERT INTO success_entry(daily_entry_id,content,points) VALUES (?,?,?) ON CONFLICT(daily_entry_id) DO UPDATE SET content=excluded.content,points=excluded.points", entry.id, success, points);
            for (const reflection of reflections) {
                this.sql.exec("INSERT INTO compass_entry(daily_entry_id,compass_item_id,content) VALUES (?,?,?) ON CONFLICT(daily_entry_id,compass_item_id) DO UPDATE SET content=excluded.content", entry.id, reflection.itemId, reflection.content);
            }
            for (const item of pdca) {
                this.sql.exec("INSERT INTO pdca_entry(daily_entry_id,phase,content) VALUES (?,?,?) ON CONFLICT(daily_entry_id,phase) DO UPDATE SET content=excluded.content", entry.id, item.phase, item.content);
            }

            return { id: entry.id, date, ...value };
        });
    }

    listDaily(spaceId: number, from: string, to: string, limit: number) {
        return this.sql.exec<{ id: number; date: string }>(
            "SELECT id,date FROM daily_entry WHERE space_id=? AND date>=? AND date<? ORDER BY date DESC LIMIT ?", spaceId, from, to, limit).toArray();
    }
}
