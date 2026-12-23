import { Copy, Crown, Leaf, Link2, MessageSquareText, MoreHorizontal, PencilLine, ShieldCheck, ShieldOff, Trash2, UserMinus, UserPlus, UsersRound } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { skillUpgrades } from "@shared/war/engine";
import type { Invite, Member, MemberResources, Role } from "@shared/api";
import { MAX_CLAN_MEMBERS, RARITIES, skillCost, SKILLS, type Rarity } from "@shared/war/data";
import { leftBlank, oldSkillTotals, skillTotal, totalOf, type ResourceGroup, type Resources } from "@shared/war/resources";
import { EggPicture, GROUP_ICON, Initials, Loading, PageHeader, Problem, RARITY_DOT, RoleBadge, rarityName, SkillPicture } from "@/components/bits";
import { GameClanCard } from "@/components/game";
import { useCurrentClan } from "@/components/shell";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { runtime, useAllResources, useInvites, useSend } from "@/lib/api";
import { useNow } from "@/lib/time";
import { ago, cn, compact, full } from "@/lib/utils";

const eggCount = (r: Resources) => (totalOf(r.eggs) === null && r.slots.length === 0 ? null : (totalOf(r.eggs) ?? 0) + r.slots.length);
type Column = { label: string; short?: string; icon?: ResourceGroup; read: (r: Resources) => number | null };
const COLUMNS: Column[] = [
  { label: "Tickets", icon: "tickets", read: (r) => r.tickets },
  { label: "Skills", icon: "skillUpgrades", read: skillTotal },
  { label: "Eggshells", icon: "eggshells", read: (r) => r.eggshells },
  { label: "Eggs", icon: "eggs", read: eggCount },
  { label: "Pets", icon: "pets", read: (r) => totalOf(r.pets) },
  { label: "Winders", icon: "winders", read: (r) => r.winders },
  { label: "Mounts", icon: "mounts", read: (r) => totalOf(r.mounts) },
  { label: "Hammers", icon: "hammers", read: (r) => r.hammers },
  { label: "Tech vials", icon: "tech", read: (r) => r.vials },
  { label: "Coins", icon: "coins", read: (r) => r.coins },
  { label: "Gems", icon: "gems", read: (r) => r.gems },
  { label: "Green vials", short: "Green", read: (r) => r.greenVials },
];
/** Blank isn't zero: the member didn't say. */
const amount = (value: number | null) => (value === null ? "?" : compact(value));

type Sort = "name" | "updated" | number;

export function MembersPage() {
  const clan = useCurrentClan();
  const { data, error, refetch } = useAllResources(clan.id, clan.leads);
  return (
    <>
      <PageHeader title="Members" action={clan.leads && <div className="flex flex-wrap gap-2"><AddPlayers /><InviteDialog /></div>}>
        {clan.members.length} of {MAX_CLAN_MEMBERS} places taken.{clan.leads ? " Tap a name to see everything they have." : " Only your leaders can see what each person has."}
      </PageHeader>
      {clan.leads && <GameClanCard />}
      {clan.leads ? (
        error && !data ? <Problem message={error.message} retry={() => void refetch()} /> : data ? <Stockpiles resources={data} /> : <Loading />
      ) : (
        <Card className="py-0" data-guide="list">
          <ul className="divide-y">
            {clan.members.map((m) => (
              <li key={m.id} className="flex items-center gap-4 px-5 py-3.5">
                <Initials name={m.name} />
                <span className="min-w-0 flex-1 truncate font-medium">{m.name}{m.id === clan.memberId && <span className="text-muted-foreground font-normal"> (you)</span>}</span>
                <RoleBadge role={m.role} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Stockpiles({ resources }: { resources: MemberResources[] }) {
  const clan = useCurrentClan();
  const now = useNow();
  const [sort, setSort] = useState<Sort>("name");
  const [open, setOpen] = useState<string | null>(null);
  const byId = new Map(resources.map((r) => [r.memberId, r]));
  const rows = clan.members
    .flatMap((member) => (byId.has(member.id) ? [{ member, saved: byId.get(member.id)! }] : []))
    .sort((a, b) => {
      if (sort === "updated") return (b.saved.updatedAt ?? "").localeCompare(a.saved.updatedAt ?? "");
      if (sort === "name") return a.member.name.localeCompare(b.member.name);
      return (COLUMNS[sort].read(b.saved.data) ?? -1) - (COLUMNS[sort].read(a.saved.data) ?? -1);
    });
  const known = rows.filter((r) => r.saved.updatedAt);
  const total = (i: number) => known.reduce((sum, r) => sum + (COLUMNS[i].read(r.saved.data) ?? 0), 0);
  const shown = rows.find((r) => r.member.id === open);
  const head = (key: Sort, label: React.ReactNode, className?: string) => (
    <TableHead className={className} aria-sort={sort === key ? "descending" : undefined}>
      <button type="button" className={cn("hover:text-foreground focus-visible:ring-ring/50 rounded-sm outline-none focus-visible:ring-[3px]", sort === key && "text-foreground")} onClick={() => setSort(key)}>{label}</button>
    </TableHead>
  );

  return (
    <>
      {/* Phones get one card a person. The table needs the room of a computer. */}
      <div className="space-y-3 md:hidden" data-guide="list">
        <Card className="gap-4 py-5">
          <CardHeader><CardTitle>The whole clan</CardTitle></CardHeader>
          <CardContent><Amounts values={COLUMNS.map((c, i) => ({ ...c, value: total(i) }))} /></CardContent>
        </Card>
        {rows.map(({ member, saved }) => (
          <Card key={member.id} className="gap-0 py-0">
            <div className="flex items-center gap-1 pr-2">
              <button type="button" className="focus-visible:ring-ring/50 flex min-w-0 flex-1 items-center gap-3 rounded-xl p-4 text-left outline-none focus-visible:ring-[3px]" onClick={() => setOpen(member.id)}>
                <Initials name={member.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{member.name}</span>
                  <span className="text-muted-foreground block text-xs">{saved.updatedAt ? `Updated ${ago(saved.updatedAt, +now)}` : "No numbers yet"}{!member.onSite && ", not on the site"}</span>
                </span>
                {saved.data.notes && <NoteIcon />}
                <RoleBadge role={member.role} />
              </button>
              <MemberMenu member={member} />
            </div>
          </Card>
        ))}
      </div>

      <Card className="hidden gap-0 overflow-hidden py-0 md:flex" data-guide="list">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {head("name", "Member", "bg-card sticky left-0 z-10")}
              {COLUMNS.map((c, i) => <Head key={c.label} label={c.label}>{head(i, c.short ?? c.label, "px-1.5 text-right")}</Head>)}
              {head("updated", "Updated", "text-right")}
              <TableHead className="bg-card sticky right-0 w-0"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ member, saved }) => (
              <TableRow key={member.id} className="group">
                <TableCell className="bg-card group-hover:bg-muted sticky left-0 z-10 transition-colors">
                  <button type="button" className="focus-visible:ring-ring/50 flex items-center gap-3 rounded-md text-left outline-none focus-visible:ring-[3px]" onClick={() => setOpen(member.id)}>
                    <Initials name={member.name} className="size-8" />
                    <span className="max-w-40 truncate font-medium underline-offset-4 group-hover:underline">{member.name}</span>
                    <RoleIcon role={member.role} />
                    {saved.data.notes && <NoteIcon />}
                  </button>
                </TableCell>
                {COLUMNS.map((c) => {
                  const value = c.read(saved.data);
                  return <TableCell key={c.label} className={cn("px-1.5 text-right whitespace-nowrap tabular-nums", (!saved.updatedAt || !value) && "text-muted-foreground/60")} title={value === null ? "Left blank" : full(value)}>{saved.updatedAt ? amount(value) : "–"}</TableCell>;
                })}
                <TableCell className="text-muted-foreground text-right whitespace-nowrap">{ago(saved.updatedAt, +now)}</TableCell>
                <TableCell className="bg-card group-hover:bg-muted sticky right-0 py-1 pr-3 pl-1 transition-colors"><MemberMenu member={member} /></TableCell>
              </TableRow>
            ))}
            <TableRow className="bg-muted/50 hover:bg-muted/50 font-medium">
              <TableCell className="bg-muted sticky left-0 z-10">Whole clan <span className="text-muted-foreground block text-xs font-normal">{known.length} of {rows.length} filled in</span></TableCell>
              {COLUMNS.map((c, i) => <TableCell key={c.label} className="px-2 text-right whitespace-nowrap tabular-nums" title={full(total(i))}>{compact(total(i))}</TableCell>)}
              <TableCell colSpan={2} />
            </TableRow>
          </TableBody>
        </Table>
      </Card>

      <Dialog open={Boolean(shown)} onOpenChange={(next) => !next && setOpen(null)}>
        {shown && <Detail member={shown.member} saved={shown.saved} now={+now} onRemoved={() => setOpen(null)} />}
      </Dialog>
    </>
  );
}
/** The table has no room for the word, so the shield and crown carry it. */
function RoleIcon({ role }: { role: Role }) {
  if (role === "member") return null;
  const Icon = role === "owner" ? Crown : ShieldCheck;
  const word = role === "owner" ? "Owner" : "Leader";
  return <span title={word} className={role === "owner" ? "text-primary" : "text-muted-foreground"}><Icon className="size-4" aria-hidden="true" /><span className="sr-only">{word}</span></span>;
}
const NoteIcon = () => <span title="Left a note" className="text-muted-foreground"><MessageSquareText className="size-4" aria-hidden="true" /><span className="sr-only">Left a note</span></span>;
const Head = ({ children }: { label: string; children: React.ReactNode }) => children;

function Amounts({ values }: { values: (Omit<Column, "read"> & { value: number | null })[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
      {values.map(({ label, icon, value }) => {
        const Icon = icon ? GROUP_ICON[icon] : Leaf;
        return (
          <div key={label} className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground flex min-w-0 items-center gap-2"><Icon className="size-4 shrink-0" /> <span className="truncate">{label}</span></dt>
            <dd className="font-medium whitespace-nowrap tabular-nums">{amount(value)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** What someone has of each rarity. Shows nothing when they have none. */
function Pills({ title, items }: { title: string; items: { rarity: Rarity; text: string; picture?: React.ReactNode }[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="mb-2.5 text-sm font-medium">{title}</h3>
      <ul className="flex flex-wrap gap-2 text-sm">
        {items.map(({ rarity, text, picture }, i) => (
          <li key={i} className={cn("bg-muted flex items-center gap-2 rounded-full px-3 py-1.5", picture && "py-1 pl-2")}>{picture ?? <span className={cn("size-2 rounded-full", RARITY_DOT[rarity])} />} {text}</li>
        ))}
      </ul>
    </div>
  );
}
const counted = (counts: Record<Rarity, number | null>) => RARITIES.filter((x) => counts[x]).map((rarity) => ({ rarity, text: `${full(counts[rarity]!)} ${rarityName(rarity)}` }));

function Detail({ member, saved, now, onRemoved }: { member: Member; saved: MemberResources; now: number; onRemoved: () => void }) {
  const clan = useCurrentClan();
  const [removing, setRemoving] = useState(false);
  const r = saved.data;
  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-3"><Initials name={member.name} /> <span className="min-w-0">{member.name}</span></DialogTitle>
        <DialogDescription>
          {saved.updatedAt ? `Updated ${ago(saved.updatedAt, now)}${saved.reportedBy ? ` by ${saved.reportedBy}` : ""}.` : "No numbers yet."}{!member.onSite && " Hasn't joined the site."}
        </DialogDescription>
      </DialogHeader>
      {saved.updatedAt && (
        <div className="space-y-6">
          {r.notes && <p className="bg-muted rounded-lg px-4 py-3 text-sm whitespace-pre-wrap">{r.notes}</p>}
          <Amounts values={[...COLUMNS.map((c) => ({ ...c, value: c.read(r) })), { label: "Dungeon keys", icon: "keys", value: r.keys }, { label: "Skill upgrades", icon: "skillUpgrades", value: leftBlank(r).includes("skillUpgrades") ? null : skillUpgrades(r) }]} />
          <Pills
            title="Skills"
            items={[
              ...SKILLS.filter((s) => r.ownedSkills[s.key].level !== null || r.ownedSkills[s.key].copies !== null).map((s) => {
                const { level, copies } = r.ownedSkills[s.key];
                return { rarity: s.rarity, picture: <SkillPicture skill={s.key} />, text: `${s.name} ${level === null ? "" : `Lv. ${level}, `}${copies === null ? "copies not given" : `${full(copies)}${level === null ? "" : `/${skillCost(level)}`}`}` };
              }),
              ...oldSkillTotals(r).map((x) => ({ rarity: x, text: `${full(r.skills[x].count!)} ${rarityName(x)} in all` })),
            ]}
          />
          <Pills
            title="Unhatched eggs"
            items={[
              ...counted(r.eggs).map((x) => ({ ...x, picture: <EggPicture rarity={x.rarity} /> })),
              ...r.slots.map((s) => {
                const left = Math.max(0, s.hoursLeft - (now - Date.parse(saved.updatedAt!)) / 3_600_000);
                return { rarity: s.rarity, picture: <EggPicture rarity={s.rarity} />, text: `${rarityName(s.rarity)} hatching, ${left === 0 ? "ready" : `${left < 1 ? "under 1" : Math.round(left)}h left`}` };
              }),
            ]}
          />
          <Pills title="Hatched pets" items={counted(r.pets)} />
          <Pills title="Mounts" items={counted(r.mounts)} />
          <dl className="text-muted-foreground grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm">
            <dt>Tickets for 5 skill summons</dt><dd className="text-foreground text-right tabular-nums">{r.ticketsPer5 ?? "?"}</dd>
            <dt>Winders for 1 mount summon</dt><dd className="text-foreground text-right tabular-nums">{r.windersPerMount ?? "?"}</dd>
            <dt>Extra egg chance</dt><dd className="text-foreground text-right tabular-nums">{r.tech.extraEgg}%</dd>
            <dt>Extra mount chance</dt><dd className="text-foreground text-right tabular-nums">{r.tech.extraMount}%</dd>
            <dt>Forge level</dt><dd className="text-foreground text-right tabular-nums">{r.forgeLevel}</dd>
            <dt>Tech tier</dt><dd className="text-foreground text-right">{["I", "II", "III", "IV", "V", "VI"][r.techTier - 1]}</dd>
          </dl>
        </div>
      )}
      {member.id !== clan.memberId && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline" className="sm:flex-1"><Link to={`/c/${clan.id}/members/${member.id}`}><PencilLine /> Fill in for {member.name}</Link></Button>
          {mayRemove(clan, member) && <Button variant="outline" className="text-destructive" onClick={() => setRemoving(true)}><UserMinus /> Remove from clan</Button>}
        </div>
      )}
      <ConfirmMember member={member} ask={removing ? "remove" : null} onClose={() => setRemoving(false)} onRemoved={onRemoved} />
    </DialogContent>
  );
}

/** For players who are in the clan but haven't made an account here. */
function AddPlayers() {
  const clan = useCurrentClan();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const names = [...new Set(text.split(/[\n,]/).map((n) => n.trim()).filter(Boolean))];
  const send = useSend({ done: "Added. You can fill in their numbers now.", onDone: () => { setOpen(false); setText(""); } });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline" data-guide="add"><UsersRound /> Add players</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add players who aren't on the site</DialogTitle>
          <DialogDescription>Leaders can fill in for them. When someone joins with your invite under the same name, this becomes theirs, numbers and all.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send.mutate({ path: `/clans/${clan.id}/members`, json: { names } }); }}>
          <div className="space-y-2">
            <Label htmlFor="player-names">Names in the game, one on each line</Label>
            <Textarea id="player-names" rows={7} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" disabled={names.length === 0 || send.isPending}>{names.length > 1 ? `Add ${names.length} players` : "Add player"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MemberMenu({ member }: { member: Member }) {
  const clan = useCurrentClan();
  const [ask, setAsk] = useState<"remove" | "owner" | null>(null);
  const send = useSend();
  const navigate = useNavigate();
  const path = `/clans/${clan.id}/members/${member.id}`;
  const owner = clan.role === "owner";
  const removable = mayRemove(clan, member);
  if (member.id === clan.memberId) return <span className="block size-9" />;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" data-guide="manage" aria-label={`Manage ${member.name}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => navigate(`/c/${clan.id}/members/${member.id}`)}><PencilLine /> Fill in for them</DropdownMenuItem>
          {owner && member.onSite && (member.role === "member" ? (
            <DropdownMenuItem onSelect={() => send.mutate({ path, method: "PATCH", json: { role: "leader" } }, { onSuccess: () => toast.success(`${member.name} is a leader now`) })}><ShieldCheck /> Make a leader</DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => send.mutate({ path, method: "PATCH", json: { role: "member" } }, { onSuccess: () => toast.success(`${member.name} is a member again`) })}><ShieldOff /> Remove as leader</DropdownMenuItem>
          ))}
          {owner && member.onSite && <DropdownMenuItem onSelect={() => setAsk("owner")}><Crown /> Make the owner</DropdownMenuItem>}
          {removable && <DropdownMenuSeparator />}
          {removable && <DropdownMenuItem variant="destructive" onSelect={() => setAsk("remove")}><UserMinus /> Remove from clan</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmMember member={member} ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}

export const mayRemove = (clan: { role: Role; memberId: string; leads: boolean }, member: Member) =>
  member.id !== clan.memberId && (clan.role === "owner" ? member.role !== "owner" : clan.leads && member.role === "member");

/** The last look before someone is removed, or made the owner. */
export function ConfirmMember({ member, ask, onClose, onRemoved }: { member: Member; ask: "remove" | "owner" | null; onClose: () => void; onRemoved?: () => void }) {
  const clan = useCurrentClan();
  // Keeps its words while it closes.
  const [last, setLast] = useState(ask);
  if (ask && ask !== last) setLast(ask);
  // These run on the hook, because a removed member's row is gone before the call is over.
  const send = useSend({ done: last === "owner" ? `${member.name} owns the clan now` : `${member.name} was removed`, onDone: () => last === "remove" && onRemoved?.() });
  const path = `/clans/${clan.id}/members/${member.id}`;
  const go = () => send.mutate(last === "owner" ? { path: `${path}/owner` } : { path, method: "DELETE" });
  return (
    <AlertDialog open={ask !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{last === "owner" ? `Make ${member.name} the owner?` : `Remove ${member.name}?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {last === "owner"
              ? `${member.name} will run ${clan.name} from now on. You'll stay on as a leader, and only they can give it back.`
              : `${member.onSite ? "They lose access to the clan right away, and their" : "Their"} saved numbers are deleted. They can join again with an invite link that still works.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep as is</AlertDialogCancel>
          <AlertDialogAction className={last === "remove" ? buttonVariants({ variant: "destructive" }) : undefined} onClick={go}>{last === "owner" ? `Make ${member.name} the owner` : "Remove"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export const inviteLink = (code: string) => `${runtime.demo ? "https://warchest.example" : window.location.origin}/join/${code}`;

function InviteDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild><Button data-guide="invite"><UserPlus /> Invite members</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite members</DialogTitle>
          <DialogDescription>Anyone with the link can join as a member for 7 days. Post it only where your clan can see it.</DialogDescription>
        </DialogHeader>
        <InviteList />
      </DialogContent>
    </Dialog>
  );
}

function InviteList() {
  const clan = useCurrentClan();
  const { data } = useInvites(clan.id);
  const send = useSend<Invite>();
  const copy = (code: string) =>
    navigator.clipboard.writeText(inviteLink(code)).then(() => toast.success("Link copied"), () => toast.error("Your browser blocked copying. Select the link instead."));
  if (!data) return <Loading />;
  return (
    <div className="space-y-4">
      {data.map((invite) => (
        <div key={invite.id} className="space-y-1.5">
          <div className="flex gap-2">
            <Input readOnly value={inviteLink(invite.code)} aria-label="Invite link" onFocus={(e) => e.target.select()} />
            <Button size="icon" aria-label="Copy link" onClick={() => void copy(invite.code)}><Copy /></Button>
            <Button size="icon" variant="ghost" aria-label="Turn off link" onClick={() => send.mutate({ path: `/clans/${clan.id}/invites/${invite.id}`, method: "DELETE" })}><Trash2 /></Button>
          </div>
          <p className="text-muted-foreground text-xs">Works until {new Date(invite.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}. {invite.uses === 0 ? "Nobody has used it yet." : `Used ${invite.uses} ${invite.uses === 1 ? "time" : "times"}.`}</p>
        </div>
      ))}
      <Button variant={data.length ? "outline" : "default"} className="w-full" disabled={send.isPending} onClick={() => send.mutate({ path: `/clans/${clan.id}/invites`, json: {} })}><Link2 /> Make {data.length ? "another" : "an invite"} link</Button>
    </div>
  );
}
