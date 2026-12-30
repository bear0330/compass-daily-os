import { Completion } from "../shared/ExecutionContracts.ts";
import type { AwarenessContent, AwarenessNote, AwarenessTheme, AwarenessThemeUpdate } from "../shared/AwarenessContracts.ts";

type Flag = "todoDone" | "isBest" | "isImprovement";
type ActionColumns = { actionId: number | null; actionDate: string; actionTitle: string; actionCompletion: Completion | null };
type NoteRow = Omit<AwarenessNote, Flag | "action"> & Record<Flag, number> & ActionColumns;
type ThemeRow = Omit<AwarenessTheme, "archived"> & { archived: number };

export class AwarenessRepository {
    private static readonly selection = "SELECT n.id,n.minute_of_day AS minuteOfDay,n.awareness_theme_id AS themeId,n.positive,n.negative,n.todo,n.todo_done AS todoDone,n.is_best AS isBest,n.is_improvement AS isImprovement,n.next_time AS nextTime,e.id AS actionId,e.business_date AS actionDate,e.title AS actionTitle,e.completion AS actionCompletion FROM awareness_note n LEFT JOIN execution_record e ON e.id=n.execution_record_id";

    private static toNote({ actionId, actionDate, actionTitle, actionCompletion, ...row }: NoteRow): AwarenessNote {
        const action = actionId === null ? null : { id: actionId, date: actionDate, title: actionTitle, done: actionCompletion === Completion.Done };

        return { ...row, todoDone: !!row.todoDone, isBest: !!row.isBest, isImprovement: !!row.isImprovement, action };
    }

    private static bindings(value: AwarenessContent) {
        return [value.minuteOfDay, value.themeId, value.positive, value.negative, value.todo, Number(value.todoDone), Number(value.isBest), Number(value.isImprovement), value.nextTime];
    }

    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    listNotes(date: string) {
        return this.sql.exec<NoteRow>(AwarenessRepository.selection + " WHERE n.business_date=? ORDER BY n.minute_of_day,n.id", date).toArray().map(AwarenessRepository.toNote);
    }

    private readNote(id: number) {
        return AwarenessRepository.toNote(this.sql.exec<NoteRow>(AwarenessRepository.selection + " WHERE n.id=?", id).one());
    }

    createNote(date: string, value: AwarenessContent) {
        const now = new Date().toISOString();
        const { id } = this.sql.exec<{ id: number }>("INSERT INTO awareness_note(minute_of_day,awareness_theme_id,positive,negative,todo,todo_done,is_best,is_improvement,next_time,business_date,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id",
            ...AwarenessRepository.bindings(value), date, now, now).one();

        return this.readNote(id);
    }

    updateNote(id: number, value: AwarenessContent) {
        this.sql.exec("UPDATE awareness_note SET minute_of_day=?,awareness_theme_id=?,positive=?,negative=?,todo=?,todo_done=?,is_best=?,is_improvement=?,next_time=?,updated_at=? WHERE id=?",
            ...AwarenessRepository.bindings(value), new Date().toISOString(), id);

        return this.readNote(id);
    }

    linkAction(id: number, executionId: number) {
        this.sql.exec("UPDATE awareness_note SET execution_record_id=? WHERE id=?", executionId, id);

        return this.readNote(id);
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
