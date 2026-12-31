import type { AwarenessActionInput, AwarenessContent, AwarenessDay, AwarenessNote, AwarenessTheme, AwarenessThemeUpdate, AwarenessUpdate } from "../shared/AwarenessContracts.ts";
import type { PersonalDailyState, PersonalDailyUpdate } from "../shared/PersonalDailyContracts.ts";
import type { PersonalTimeBlock, PersonalTimeBlockInput } from "../shared/TimeBlockContracts.ts";
import type { ActionWorkUpdate, ContinuationCandidate, ContinuationInput } from "../shared/ActionContracts.ts";
import type { DailyComparison } from "../shared/DailyComparisonContracts.ts";
import type { TimeBlock, TimeBlockInput } from "../shared/TimeBlockContracts.ts";
import type { Bottleneck, BottleneckMark, BottleneckPeriod, BottleneckUpdate, DailyCheck, FocusDay } from "../shared/BottleneckContracts.ts";
import type { Horizon, HorizonUpdate } from "../shared/HorizonContracts.ts";
import type { QuickGoalInput } from "../shared/PlanningContracts.ts";
import type { AccessInput, AccessTokenInfo, IssuedAccessToken } from "../shared/AccessContracts.ts";
import type { ReviewPeriod, ReviewUpdate, ReviewSummary, ReviewNote } from "../shared/ReviewContracts.ts";
import type { FieldSet, FieldSetInput, FieldInput, FieldAssignment } from "../shared/CustomFieldContracts.ts";
import type { Compass, CompassInput, DailyEntry } from "../shared/Contracts.ts";
import type { Space, PlanningState, DraftInput, GoalSnapshot, VersionSnapshot, Dimension, Label, Focus, FocusInput, CheckIn, CheckInInput, DailyFocusState } from "../shared/PlanningContracts.ts";
import type { Achievement, CompassGoal, ExecutionInput, ExecutionUpdate, ExecutionRecord, Metric } from "../shared/ExecutionContracts.ts";
import type { ResumeInput, ResumePoint, WorkState, WorkStateInput } from "../shared/FocusContracts.ts";

export class HTTPError extends Error {
    constructor(readonly status: number, message: string, readonly periods: BottleneckPeriod[] = []) {
        super(message);
    }

    /** Periods whose bottleneck has to be written before the plan can be published. */
    static missingBottlenecks(reason: unknown) {
        return reason instanceof HTTPError && reason.status === 422 ? reason.periods : [];
    }

    /** The saved content changed after this window read it. */
    static isConflict(reason: unknown) {
        return reason instanceof HTTPError && reason.status === 409;
    }
}

export class HTTPClient {
    private async request<T>(path: string, method = "GET", body?: unknown, headers?: Record<string, string>): Promise<T> {
        const response = await fetch(path, {
            method,
            credentials: "same-origin",
            headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const data = await response.json();

        if (!response.ok) {
            const { message, periods } = data as { message?: string; periods?: BottleneckPeriod[] };
            throw new HTTPError(response.status, message ?? "Request failed", periods);
        }

        return data as T;
    }

    session() {
        return this.request<{ user?: { email: string } } | null>("/api/auth/get-session");
    }

    signIn(email: string, password: string) {
        return this.request("/api/auth/sign-in/email", "POST", { email, password });
    }

    setUp(email: string, password: string, token: string) {
        return this.request("/api/auth/sign-up/email", "POST", { name: "Owner", email, password }, { "x-setup-token": token });
    }

    signOut() {
        return this.request("/api/auth/sign-out", "POST", {});
    }

    changePassword(currentPassword: string, newPassword: string) {
        return this.request("/api/auth/change-password", "POST", { currentPassword, newPassword, revokeOtherSessions: true });
    }

    listCompasses(spaceId: number) {
        return this.request<Compass[]>(this.spacePath(spaceId, "compasses"));
    }

    updateCompass(spaceId: number, id: number, input: CompassInput) {
        return this.request<Compass>(this.spacePath(spaceId, "compasses/" + id), "PUT", input);
    }

    readPersonalDaily(date: string) {
        return this.request<PersonalDailyState>("/api/v1/personal/daily-entries/" + date);
    }

    listPersonalDays(from: string, to: string) {
        return this.request<{ date: string }[]>("/api/v1/personal/daily-entries?" + new URLSearchParams({ from, to, limit: "366" }));
    }

    savePersonalDaily(date: string, value: PersonalDailyUpdate) {
        return this.request<PersonalDailyState>("/api/v1/personal/daily-entries/" + date, "PUT", value);
    }

    listPersonalTimeBlocks(date: string) {
        return this.request<PersonalTimeBlock[]>("/api/v1/personal/time-blocks/" + date);
    }

    savePersonalTimeBlock(date: string, value: PersonalTimeBlockInput, id?: number) {
        return this.request<PersonalTimeBlock>("/api/v1/personal/time-blocks/" + date + (id === undefined ? "" : "/" + id), id === undefined ? "POST" : "PUT", value);
    }

    deletePersonalTimeBlock(date: string, id: number) {
        return this.request<{ id: number }>("/api/v1/personal/time-blocks/" + date + "/" + id, "DELETE");
    }

    readPersonalComparison(date: string) {
        return this.request<DailyComparison>("/api/v1/personal/daily-comparison/" + date);
    }

    readAwarenessDay(date: string) {
        return this.request<AwarenessDay>("/api/v1/personal/awareness-days/" + date);
    }

    createAwarenessNote(date: string, value: AwarenessContent) {
        return this.request<AwarenessNote>("/api/v1/personal/awareness-days/" + date + "/notes", "POST", value);
    }

    saveAwarenessNote(date: string, id: number, value: AwarenessUpdate) {
        return this.request<AwarenessNote>("/api/v1/personal/awareness-days/" + date + "/notes/" + id, "PUT", value);
    }

    arrangeAwarenessAction(date: string, id: number, value: AwarenessActionInput) {
        return this.request<AwarenessNote>("/api/v1/personal/awareness-days/" + date + "/notes/" + id + "/actions", "POST", value);
    }

    deleteAwarenessNote(date: string, id: number) {
        return this.request<{ id: number }>("/api/v1/personal/awareness-days/" + date + "/notes/" + id, "DELETE");
    }

    saveAwarenessThemes(value: AwarenessThemeUpdate) {
        return this.request<AwarenessTheme[]>("/api/v1/personal/awareness-themes", "PUT", value);
    }

    readDaily(spaceId: number, date: string) {
        return this.request<DailyEntry>(this.spacePath(spaceId, "daily-entries/" + date));
    }

    listDaily(spaceId: number, from: string, to: string) {
        return this.request<{ id: number; date: string }[]>(this.spacePath(spaceId, "daily-entries") + "?" + new URLSearchParams({ from, to, limit: "366" }));
    }
    listSpaces() {
        return this.request<Space[]>("/api/v1/spaces");
    }

    renameSpace(spaceId: number, name: string) {
        return this.request<Space>("/api/v1/spaces/" + spaceId, "PUT", { name });
    }

    createSpace(name: string, sourceDimensionId: number | null) {
        return this.request<Space>("/api/v1/spaces", "POST", { name, sourceDimensionId });
    }

    readPlanning(spaceId: number, draft = true) {
        return this.request<PlanningState>(this.spacePath(spaceId, draft ? "planning-draft" : "objectives"));
    }

    savePlanning(spaceId: number, value: DraftInput, publish: boolean) {
        return this.request<PlanningState>(this.spacePath(spaceId, publish ? "planning-publications" : "planning-draft"), publish ? "POST" : "PUT", value);
    }

    readHorizon(spaceId: number) {
        return this.request<Horizon | null>(this.spacePath(spaceId, "horizon"));
    }

    saveHorizon(spaceId: number, value: HorizonUpdate) {
        return this.request<Horizon>(this.spacePath(spaceId, "horizon"), "PUT", value);
    }

    listBottlenecks(spaceId: number) {
        return this.request<Bottleneck[]>(this.spacePath(spaceId, "bottlenecks"));
    }

    saveBottleneck(spaceId: number, value: BottleneckUpdate) {
        return this.request<Bottleneck>(this.spacePath(spaceId, "bottlenecks"), "PUT", value);
    }

    markBottleneck(spaceId: number, date: string, value: BottleneckMark) {
        return this.request<Focus>(this.spacePath(spaceId, "daily-focus/" + date + "/bottleneck"), "PUT", value);
    }

    listFocusDays(spaceId: number, from: string, to: string) {
        return this.request<FocusDay[]>(this.spacePath(spaceId, "focus-days") + "?" + new URLSearchParams({ from, to }));
    }

    listDailyChecks(from: string, to: string) {
        return this.request<DailyCheck[]>("/api/v1/personal/daily-checks?" + new URLSearchParams({ from, to }));
    }

    createDailyGoal(spaceId: number, value: QuickGoalInput) {
        return this.request<GoalSnapshot>(this.spacePath(spaceId, "daily-objectives"), "POST", value);
    }

    allocateGoal(spaceId: number) {
        return this.request<{ id: number }>(this.spacePath(spaceId, "objectives"), "POST", {});
    }

    readVersion(spaceId: number, id: number) {
        return this.request<VersionSnapshot>(this.spacePath(spaceId, "plan-versions/" + id));
    }

    restoreVersion(spaceId: number, versionId: number, revision: number) {
        return this.request<PlanningState>(this.spacePath(spaceId, "planning-draft/restorations"), "POST", { versionId, revision });
    }

    saveDimension(spaceId: number, name: string, id?: number, position?: number) {
        return this.request<Dimension>(this.spacePath(spaceId, "dimensions" + (id ? "/" + id : "")), id ? "PUT" : "POST", { name, position });
    }

    saveLabel(spaceId: number, name: string, color: string, id?: number, position?: number) {
        return this.request<Label>(this.spacePath(spaceId, "labels" + (id ? "/" + id : "")), id ? "PUT" : "POST", { name, color, position });
    }

    archiveDimension(spaceId: number, id: number) {
        return this.request(this.spacePath(spaceId, "dimensions/" + id), "DELETE");
    }

    archiveLabel(spaceId: number, id: number) {
        return this.request(this.spacePath(spaceId, "labels/" + id), "DELETE");
    }

    spacePath(spaceId: number, resource: string) {
        return "/api/v1/spaces/" + spaceId + "/" + resource;
    }

    readDailyComparison(spaceId: number, date: string) {
        return this.request<DailyComparison>(this.spacePath(spaceId, "daily-comparison/" + date));
    }

    listTimeBlocks(spaceId: number, date: string) {
        return this.request<TimeBlock[]>(this.spacePath(spaceId, "time-blocks/" + date));
    }

    saveTimeBlock(spaceId: number, date: string, input: TimeBlockInput, id?: number) {
        return this.request<TimeBlock>(this.spacePath(spaceId, "time-blocks/" + date + (id === undefined ? "" : "/" + id)), id === undefined ? "POST" : "PUT", input);
    }

    deleteTimeBlock(spaceId: number, date: string, id: number) {
        return this.request<{ id: number }>(this.spacePath(spaceId, "time-blocks/" + date + "/" + id), "DELETE");
    }

    resolvePersonalFocus(date: string, focusId: number, expectedIds: number[]) {
        return this.request<{ id: number }>("/api/v1/personal/daily-focus/" + date, "PUT", { focusId, expectedIds });
    }

    readFocus(spaceId: number, date: string) {
        return this.request<DailyFocusState>(this.spacePath(spaceId, "daily-focus/" + date));
    }

    clearFocus(spaceId: number, date: string, focusId: number) {
        return this.request<{ id: number }>(this.spacePath(spaceId, "daily-focus/" + date) + "?" + new URLSearchParams({ focus_id: String(focusId) }), "DELETE");
    }

    saveFocus(spaceId: number, date: string, input: FocusInput) {
        return this.request<Focus>(this.spacePath(spaceId, "daily-focus/" + date), "PUT", input);
    }

    createCheckIn(spaceId: number, input: CheckInInput) {
        return this.request<CheckIn>(this.spacePath(spaceId, "check-ins"), "POST", input);
    }
    listMetrics(spaceId: number) {
        return this.request<Metric[]>(this.spacePath(spaceId, "metrics"));
    }

    createMetric(spaceId: number, name: string, unit: string) {
        return this.request<Metric>(this.spacePath(spaceId, "metrics"), "POST", { name, unit });
    }

    listCompassGoals(spaceId: number, date: string) {
        return this.request<CompassGoal[]>(this.spacePath(spaceId, "compass-goals") + "?" + new URLSearchParams({ date }));
    }

    linkCompassGoal(spaceId: number, input: Omit<CompassGoal, "id">) {
        return this.request<CompassGoal>(this.spacePath(spaceId, "compass-goals"), "POST", input);
    }

    unlinkCompassGoal(spaceId: number, id: number) {
        return this.request(this.spacePath(spaceId, "compass-goals/" + id), "DELETE");
    }

    linkCompassExecution(spaceId: number, itemId: number, executionId: number) {
        return this.request(this.spacePath(spaceId, "compass-executions"), "POST", { itemId, executionId });
    }

    unlinkCompassExecution(spaceId: number, itemId: number, executionId: number) {
        return this.request(this.spacePath(spaceId, "compass-executions/" + itemId + "/" + executionId), "DELETE");
    }

    deleteExecution(spaceId: number, id: number) {
        return this.request(this.spacePath(spaceId, "execution-records/" + id), "DELETE");
    }

    listContinuations(spaceId: number, date: string, sourceDate: string) {
        return this.request<ContinuationCandidate[]>(this.spacePath(spaceId, "action-continuations") + "?" + new URLSearchParams({ date, source_date: sourceDate }));
    }

    continueActions(spaceId: number, input: ContinuationInput) {
        return this.request<ExecutionRecord[]>(this.spacePath(spaceId, "action-continuations"), "POST", input);
    }

    saveActionWork(spaceId: number, id: number, input: ActionWorkUpdate) {
        return this.request<ExecutionRecord>(this.spacePath(spaceId, "execution-records/" + id + "/work-state"), "PUT", input);
    }

    listExecutions(spaceId: number, from: string, to: string, objectiveId?: number) {
        const query = new URLSearchParams({ from, to });
        if (objectiveId !== undefined) {
            query.set("objective_id", String(objectiveId));
        }
        return this.request<ExecutionRecord[]>(this.spacePath(spaceId, "execution-records") + "?" + query);
    }

    createExecution(spaceId: number, input: ExecutionInput) {
        return this.request<ExecutionRecord>(this.spacePath(spaceId, "execution-records"), "POST", input);
    }

    updateExecution(spaceId: number, id: number, input: ExecutionUpdate) {
        return this.request<ExecutionRecord>(this.spacePath(spaceId, "execution-records/" + id + "/changes"), "PUT", input);
    }

    readAchievement(spaceId: number, objectiveId: number, date: string) {
        return this.request<Achievement[]>(this.spacePath(spaceId, "objectives/" + objectiveId + "/achievement") + "?" + new URLSearchParams({ date }));
    }

    readGoalChoices(spaceId: number, date: string) {
        return this.request<{ plan: PlanningState; ids: number[]; pendingRemoval: boolean }>(this.spacePath(spaceId, "goal-choices") + "?" + new URLSearchParams({ date }));
    }

    readSchedule(spaceId: number, date: string) {
        return this.request<GoalSnapshot[]>(this.spacePath(spaceId, "execution-schedule") + "?" + new URLSearchParams({ date }));
    }
    listWorkStates(spaceId: number, objectiveId?: number) {
        const query = objectiveId === undefined ? "" : "?" + new URLSearchParams({ objective_id: String(objectiveId) });
        return this.request<WorkState[]>(this.spacePath(spaceId, "work-states") + query);
    }

    saveWorkState(spaceId: number, objectiveId: number, input: WorkStateInput) {
        return this.request<WorkState>(this.spacePath(spaceId, "objectives/" + objectiveId + "/work-state"), "PUT", input);
    }

    listResumePoints(spaceId: number) {
        return this.request<ResumePoint[]>(this.spacePath(spaceId, "resume-points"));
    }

    createResumePoint(spaceId: number, input: ResumeInput) {
        return this.request<ResumePoint>(this.spacePath(spaceId, "resume-points"), "POST", input);
    }

    resume(spaceId: number, id: number) {
        return this.request(this.spacePath(spaceId, "resume-points/" + id + "/resumption"), "PUT", {});
    }
    listFieldSets() {
        return this.request<FieldSet[]>("/api/v1/custom-field-sets");
    }

    saveFieldSet(input: FieldSetInput, id?: number) {
        return this.request<FieldSet>("/api/v1/custom-field-sets" + (id === undefined ? "" : "/" + id), id === undefined ? "POST" : "PUT", input);
    }

    archiveFieldSet(id: number) {
        return this.request("/api/v1/custom-field-sets/" + id, "DELETE");
    }

    saveField(setId: number, input: FieldInput, id?: number) {
        return this.request<FieldSet>("/api/v1/custom-field-sets/" + setId + "/fields" + (id === undefined ? "" : "/" + id), id === undefined ? "POST" : "PUT", input);
    }

    archiveField(setId: number, id: number) {
        return this.request("/api/v1/custom-field-sets/" + setId + "/fields/" + id, "DELETE");
    }

    readSpaceFields(spaceId: number) {
        return this.request<FieldAssignment[]>(this.spacePath(spaceId, "custom-fields"));
    }

    saveSpaceFields(spaceId: number, input: FieldAssignment[]) {
        return this.request<FieldAssignment[]>(this.spacePath(spaceId, "custom-fields"), "PUT", input);
    }

    private reviewPath(spaceId: number | null, resource: string) {
        return spaceId === null ? "/api/v1/personal/" + resource : this.spacePath(spaceId, resource);
    }

    readReview(spaceId: number | null, period: ReviewPeriod, date: string) {
        return this.request<ReviewSummary>(this.reviewPath(spaceId, "period-reviews") + "?" + new URLSearchParams({ period: String(period), date }));
    }

    saveReview(spaceId: number | null, input: ReviewUpdate) {
        return this.request<ReviewNote>(this.reviewPath(spaceId, "period-reviews"), "PUT", input);
    }

    exportSpace(spaceId: number | null, period: ReviewPeriod, date: string) {
        return this.request<unknown>(this.reviewPath(spaceId, "exports") + "?" + new URLSearchParams({ period: String(period), date }));
    }
    listAccessTokens() {
        return this.request<AccessTokenInfo[]>("/api/v1/access-tokens");
    }

    createAccessToken(input: AccessInput) {
        return this.request<IssuedAccessToken>("/api/v1/access-tokens", "POST", input);
    }

    setFullAssistantAccess(id: number, fullAccess: boolean) {
        return this.request<AccessTokenInfo>("/api/v1/access-tokens/" + id + "/full-access", "PUT", { fullAccess });
    }

    revokeAccessToken(id: number) {
        return this.request<AccessTokenInfo>("/api/v1/access-tokens/" + id, "DELETE");
    }
}
