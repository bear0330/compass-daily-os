import { AwarenessDraft } from "../domain/AwarenessDraft.ts";
import { AwarenessPickLimit } from "../domain/AwarenessPickLimit.ts";
import { AwarenessPicks, type AwarenessPick } from "../domain/AwarenessPicks.ts";
import { EditConflict } from "../domain/EditConflict.ts";
import type { AwarenessRepository } from "../infrastructure/AwarenessRepository.ts";
import type { ExecutionService } from "./ExecutionService.ts";
import { awarenessActionInputSchema, awarenessInputSchema, awarenessThemeUpdateSchema, awarenessUpdateSchema, type AwarenessContent, type AwarenessDay, type AwarenessNote } from "../shared/AwarenessContracts.ts";
import { dateSchema } from "../shared/Contracts.ts";
import { StructuredValue } from "../shared/StructuredValue.ts";

export class AwarenessService {
    constructor(private readonly repository: AwarenessRepository, private readonly execution: ExecutionService) {}

    readDay(date: string): AwarenessDay {
        return { date, themes: this.repository.listThemes(), notes: this.repository.listNotes(dateSchema.parse(date)) };
    }

    listThemes() {
        return this.repository.listThemes();
    }

    createNote(date: string, input: unknown) {
        const value = AwarenessPicks.settle(awarenessInputSchema.parse(input));
        this.verify(value, this.readDay(date).notes);

        return this.repository.createNote(date, value);
    }

    updateNote(date: string, id: number, input: unknown) {
        const update = awarenessUpdateSchema.parse(input);
        const current = this.findNote(date, id);
        if (!StructuredValue.equals(AwarenessDraft.of(current), update.expected)) {
            throw new EditConflict("Awareness note");
        }

        const value = AwarenessPicks.settle(update.value);
        this.verify(value, this.repository.listNotes(date).filter(note => note.id !== id));

        return this.repository.updateNote(id, value);
    }

    removeNote(date: string, id: number) {
        const note = this.findNote(date, id);
        this.repository.removeNote(note.id);

        return { id };
    }

    /** Turns what the owner decided into an action that can be planned, ticked and continued like any other. */
    arrangeAction(date: string, id: number, input: unknown) {
        const { spaceId, compassItemId, ...action } = awarenessActionInputSchema.parse(input);

        if (this.findNote(date, id).action) {
            throw new EditConflict("Awareness action");
        }

        const record = this.execution.save(spaceId, { ...action, content: "", completion: null, checklist: true, objectiveIds: [], measurements: [], compassItemIds: compassItemId === null ? [] : [compassItemId] });

        return this.repository.linkAction(id, record.id);
    }

    saveThemes(input: unknown) {
        const { expected, themes } = awarenessThemeUpdateSchema.parse(input);
        const current = this.repository.listThemes();
        if (!StructuredValue.equals(current, expected)) {
            throw new EditConflict("Awareness themes");
        }
        if (themes.some(theme => theme.id !== null && !current.some(item => item.id === theme.id))) {
            throw new RangeError("Awareness theme not found");
        }

        this.repository.saveThemes(themes);

        return this.repository.listThemes();
    }

    private findNote(date: string, id: number) {
        const note = this.repository.listNotes(dateSchema.parse(date)).find(item => item.id === id);
        if (!note) {
            throw new RangeError("Awareness note not found");
        }

        return note;
    }

    private verify(value: AwarenessContent, others: AwarenessNote[]) {
        if (value.themeId !== null && !this.repository.listThemes().some(theme => theme.id === value.themeId)) {
            throw new RangeError("Awareness theme not found");
        }

        const picks: AwarenessPick[] = ["isBest", "isImprovement"];
        if (picks.some(pick => value[pick] && AwarenessPicks.isFull(others, pick))) {
            throw new AwarenessPickLimit();
        }
    }
}
