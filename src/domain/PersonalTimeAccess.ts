import { AccessScope, AccessScopeRequirements, type AccessTokenInfo } from "../shared/AccessContracts.ts";
import { personalTimePlanSchema, type PersonalTimeBlock, type PersonalTimePlan } from "../shared/TimeBlockContracts.ts";

export class PersonalTimeAccess {
    constructor(private readonly token: AccessTokenInfo | null) {}

    canRead(spaceId: number | null) {
        return spaceId === null || this.token === null || this.token.grants.some(grant => grant.spaceId === spaceId && grant.scopes.includes(AccessScope.Focus));
    }

    canWrite(spaceId: number | null) {
        return spaceId === null || this.token === null || this.token.grants.some(grant => grant.spaceId === spaceId && AccessScopeRequirements.allows(AccessScope.PlanTime, grant.scopes));
    }

    project(blocks: PersonalTimeBlock[]): PersonalTimePlan {
        const visible = blocks.filter(block => this.canRead(block.spaceId));
        const hidden = blocks.filter(block => !this.canRead(block.spaceId)).map(block => ({ startMinute: block.startMinute, durationMinutes: block.durationMinutes }));
        return { blocks: visible, busy: hidden };
    }

    snapshot(plan: PersonalTimePlan) {
        const parsed = personalTimePlanSchema.parse(plan);
        return JSON.stringify({
            blocks: parsed.blocks.sort((left, right) => left.id - right.id),
            busy: parsed.busy.sort((left, right) => left.startMinute - right.startMinute || left.durationMinutes - right.durationMinutes),
        });
    }
}
