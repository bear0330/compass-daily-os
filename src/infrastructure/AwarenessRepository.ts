import type { AwarenessContent, AwarenessNote, AwarenessTheme, AwarenessThemeUpdate } from "../shared/AwarenessContracts.ts";

type Flag = "todoDone" | "isBest" | "isImprovement";
type NoteRow = Omit<AwarenessNote, Flag> & Record<Flag, number>;
type ThemeRow = Omit<AwarenessTheme, "archived"> & { archived: number };

export class AwarenessRepository {
    private static readonly columns = "id,minute_of_day AS minuteOfDay,awareness_theme_id AS themeId,positive,negative,todo,todo_done AS todoDone,is_best AS isBest,is_improvement AS isImprovement,next_time AS nextTime";

    private static toNote(row: NoteRow): AwarenessNote {
        return { ...row, todoDone: !!row.todoDone, isBest: !!row.isBest, isImprovement: !!row.isImprovement };
    }

    private static bindings(value: AwarenessContent) {
        return [value.minuteOfDay, value.themeId, value.positive, value.negative, value.todo, Number(value.todoDone), Number(value.isBest), Number(value.isImprovement), value.nextTime];
    }

    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    listNotes(date: string) {
        return this.sql.exec<NoteRow>("SELECT " + AwarenessRepository.columns + " FROM awareness_note WHERE business_date=? ORDER BY minute_of_day,id", date).toArray().map(AwarenessRepository.toNote);
    }

    createNote(date: string, value: AwarenessContent) {
        const now = new Date().toISOString();
        const row = this.sql.exec<NoteRow>("INSERT INTO awareness_note(minute_of_day,awareness_theme_id,positive,negative,todo,todo_done,is_best,is_improvement,next_time,business_date,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) RETURNING " + AwarenessRepository.columns,
            ...AwarenessRepository.bindings(value), date, now, now).one();

        return AwarenessRepository.toNote(row);
    }

    updateNote(id: number, value: AwarenessContent) {
        const row = this.sql.exec<NoteRow>("UPDATE awareness_note SET minute_of_day=?,awareness_theme_id=?,positive=?,negative=?,todo=?,todo_done=?,is_best=?,is_improvement=?,next_time=?,updated_at=? WHERE id=? RETURNING " + AwarenessRepository.columns,
            ...AwarenessRepository.bindings(value), new Date().toISOString(), id).one();

        return AwarenessRepository.toNote(row);
    }

    removeNote(id: number) {
        this.sql.exec("DELETE FROM awareness_note WHERE id=?", id);
    }

    listThemes(): AwarenessTheme[] {
        return this.sql.exec<ThemeRow>("SELECT id,name,archived FROM awareness_theme ORDER BY archived,position,id").toArray().map(row => ({ ...row, archived: !!row.archived }));
    }

    /** Archives instead of deleting, so earlier notes keep the name of their theme. */
    saveThemes(themes: AwarenessThemeUpdate["themes"]) {
        this.storage.transactionSync(() => {
            this.sql.exec("UPDATE awareness_theme SET archived=1");

            for (const [position, { id, name }] of themes.entries()) {
                if (id === null) {
                    this.sql.exec("INSERT INTO awareness_theme(name,position) VALUES (?,?)", name, position);
                } else {
                    this.sql.exec("UPDATE awareness_theme SET name=?,position=?,archived=0 WHERE id=?", name, position, id);
                }
            }
        });
    }
}
