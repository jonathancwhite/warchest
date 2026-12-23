import { ArrowRight, LogOut } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Field, Logo, RoleBadge } from "@/components/bits";
import { ThemeButton } from "@/components/shell";
import { ServerInput } from "@/components/server";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { runtime, useMe, useSend } from "@/lib/api";
import { deleteAccount, signOut } from "@/lib/session";

export function ClansPage() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [tag, setTag] = useState("");
  const [server, setServer] = useState<number | null>(null);
  const [playerName, setPlayerName] = useState(me?.user?.name ?? "");
  const [code, setCode] = useState("");
  const create = useSend<{ id: string }>({ onDone: ({ id }) => void navigate(`/c/${id}`) });
  const clans = me?.clans ?? [];
  return (
    <div className="mx-auto max-w-4xl px-4 py-5 sm:px-6">
      <header className="mb-10 flex items-center justify-between">
        <Link to="/"><Logo /></Link>
        <div className="flex gap-1">
          <ThemeButton />
          <Button variant="ghost" onClick={() => void signOut()}><LogOut /> Sign out</Button>
        </div>
      </header>
      {clans.length > 0 && (
        <section className="mb-10">
          <h1 className="mb-4 text-2xl font-semibold tracking-tight">Your clans</h1>
          <Card className="py-0">
            <ul className="divide-y">
              {clans.map((c) => (
                <li key={c.id}>
                  <Link to={`/c/${c.id}`} className="hover:bg-accent/50 flex items-center gap-4 px-5 py-4">
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="text-muted-foreground text-sm">{c.server !== null && `Server ${c.server} · `}{c.members} {c.members === 1 ? "member" : "members"}</span></span>
                    <RoleBadge role={c.role} />
                    <ArrowRight className="text-muted-foreground size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
      <h2 className="mb-4 text-2xl font-semibold tracking-tight">{clans.length ? "Add another" : `Welcome, ${me?.user?.name}`}</h2>
      <div className="grid items-start gap-6 md:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader><CardTitle>Start a clan</CardTitle><CardDescription>You'll be its owner. You can appoint leaders once people have joined.</CardDescription></CardHeader>
          <CardContent>
            <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); create.mutate({ path: "/clans", json: { name, tag, server, playerName } }); }}>
              <div className="grid grid-cols-[1fr_6rem] gap-3">
                <Field label="Clan name">{(id) => <Input id={id} required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
                <Field label="Short tag">{(id) => <Input id={id} maxLength={8} placeholder="Optional" value={tag} onChange={(e) => setTag(e.target.value)} />}</Field>
              </div>
              <div className="grid grid-cols-[1fr_6rem] gap-3">
                <Field label="Your name in the game">{(id) => <Input id={id} required maxLength={30} value={playerName} onChange={(e) => setPlayerName(e.target.value)} />}</Field>
                <Field label="Server">{(id) => <ServerInput id={id} value={server} onChange={setServer} />}</Field>
              </div>
              <Button type="submit" disabled={create.isPending}>Start clan</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Join a clan</CardTitle><CardDescription>Open the link your leader sent, or type its code.</CardDescription></CardHeader>
          <CardContent>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const last = code.trim().split("/").pop(); if (last) void navigate(`/join/${encodeURIComponent(last)}`); }}>
              <Input aria-label="Invite code or link" required placeholder="Code or link" value={code} onChange={(e) => setCode(e.target.value)} />
              <Button type="submit" variant="secondary">Next</Button>
            </form>
          </CardContent>
        </Card>
      </div>
      {!runtime.demo && <footer className="mt-12"><DeleteAccount /></footer>}
    </div>
  );
}

function DeleteAccount() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await deleteAccount(password);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  };
  return (
    <Dialog>
      <DialogTrigger asChild><Button variant="link" className="text-muted-foreground px-0">Delete my account</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription>You leave every clan, and the numbers you saved are deleted. This can't be undone.</DialogDescription>
        </DialogHeader>
        <form className="space-y-5" onSubmit={submit}>
          <Field label="Your password" error={error || undefined}>{(id) => <Input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
          <Button type="submit" variant="destructive" className="w-full" disabled={busy}>Delete my account</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
