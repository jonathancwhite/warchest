import { createAuthClient } from "better-auth/client";
import { runtime } from "@/lib/api";

/** Made on first use, so the demo never talks to a server. */
let client: ReturnType<typeof createAuthClient> | undefined;
const auth = () => (client ??= createAuthClient({ baseURL: window.location.origin, basePath: "/api/auth" }));

const check = ({ error }: { error: { message?: string; status?: number } | null }) => {
  if (!error) return;
  if (error.status === 429) throw new Error("Too many tries. Wait a minute, then try again.");
  throw new Error(error.message || "Something went wrong. Try again.");
};

export const signIn = async (email: string, password: string) => check(await auth().signIn.email({ email, password }));
export const signUp = async (name: string, email: string, password: string) => check(await auth().signUp.email({ name, email, password }));
export const askForReset = async (email: string) => check(await auth().requestPasswordReset({ email, redirectTo: "/reset" }));
export const resetPassword = async (token: string, newPassword: string) => check(await auth().resetPassword({ token, newPassword }));
export const signInWithDiscord = async (next: string) => check(await auth().signIn.social({ provider: "discord", callbackURL: next }));

export async function deleteAccount(password: string) {
  check(await auth().deleteUser(password ? { password } : {}));
  window.location.assign("/");
}

export async function signOut() {
  if (!runtime.demo) await auth().signOut().catch(() => {});
  if (runtime.demo) window.location.reload();
  else window.location.assign("/");
}
