import { Gamepad2, LoaderCircle, RefreshCw, Unlink, UserPlus, UsersRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { GameClanView, GamePlayerRow } from "@shared/api";
import type { SkillKey } from "@shared/war/data";
import type { Resources } from "@shared/war/resources";
import { Field, Initials, SkillPicture } from "@/components/bits";
import { useCurrentClan } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useGameClan, useGamePlayer, useSend } from "@/lib/api";
import { useNow } from "@/lib/time";
import { ago, compact } from "@/lib/utils";

export const Busy = ({ children }: { children: React.ReactNode }) => (
  <span className="flex items-center gap-2" role="status"><LoaderCircle className="size-3.5 animate-spin" /> {children}</span>
);

export const Source = ({ children = "forgemaster.pro" }: { children?: React.ReactNode }) => (
  <a href="https://forgemaster.pro" target="_blank" rel="noreferrer" className="hover:text-foreground underline underline-offset-4">{children}</a>
);
/** Both ages: theirs, which is how old the numbers are, and ours. */
function Freshness({ of }: { of: { asOf: string | null; readAt: string } }) {
  const now = useNow();
  return <span>From <Source />{of.asOf && `, where it was updated ${ago(of.asOf, +now)}`}. Copied here {ago(of.readAt, +now)}.</span>;
}

export const STUCK = "forgemaster.pro isn't answering right now. This updates by itself once it does.";

function TieClan({ path }: { path: string }) {
  const [link, setLink] = useState("");
  const send = useSend({ done: "Looking up your clan" });
  return (
    <form className="max-w-xl" onSubmit={(e) => { e.preventDefault(); send.mutate({ path, method: "PUT", json: { id: link } }); }}>
      <Field label="Link to your clan on forgemaster.pro" hint={<>Find your clan on <a href="https://forgemaster.pro/live/find-clan.html" target="_blank" rel="noreferrer" className="underline underline-offset-4">forgemaster.pro</a>, open it, and copy the address from your browser.</>}>
        {(field) => (
          <div className="flex gap-2">
            <Input id={field} inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false} value={link} onChange={(e) => setLink(e.target.value)} />
            <Button type="submit" variant="secondary" disabled={!link.trim() || send.isPending}>Look it up</Button>
          </div>
        )}
      </Field>
    </form>
  );
}

/** For leaders, on Members: the clan as the game has it, and who is who. */
export function GameClanCard() {
  const clan = useCurrentClan();
  const { data } = useGameClan(clan.id, clan.leads);
  const refresh = useSend<GameClanView>({ onDone: (view) => { if (!view.updating && !view.buildsLeft) toast("This is the newest forgemaster.pro has."); } });
  const send = useSend();
  if (!data?.on) return null;
  const path = `/clans/${clan.id}/game`;
  const named = data.players.filter((p) => p.sameName);
  const strangers = data.players.filter((p) => !p.memberId && !p.sameName);
  const matched = data.players.filter((p) => p.memberId).length;
  const gone = data.gone.flatMap((id) => clan.members.find((m) => m.id === id)?.name ?? []);
  const reading = data.updating || data.buildsLeft > 0;
  return (
    <Card className="mb-6 gap-4" data-guide="game">
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5"><Gamepad2 className="text-muted-foreground size-4" /> {data.clan ? `${data.clan.name} in the game` : "Your clan in the game"}</CardTitle>
        <CardDescription className="min-h-5">
          {data.id === null ? "See your roster, ranks, power and builds from the game here." : data.missing ? "forgemaster.pro has no clan at this link." : (
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {data.clan && <Freshness of={data.clan} />}
              {reading && data.stuck && <span role="status">{STUCK}</span>}
              {reading && !data.stuck && <Busy>{data.updating ? "Updating the roster" : `Updating builds, ${data.buildsLeft} to go`}</Busy>}
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {data.id === null ? (
          <TieClan path={path} />
        ) : (
          <>
            {data.clan && (
              <p className="text-sm text-pretty">
                {matched} of {data.players.length} players are matched to a member here. Builds load for matched players.
                {data.clan.techPercent !== null && ` Clan tech is ${data.clan.techPercent}% done.`}
                {gone.length > 0 && ` ${gone.join(", ")} ${gone.length === 1 ? "isn't" : "aren't"} in the clan in the game any more.`}
              </p>
            )}
            {data.clan?.server && clan.server !== null && data.clan.server !== clan.server && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">forgemaster.pro has this clan on Server {data.clan.server}, and it's Server {clan.server} here. <Button type="button" size="sm" variant="secondary" disabled={send.isPending} onClick={() => send.mutate({ path: `/clans/${clan.id}`, method: "PATCH", json: { server: data.clan!.server } })}>Use {data.clan.server}</Button></p>
            )}
            <div className="flex flex-wrap gap-2">
              {named.length > 0 && <Button type="button" size="sm" disabled={send.isPending} onClick={() => send.mutate({ path: `${path}/match`, json: { match: named.map((p) => ({ playerId: p.id, memberId: p.sameName })) } })}><UsersRound /> Match {named.length} with the same name</Button>}
              {strangers.length > 0 && <Button type="button" size="sm" variant="secondary" disabled={send.isPending} onClick={() => send.mutate({ path: `${path}/match`, json: { add: strangers.map((p) => p.id) } })}><UserPlus /> Add {strangers.length} who {strangers.length === 1 ? "isn't" : "aren't"} here</Button>}
              {data.players.length > 0 && <Roster view={data} />}
              <Button type="button" size="sm" variant="outline" disabled={reading || refresh.isPending} onClick={() => refresh.mutate({ path: `${path}/refresh` })}><RefreshCw /> Refresh</Button>
              <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" disabled={send.isPending} onClick={() => send.mutate({ path, method: "PUT", json: { id: null } })}><Unlink /> Untie</Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Roster({ view }: { view: GameClanView }) {
  const clan = useCurrentClan();
  const now = useNow();
  const about = (p: GamePlayerRow) => [p.role, p.build?.forgeLevel && `forge ${p.build.forgeLevel}`, p.build?.asOf && `build from ${ago(p.build.asOf, +now)}`, p.hidden && "build not shown"].filter(Boolean).join(", ");
  return (
    <Dialog>
      <DialogTrigger asChild><Button type="button" size="sm" variant="outline">See the roster</Button></DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{view.clan?.name} in the game</DialogTitle>
          <DialogDescription>Strongest first. From <Source />, not from what members saved.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y">
          {[...view.players].sort((a, b) => (b.power ?? 0) - (a.power ?? 0)).map((p) => {
            const member = clan.members.find((m) => m.id === p.memberId);
            return (
              <li key={p.id} className="flex items-center gap-3 py-3">
                <Initials name={p.name} className="size-8" />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block truncate font-medium">{p.name}{member && member.name !== p.name && <span className="text-muted-foreground font-normal"> is {member.name} here</span>}</span>
                  <span className="text-muted-foreground block text-xs">{about(p)}</span>
                  {p.build && p.build.skills.length > 0 && <span className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">{p.build.skills.map((s) => <span key={s.name} className="flex items-center gap-1.5">{s.key && <SkillPicture skill={s.key} className="size-5" />}{s.name} {s.level}</span>)}</span>}
                </span>
                <span className="text-right text-sm tabular-nums">
                  {p.power !== null && <span className="block font-medium">{compact(p.power)}</span>}
                  {!member && <span className="text-muted-foreground block text-xs">Not matched</span>}
                </span>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** On a resources page: where the game says something else than the form. Nothing changes until they press the button. */
export function GameBuildCard({ memberId, own, r, onFill }: { memberId: string; own: boolean; r: Resources; onFill: (changes: Partial<Resources>) => void }) {
  const clan = useCurrentClan();
  const { data } = useGamePlayer(clan.id, memberId);
  const send = useSend();
  const [pick, setPick] = useState("");
  // Nothing to offer until a leader ties the clan.
  if (!data?.on || (data.id === null && data.choices.length === 0)) return null;
  const path = `/clans/${clan.id}/game/members/${memberId}`;
  const { build } = data;
  const differs: { skill?: SkillKey; what: string; game: number; here: number | null }[] = [];
  const changes: Partial<Resources> = {};
  if (build?.forgeLevel && build.forgeLevel !== r.forgeLevel) {
    differs.push({ what: "Forge level", game: build.forgeLevel, here: r.forgeLevel });
    changes.forgeLevel = build.forgeLevel;
  }
  for (const { key, name, level } of build?.skills ?? []) {
    if (key === null || r.ownedSkills[key].level === level) continue;
    differs.push({ skill: key, what: name, game: level, here: r.ownedSkills[key].level });
    changes.ownedSkills = { ...(changes.ownedSkills ?? r.ownedSkills), [key]: { ...r.ownedSkills[key], level } };
  }
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5"><Gamepad2 className="text-muted-foreground size-4" /> {build ? `${build.name} in the game` : "From the game"}</CardTitle>
        <CardDescription>
          {data.id === null ? `Forge level and equipped skills can come from the game. ${own ? "You" : "They"} still enter what's in stock.` : data.missing ? <><Source /> doesn't show this player.</> : build ? <Freshness of={build} /> : data.stuck ? STUCK : <Busy>Loading this build</Busy>}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {data.id === null ? (
          <Field label={own ? "Which player are you?" : "Which player is this?"}>
            {(field) => (
              // Not a form of its own: it stands inside one.
              <div className="flex max-w-md gap-2">
                <NativeSelect id={field} className="flex-1" value={pick} onChange={(e) => setPick(e.target.value)}>
                  <option value="">Pick a name</option>
                  {[...data.choices].sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </NativeSelect>
                <Button type="button" variant="secondary" disabled={!pick || send.isPending} onClick={() => send.mutate({ path, method: "PUT", json: { id: pick } })}>Match</Button>
              </div>
            )}
          </Field>
        ) : (
          <>
            {build && differs.length === 0 && <p>It matches what's entered here.</p>}
            {differs.length > 0 && (
              <ul className="space-y-1.5">
                {differs.map((d) => <li key={d.what} className="flex items-center gap-2">{d.skill && <SkillPicture skill={d.skill} />}<span>{d.what} is <span className="font-medium tabular-nums">{d.game}</span> in the game, and <span className="tabular-nums">{d.here ?? "blank"}</span> here.</span></li>)}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              {differs.length > 0 && <Button type="button" size="sm" variant="secondary" onClick={() => onFill(changes)}>Use the game's {differs.length === 1 ? "number" : "numbers"}</Button>}
              <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" disabled={send.isPending} onClick={() => send.mutate({ path, method: "PUT", json: { id: null } })}><Unlink /> {own ? "Not me" : "Not them"}</Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
