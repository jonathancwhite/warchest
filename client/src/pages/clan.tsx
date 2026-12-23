import { useState } from "react";
import { useNavigate } from "react-router";
import { ACTIONS, ACTION_KEYS, CLAN_TECH, WAR_DAYS, type ActionKey, type WarDay } from "@shared/war/data";
import type { ClanTech } from "@shared/war/engine";
import { ACTION_ICON, Field, NumberInput, PageHeader } from "@/components/bits";
import { useCurrentClan } from "@/components/shell";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useSend } from "@/lib/api";

const bonus = (level = 0) => Math.min(level, CLAN_TECH.maxLevel) * CLAN_TECH.percentPerLevel + Math.max(0, level - CLAN_TECH.maxLevel) * CLAN_TECH.percentPerExtraLevel;

export function ClanPage() {
  const clan = useCurrentClan();
  return (
    <>
      <PageHeader title={clan.name}>{clan.role === "owner" ? "You own this clan." : clan.leads ? "You're a leader here." : "You're a member here."}</PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Tech key={JSON.stringify(clan.tech)} />
        <div className="space-y-6">
          <PlayerName key={clan.memberId} />
          {clan.role === "owner" && <Details key={clan.name + clan.tag} />}
          <Leave />
        </div>
      </div>
    </>
  );
}

function Tech() {
  const clan = useCurrentClan();
  const [tech, setTech] = useState<ClanTech>(clan.tech);
  const send = useSend({ done: "Clan tech saved" });
  const changed = JSON.stringify(tech) !== JSON.stringify(clan.tech);
  const row = (id: string, label: React.ReactNode, level: number, change: (v: number) => void) => (
    <div key={id} className="flex items-center gap-3 py-2">
      <label htmlFor={id} className="flex min-w-0 flex-1 items-center gap-2.5 text-sm">{label}</label>
      <span className="text-muted-foreground w-12 text-right text-sm tabular-nums">+{bonus(level)}%</span>
      <div className="w-18"><NumberInput id={id} max={200} disabled={!clan.leads} value={level} onChange={change} /></div>
    </div>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Clan tech</CardTitle>
        <CardDescription>
          The levels from your clan's tech tree in the game. Each one is 4%, and the action and day bonuses add up. The tree resets every 8 weeks, so check it after a reset.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate({ path: `/clans/${clan.id}`, method: "PATCH", json: { tech } });
          }}
        >
          <div className="grid gap-x-10 gap-y-6 sm:grid-cols-[1.35fr_1fr]">
            <div>
              <h3 className="mb-1 text-sm font-medium">War points from</h3>
              {ACTION_KEYS.map((key: ActionKey) => {
                const Icon = ACTION_ICON[key];
                return row(`action-${key}`, <><Icon className="text-muted-foreground size-4 shrink-0" /> {ACTIONS[key].label}</>, tech.actions[key] ?? 0, (v) => setTech((t) => ({ ...t, actions: { ...t.actions, [key]: v } })));
              })}
            </div>
            <div>
              <h3 className="mb-1 text-sm font-medium">War days</h3>
              {WAR_DAYS.map((day: WarDay) => row(`day-${day}`, `Day ${day}`, tech.days[day] ?? 0, (v) => setTech((t) => ({ ...t, days: { ...t.days, [day]: v } }))))}
            </div>
          </div>
          {clan.leads ? <Button type="submit" className="mt-6" disabled={!changed || send.isPending}>Save clan tech</Button> : <p className="text-muted-foreground mt-4 text-sm">Leaders keep these up to date.</p>}
        </form>
      </CardContent>
    </Card>
  );
}

function PlayerName() {
  const clan = useCurrentClan();
  const current = clan.members.find((m) => m.id === clan.memberId)?.name ?? "";
  const [name, setName] = useState(current);
  const send = useSend({ done: "Name saved" });
  return (
    <Card>
      <CardHeader><CardTitle>Your name in this clan</CardTitle><CardDescription>Use your name in the game, so your leaders know who you are.</CardDescription></CardHeader>
      <CardContent>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send.mutate({ path: `/clans/${clan.id}/me`, method: "PATCH", json: { playerName: name } }); }}>
          <Input aria-label="Your name in this clan" required maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={!name.trim() || name === current || send.isPending}>Save</Button>
        </form>
      </CardContent>
    </Card>
  );
}

function Details() {
  const clan = useCurrentClan();
  const [name, setName] = useState(clan.name);
  const [tag, setTag] = useState(clan.tag);
  const send = useSend({ done: "Clan saved" });
  return (
    <Card>
      <CardHeader><CardTitle>Clan details</CardTitle></CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send.mutate({ path: `/clans/${clan.id}`, method: "PATCH", json: { name, tag } }); }}>
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <Field label="Name">{(id) => <Input id={id} required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
            <Field label="Short tag">{(id) => <Input id={id} maxLength={8} value={tag} onChange={(e) => setTag(e.target.value)} />}</Field>
          </div>
          <Button type="submit" variant="secondary" disabled={!name.trim() || (name === clan.name && tag === clan.tag) || send.isPending}>Save</Button>
        </form>
      </CardContent>
    </Card>
  );
}

function Leave() {
  const clan = useCurrentClan();
  const navigate = useNavigate();
  const owner = clan.role === "owner";
  const send = useSend({ done: owner ? "Clan deleted" : "You left the clan", onDone: () => void navigate("/clans", { replace: true }) });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{owner ? "Delete this clan" : "Leave this clan"}</CardTitle>
        <CardDescription>{owner ? "Removes every member, their numbers and all plans, for good. To step down instead, make someone else the owner on the Members page." : "Your saved numbers here are deleted. You can join again with an invite."}</CardDescription>
      </CardHeader>
      <CardContent>
        <AlertDialog>
          <AlertDialogTrigger asChild><Button variant="outline" className="text-destructive">{owner ? "Delete clan" : "Leave clan"}</Button></AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{owner ? `Delete ${clan.name}?` : `Leave ${clan.name}?`}</AlertDialogTitle>
              <AlertDialogDescription>{owner ? "This can't be undone." : "Your leaders won't see your numbers any more."}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Stay</AlertDialogCancel>
              <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => send.mutate(owner ? { path: `/clans/${clan.id}`, method: "DELETE" } : { path: `/clans/${clan.id}/leave` })}>{owner ? "Delete clan" : "Leave clan"}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
