import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Field, Logo } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { askForReset, resetPassword, signIn, signInWithDiscord, signUp } from "@/lib/session";

/** Only paths on this site, so a link can't send someone elsewhere after they sign in. */
export const safeNext = (next: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : "/");

function Frame({ title, text, children, foot }: { title: string; text?: string; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-8 flex justify-center"><Logo className="text-lg" /></Link>
        <Card>
          <CardHeader><CardTitle className="text-xl">{title}</CardTitle>{text && <CardDescription>{text}</CardDescription>}</CardHeader>
          <CardContent>{children}</CardContent>
        </Card>
        {foot && <p className="text-muted-foreground mt-6 text-center text-sm">{foot}</p>}
      </div>
    </div>
  );
}

function useSubmit(work: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Something went wrong. Try again.");
    }
    setBusy(false);
  };
  return { busy, error, submit };
}
const Failure = ({ children }: { children: string }) => (children ? <p role="alert" className="text-destructive text-sm">{children}</p> : null);
const useOptions = () => useQuery({ queryKey: ["options"], queryFn: () => api<{ discord: boolean; passwordReset: boolean }>("/options"), staleTime: Infinity }).data;
const link = "text-primary font-medium underline-offset-4 hover:underline";

function Discord({ next }: { next: string }) {
  if (!useOptions()?.discord) return null;
  return <Button type="button" variant="outline" className="mb-5 w-full" onClick={() => void signInWithDiscord(next)}>Continue with Discord</Button>;
}

function useAfter() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const next = safeNext(params.get("next"));
  return { next, query: next === "/" ? "" : `?next=${encodeURIComponent(next)}`, go: async () => { await client.resetQueries({ queryKey: ["me"] }); void navigate(next, { replace: true }); } };
}

export function SignInPage() {
  const { next, query, go } = useAfter();
  const options = useOptions();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => { await signIn(email, password); await go(); });
  return (
    <Frame title="Sign in" foot={<>New here? <Link className={link} to={`/sign-up${query}`}>Create an account</Link></>}>
      <Discord next={next} />
      <form className="space-y-5" onSubmit={submit}>
        <Field label="Email">{(id) => <Input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Password">{(id) => <Input id={id} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        <Failure>{error}</Failure>
        <Button type="submit" className="w-full" disabled={busy}>Sign in</Button>
        {options?.passwordReset && <Link className="text-muted-foreground hover:text-foreground block text-center text-sm" to="/forgot">Forgot your password?</Link>}
        {options && !options.passwordReset && <p className="text-muted-foreground text-center text-xs text-pretty">Password reset isn't set up yet. If you're locked out, make a new account with another email and open your clan's invite link again.</p>}
      </form>
    </Frame>
  );
}

export function SignUpPage() {
  const { next, query, go } = useAfter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => { await signUp(name, email, password); await go(); });
  return (
    <Frame title="Create your account" foot={<>Have one already? <Link className={link} to={`/sign-in${query}`}>Sign in</Link></>}>
      <Discord next={next} />
      <form className="space-y-5" onSubmit={submit}>
        <Field label="Your name in the game">{(id) => <Input id={id} required maxLength={30} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Email" hint="Only for signing in. Your clan doesn't see it.">{(id) => <Input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Password" hint="8 characters or more">{(id) => <Input id={id} type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        <Failure>{error}</Failure>
        <Button type="submit" className="w-full" disabled={busy}>Create account</Button>
      </form>
    </Frame>
  );
}

export function ForgotPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { busy, error, submit } = useSubmit(async () => { await askForReset(email); setSent(true); });
  return (
    <Frame title="Reset your password" text={sent ? "If that address has an account, a link is on its way. It works for one hour." : "We'll email you a link to set a new one."} foot={<Link className={link} to="/sign-in">Back to sign in</Link>}>
      {!sent && (
        <form className="space-y-5" onSubmit={submit}>
          <Field label="Email">{(id) => <Input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Failure>{error}</Failure>
          <Button type="submit" className="w-full" disabled={busy}>Send the link</Button>
        </form>
      )}
    </Frame>
  );
}

export function ResetPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => { await resetPassword(token!, password); void navigate("/sign-in", { replace: true }); });
  if (!token) return <Frame title="This link doesn't work any more" text="Links last one hour and work once."><Button asChild className="w-full"><Link to="/forgot">Get a new link</Link></Button></Frame>;
  return (
    <Frame title="Set a new password">
      <form className="space-y-5" onSubmit={submit}>
        <Field label="New password" hint="8 characters or more">{(id) => <Input id={id} type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        <Failure>{error}</Failure>
        <Button type="submit" className="w-full" disabled={busy}>Save password</Button>
      </form>
    </Frame>
  );
}
