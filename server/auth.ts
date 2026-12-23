import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import type pg from "pg";
import { sendMail } from "./mail.js";

export function createAuth(pool: pg.Pool) {
  const secret = process.env.AUTH_SECRET;
  if (!secret && process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is not set");
  const baseURL = process.env.APP_URL ?? "http://localhost:5180";
  const discord =
    process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET
      ? { discord: { clientId: process.env.DISCORD_CLIENT_ID, clientSecret: process.env.DISCORD_CLIENT_SECRET } }
      : undefined;
  return betterAuth({
    appName: "Warchest",
    database: pool,
    baseURL,
    basePath: "/api/auth",
    trustedOrigins: [baseURL],
    secret: secret ?? "only-for-local-development-not-a-real-secret",
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendMail({
          to: user.email,
          subject: "Reset your Warchest password",
          text: `Someone asked to reset the password for this account.\n\nSet a new one here (works for one hour):\n${url}\n\nIf it wasn't you, you can ignore this email.`,
        });
      },
    },
    user: {
      deleteUser: {
        enabled: true,
        // Everything they saved goes with them. A clan can't be left without an owner.
        beforeDelete: async (user) => {
          const { rowCount } = await pool.query("SELECT 1 FROM members WHERE user_id = $1 AND role = 'owner' LIMIT 1", [user.id]);
          if (rowCount) throw new APIError("BAD_REQUEST", { message: "You own a clan. Make someone else the owner, or delete the clan first." });
        },
      },
    },
    socialProviders: discord,
    session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24 },
    // Railway puts the visitor's address here; the sign-in limits count by it.
    advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] } },
  });
}
export type Auth = ReturnType<typeof createAuth>;
export const hasDiscord = () => Boolean(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET);
