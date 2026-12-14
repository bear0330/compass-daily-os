import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

const id = () => integer("id").primaryKey({ autoIncrement: true });
const createdAt = () => integer("created_at", { mode: "timestamp_ms" }).notNull();
const updatedAt = () => integer("updated_at", { mode: "timestamp_ms" }).notNull();

export const user = sqliteTable("user", {
    id: id(), name: text("name").notNull(), email: text("email").notNull().unique(),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull(),
    image: text("image"), createdAt: createdAt(), updatedAt: updatedAt(),
});
export const session = sqliteTable("session", {
    id: id(), token: text("token").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(), updatedAt: updatedAt(), ipAddress: text("ip_address"),
    userAgent: text("user_agent"), userId: integer("user_id").notNull().references(() => user.id),
});
export const account = sqliteTable("account", {
    id: id(), accountId: text("account_id").notNull(), providerId: text("provider_id").notNull(),
    userId: integer("user_id").notNull().references(() => user.id),
    accessToken: text("access_token"), refreshToken: text("refresh_token"), idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"), password: text("password"), createdAt: createdAt(), updatedAt: updatedAt(),
});
export const verification = sqliteTable("verification", {
    id: id(), identifier: text("identifier").notNull(), value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(), updatedAt: updatedAt(),
});
export const rateLimit = sqliteTable("rate_limit", {
    id: id(), key: text("key").notNull().unique(), count: integer("count").notNull(),
    lastRequest: integer("last_request").notNull(),
});
