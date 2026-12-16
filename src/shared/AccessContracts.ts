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
};

export const accessInputSchema = z.object({
    name: z.string().trim().min(1).max(120),
    spaceId: z.number().int().positive(),
    scopes: z.array(z.enum(AccessScope)).min(1).max(Object.keys(accessScopeLabels).length),
    validDays: z.number().int().min(1).max(90),
});
export type AccessInput = z.infer<typeof accessInputSchema>;
export type AccessTokenInfo = Omit<AccessInput, "validDays"> & { id: number; createdAt: string; expiresAt: string; revokedAt: string | null };
export type IssuedAccessToken = AccessTokenInfo & { token: string };
