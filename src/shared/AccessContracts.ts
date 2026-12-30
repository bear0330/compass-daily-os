import { z } from "zod";

export enum AccessScope {
    Planning = 1,
    Execution = 2,
    Focus = 3,
    Journal = 4,
    Review = 5,
    CustomFields = 6,
    ScheduleCheckpoint = 7,
    PlanTime = 8,
    UpdateGoal = 9,
    WriteExecution = 10,
    CreateLabel = 11,
}

export class AccessScopeRequirements {
    private static readonly dependencies: Partial<Record<AccessScope, AccessScope[]>> = {
        [AccessScope.Review]: [AccessScope.Planning, AccessScope.Execution],
        [AccessScope.CustomFields]: [AccessScope.Planning],
        [AccessScope.ScheduleCheckpoint]: [AccessScope.Focus],
        [AccessScope.PlanTime]: [AccessScope.Focus],
        [AccessScope.UpdateGoal]: [AccessScope.Planning],
        [AccessScope.WriteExecution]: [AccessScope.Execution],
        [AccessScope.CreateLabel]: [AccessScope.Planning],
    };

    static allows(scope: AccessScope, granted: AccessScope[]) {
        return granted.includes(scope) && (this.dependencies[scope] ?? []).every(required => granted.includes(required));
    }

    static isValid(granted: AccessScope[]) {
        return granted.every(scope => this.allows(scope, granted));
    }
}

export const accessScopeLabels = {
    [AccessScope.Planning]: "正式規劃與目標",
    [AccessScope.Execution]: "執行記錄、指標及達成情況",
    [AccessScope.Focus]: "每日核心安排、檢查點及恢復點",
    [AccessScope.Journal]: "日記及九宮格內容",
    [AccessScope.Review]: "週期回顧與摘要",
    [AccessScope.CustomFields]: "私人自訂欄位及答案",
    [AccessScope.ScheduleCheckpoint]: "調整下一次檢查時刻",
    [AccessScope.PlanTime]: "安排每日 P 時間表",
    [AccessScope.UpdateGoal]: "修改既有正式目標",
    [AccessScope.WriteExecution]: "新增及修改執行記錄",
    [AccessScope.CreateLabel]: "新增目標標籤",
};

export enum PersonalScope {
    TimeRead = 1,
    TimeWrite = 2,
    StatusRead = 3,
    NotesRead = 4,
    PDCARead = 5,
    SuccessRead = 6,
    FocusRead = 7,
    PDCAWrite = 8,
    AwarenessRead = 9,
    AwarenessWrite = 10,
}

export const personalScopeLabels = {
    [PersonalScope.TimeRead]: "讀取統一時間表",
    [PersonalScope.TimeWrite]: "安排統一時間表",
    [PersonalScope.StatusRead]: "天氣、心情與健康狀態",
    [PersonalScope.NotesRead]: "今日目標與自由筆記",
    [PersonalScope.PDCARead]: "每日 PDCA",
    [PersonalScope.SuccessRead]: "成功日記",
    [PersonalScope.FocusRead]: "跨空間今日核心目標",
    [PersonalScope.PDCAWrite]: "新增及修改每日 PDCA",
    [PersonalScope.AwarenessRead]: "六時書",
    [PersonalScope.AwarenessWrite]: "新增及修改六時書",
};

export class PersonalScopeRequirements {
    private static readonly dependencies: Partial<Record<PersonalScope, PersonalScope[]>> = {
        [PersonalScope.TimeWrite]: [PersonalScope.TimeRead],
        [PersonalScope.PDCAWrite]: [PersonalScope.PDCARead],
        [PersonalScope.AwarenessWrite]: [PersonalScope.AwarenessRead],
    };

    static allows(scope: PersonalScope, granted: PersonalScope[]) {
        return granted.includes(scope) && (this.dependencies[scope] ?? []).every(required => granted.includes(required));
    }

    static isValid(granted: PersonalScope[]) {
        return granted.every(scope => this.allows(scope, granted));
    }
}

export const spaceGrantSchema = z.object({
    spaceId: z.number().int().positive(),
    scopes: z.array(z.enum(AccessScope)).min(1).max(Object.keys(accessScopeLabels).length),
});
export const accessGrantsSchema = z.object({
    name: z.string().trim().min(1).max(120),
    fullAccess: z.boolean().default(false),
    grants: z.array(spaceGrantSchema).max(100),
    personalScopes: z.array(z.enum(PersonalScope)).max(Object.keys(personalScopeLabels).length),
});
export const DEFAULT_ACCESS_DAYS = 60;
export const accessInputSchema = accessGrantsSchema.extend({
    validDays: z.number().int().min(1).max(90).nullable().default(DEFAULT_ACCESS_DAYS),
}).superRefine((input, context) => {
    if (!input.fullAccess && !input.grants.length && !input.personalScopes.length) {
        context.addIssue({ code: "custom", message: "At least one grant is required" });
    }
    if (new Set(input.grants.map(grant => grant.spaceId)).size !== input.grants.length) {
        context.addIssue({ code: "custom", message: "Each space can be granted only once" });
    }
});
export const fullAccessUpdateSchema = z.strictObject({ fullAccess: z.boolean() });
export type AccessInput = z.infer<typeof accessInputSchema>;
export type SpaceGrant = z.infer<typeof spaceGrantSchema>;
export type AccessTokenInfo = z.infer<typeof accessGrantsSchema> & { id: number; createdAt: string; expiresAt: string | null; revokedAt: string | null; legacy: boolean };
export type AuthorizedAccess = AccessTokenInfo & { scopes: AccessScope[] };
export type IssuedAccessToken = AccessTokenInfo & { token: string };
