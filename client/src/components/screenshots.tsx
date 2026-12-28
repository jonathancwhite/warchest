import { ImageUp, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { MAX_FORGE_LEVEL, MAX_SKILL_LEVEL, RARITIES, SKILLS, skillCost, type Rarity, type SkillKey } from "@shared/war/data";
import type { Resources } from "@shared/war/resources";
import { fill, gather, type Draft, type Found, type FoundMounts, type FoundPets, type FoundSkill, type ShotField } from "@shared/shot/fill";
import { MIN_WIDTH, READ_WIDTH, readShot, type Shot } from "@shared/shot/read";
import { RARITY_DOT, rarityName, SkillPicture, StockInput } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

const FIELD: Record<ShotField, { label: string; max?: number; decimals?: boolean }> = {
  coins: { label: "Coins" },
  gems: { label: "Gems" },
  hammers: { label: "Hammers" },
  tickets: { label: "Skill tickets" },
  ticketsPer5: { label: "Tickets for 5 skill summons", decimals: true },
  eggshells: { label: "Eggshells" },
  winders: { label: "Clock Winders" },
  windersPerMount: { label: "Winders for 1 mount summon", decimals: true },
  forgeLevel: { label: "Forge level", max: MAX_FORGE_LEVEL },
  forgeHoursLeft: { label: "Forge upgrade, hours left", decimals: true },
};
const SCREENS = [
  ["Main screen", "coins, gems, hammers, forge level and its timer"],
  ["Skills", "every level and copy, tickets and their price"],
  ["Pets", "eggshells, gems, and hatching slots when all four are empty"],
  ["Pet upgrade", "how many pets you have to merge. Open a pet, tap Upgrade, then tap every tier so each shows its number. Close the window after, because pressing Upgrade again merges them"],
  ["Mounts", "winders, their price, and every mount when the whole list fits in the picture"],
] as const;

type Picture = { data: ImageData; canvas: HTMLCanvasElement };
async function open(file: File): Promise<Picture | "small" | "broken"> {
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) return "broken";
  if (image.width < MIN_WIDTH) return "small";
  const scale = Math.min(1, READ_WIDTH / image.width);
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  c.imageSmoothingQuality = "high";
  c.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return { canvas, data: c.getImageData(0, 0, canvas.width, canvas.height) };
}
/** The skill's icon, cut from the member's own picture, so they can tell which one a row is about. */
function cut({ canvas }: Picture, { x, y, w, h }: FoundSkill["icon"]): string {
  const small = Object.assign(document.createElement("canvas"), { width: 88, height: 88 });
  small.getContext("2d")!.drawImage(canvas, x, y, w, h, 0, 0, 88, 88);
  return small.toDataURL("image/jpeg", 0.8);
}
/** Lets the page draw what it's doing before the reading holds it up. */
const breathe = () => new Promise((resolve) => setTimeout(resolve, 40));

/** Fills the form from pictures of the game. They are read on this device and sent nowhere. */
export function Screenshots({ r, onFill }: { r: Resources; onFill: (changes: Partial<Resources>) => void }) {
  const [open_, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [draft, setDraft] = useState<(Draft & { icons: string[] }) | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const done = useRef<{ shot: Shot; picture: Picture }[]>([]);

  const reset = () => {
    done.current = [];
    setDraft(null);
    setNotes([]);
  };
  const read = async (files: File[]) => {
    const problems: string[] = [];
    for (const [i, file] of files.entries()) {
      setBusy(files.length > 1 ? `Reading picture ${i + 1} of ${files.length}` : "Reading the picture");
      await breathe();
      const picture = await open(file);
      if (picture === "small") problems.push(`${file.name} is too small to read. Use the screenshot from your phone, not a shrunk copy.`);
      else if (picture === "broken") problems.push(`${file.name} couldn't be opened.`);
      else {
        const shot = readShot(picture.data, r.ownedSkills);
        if (shot) done.current.push({ shot, picture });
        else problems.push(`${file.name} doesn't look like one of the five screens. Nothing was taken from it.`);
      }
    }
    setNotes(problems);
    if (done.current.length) {
      const next = gather(done.current.map((d) => d.shot), r);
      setDraft({ ...next, icons: next.skills.map((s) => cut(done.current[s.from]!.picture, s.icon)) });
    }
    setBusy(null);
  };

  const unnamed = draft?.skills.filter((s) => !s.key).length ?? 0;
  const unsure = draft ? draft.found.filter((f) => f.use && !f.sure).length + draft.skills.filter((s) => s.key && !(s.sure.key && s.sure.level && s.sure.copies)).length + (draft.mounts?.complete && !draft.mounts.sure ? 1 : 0) + (draft.pets && !draft.pets.sure ? 1 : 0) : 0;
  const setFound = (field: ShotField, patch: Partial<Found>) => setDraft((d) => d && { ...d, found: d.found.map((f) => (f.field === field ? { ...f, ...patch } : f)) });
  const setSkill = (at: number, patch: Partial<FoundSkill>) => setDraft((d) => d && { ...d, skills: d.skills.map((s, i) => (i === at ? { ...s, ...patch } : s)) });
  const drop = (at: number) => setDraft((d) => d && { ...d, skills: d.skills.filter((_, i) => i !== at), icons: d.icons.filter((_, i) => i !== at) });

  return (
    <Dialog open={open_} onOpenChange={(next) => { setOpen(next); if (!next) reset(); }}>
      <DialogTrigger asChild><Button type="button" variant="secondary"><ImageUp /> Fill in from screenshots</Button></DialogTrigger>
      <DialogContent className="sm:max-w-lg" onInteractOutside={(e) => draft && e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{draft ? "Look these over" : "Fill in from screenshots"}</DialogTitle>
          <DialogDescription className="text-pretty">
            {draft ? "Nothing is saved yet. Fix anything that's off, then fill in the form." : "Add pictures of any of these screens in the game. They're read on this device and aren't uploaded."}
          </DialogDescription>
        </DialogHeader>
        <input ref={picker} type="file" accept="image/*" multiple hidden aria-label="Screenshots" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) void read(files); }} />

        {!draft && (
          <div className="space-y-4 text-sm">
            <dl className="space-y-2.5">
              {SCREENS.map(([name, what]) => <div key={name} className="grid grid-cols-[6.5rem_1fr] gap-3"><dt className="font-medium">{name}</dt><dd className="text-muted-foreground">{what}</dd></div>)}
            </dl>
            <p className="text-muted-foreground text-pretty">You still count eggs by hand, and type in tech.</p>
          </div>
        )}
        {notes.map((note) => <p key={note} className="text-legendary flex gap-2.5 text-sm"><TriangleAlert className="mt-0.5 size-4 shrink-0" /> <span className="min-w-0 break-words">{note}</span></p>)}

        {draft && (
          <div className="space-y-6">
            {draft.found.length > 0 && (
              <ul className="space-y-2.5">
                {draft.found.map((f) => <FoundRow key={f.field} found={f} onChange={(patch) => setFound(f.field, patch)} />)}
              </ul>
            )}
            {draft.emptySlots && <p className="text-sm">All four hatching slots are empty.</p>}
            {draft.pets && <PetsFound key={done.current.length} found={draft.pets} saved={r.pets} onChange={(patch) => setDraft((d) => d?.pets ? { ...d, pets: { ...d.pets, ...patch } } : d)} />}
            {draft.mounts && <MountsFound found={draft.mounts} onChange={(patch) => setDraft((d) => d?.mounts ? { ...d, mounts: { ...d.mounts, ...patch } } : d)} />}
            {draft.skills.length > 0 && (
              <div>
                <div className="text-muted-foreground mb-2 grid grid-cols-[2.5rem_1fr_3.25rem_4.75rem_1.25rem] items-center gap-2 text-xs"><span /><span>Skill</span><span>Level</span><span>Copies</span><span /></div>
                <ul className="space-y-2">
                  {draft.skills.map((s, i) => (
                    <SkillRow key={draft.icons[i]! + i} skill={s} icon={draft.icons[i]!} taken={draft.skills.flatMap((x) => (x !== s && x.key ? [x.key] : []))} onChange={(patch) => setSkill(i, patch)} onDrop={() => drop(i)} />
                  ))}
                </ul>
                {draft.missing > 0 && <p className="text-legendary mt-3 text-sm text-pretty">The game says you have {draft.missing} more. Add a picture that shows {draft.missing === 1 ? "it" : "them"}, or type {draft.missing === 1 ? "it" : "them"} in the form.</p>}
              </div>
            )}
          </div>
        )}

        {busy ? (
          <p className="text-muted-foreground flex items-center gap-2.5 text-sm" role="status"><LoaderCircle className="size-4 animate-spin" /> {busy}</p>
        ) : (
          <>
            {draft && (unnamed > 0 || unsure > 0) && (
              <p className="text-legendary text-sm text-pretty">{unnamed > 0 ? `Pick a name for ${unnamed === 1 ? "the skill" : `the ${unnamed} skills`} without one, or take ${unnamed === 1 ? "it" : "them"} off.` : `${unsure === 1 ? "1 line is" : `${unsure} lines are`} marked, because the picture wasn't clear there.`}</p>
            )}
            <DialogFooter>
              <Button type="button" variant={draft ? "outline" : "default"} onClick={() => picker.current?.click()}>{draft ? "Add another picture" : "Choose screenshots"}</Button>
              {draft && (
                <Button type="button" disabled={unnamed > 0} onClick={() => { onFill(fill(draft, r)); setOpen(false); reset(); toast.success("Filled in. Press Save to keep it."); }}>Fill in the form</Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const UNSURE = "border-legendary ring-legendary/30 ring-[3px]";

function FoundRow({ found, onChange }: { found: Found; onChange: (patch: Partial<Found>) => void }) {
  const { label, ...box } = FIELD[found.field];
  const id = `shot-${found.field}`;
  const gems = found.field === "gems";
  return (
    <li className="grid grid-cols-[1fr_8rem] items-center gap-3 text-sm">
      <span className="min-w-0">
        {gems ? (
          <label className="flex items-center gap-2.5"><Checkbox checked={found.use} onCheckedChange={(v) => onChange({ use: v === true })} /> <span>I'd spend these gems on war</span></label>
        ) : (
          <label htmlFor={id} className="block">{label}</label>
        )}
        {found.shown && <span className="text-muted-foreground block text-xs">{found.kept ? `The game shows ${found.shown}, which fits your saved number` : `Rounded, the game shows ${found.shown}`}</span>}
        {!found.sure && <span className="text-legendary block text-xs">Check this one</span>}
      </span>
      <StockInput id={id} aria-label={label} {...box} disabled={!found.use} className={cn(!found.sure && UNSURE)} value={found.value} onChange={(value) => onChange({ value, sure: true, kept: false, shown: undefined })} />
    </li>
  );
}

const names = (list: Rarity[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(list.map(rarityName));

/** The pets to merge by rarity. Tiers the picture has no number for are empty, and keep what was saved. */
function PetsFound({ found, saved, onChange }: { found: FoundPets; saved: Resources["pets"]; onChange: (patch: Partial<FoundPets>) => void }) {
  const { counts, untapped, unknown, selected, sure } = found;
  // Which tiers the picture had a number for. It stays put while the boxes are changed.
  const [read] = useState(() => RARITIES.filter((r) => counts[r] !== null));
  const total = RARITIES.reduce((sum, r) => sum + (counts[r] ?? 0), 0);
  const absent = RARITIES.filter((r) => !read.includes(r) && !untapped.includes(r) && saved[r]);
  const shown = RARITIES.filter((r, i) => i < 6 || read.includes(r) || untapped.includes(r) || saved[r]);
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">Pets</legend>
      <p className="text-muted-foreground text-sm text-pretty">{total.toLocaleString("en-US")} to merge. The game leaves out pets that are equipped or locked, and the one you opened. If that one is a spare, add 1.</p>
      {untapped.length > 0 && <p className="text-legendary text-sm text-pretty">The picture has no clear number for {names(untapped)}. Tap {untapped.length === 1 ? "that tier" : "those tiers"} in the game and add a new picture, or type it in.</p>}
      {unknown.length > 0 && <p className="text-legendary text-sm text-pretty">The color of the tier with {unknown.map((n) => n.toLocaleString("en-US")).join(" and ")} wasn't clear. Type {unknown.length === 1 ? "it" : "them"} in the right box.</p>}
      {absent.length > 0 && <p className="text-legendary text-sm text-pretty">The picture has no {names(absent)}, but you saved some before. Enter 0 if they're gone.</p>}
      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
        {shown.map((r) => (
          <label key={r} className="flex min-w-0 items-center gap-1.5 text-sm">
            <span className={cn("size-2.5 shrink-0 rounded-full", RARITY_DOT[r])} />
            <span className="min-w-0 flex-1 truncate">{rarityName(r)}</span>
            <span className="w-15 shrink-0"><StockInput aria-label={`${rarityName(r)} pets in the picture`} placeholder={saved[r]?.toLocaleString("en-US") ?? "–"} className={cn("px-1.5", !sure && read.includes(r) && UNSURE)} max={999_999} value={counts[r]} onChange={(v) => onChange({ counts: { ...counts, [r]: v }, sure: true })} /></span>
          </label>
        ))}
      </div>
      <p className="text-muted-foreground text-xs text-pretty">A box left empty keeps what you saved.</p>
      {!sure && <p className="text-legendary text-xs text-pretty">{selected !== null && selected !== total ? `Check these. The game says ${selected.toLocaleString("en-US")} are selected.` : "Check these"}</p>}
    </fieldset>
  );
}

/** Every mount to merge by rarity, or empty boxes to type in when the list may be longer than the picture. */
function MountsFound({ found, onChange }: { found: FoundMounts; onChange: (patch: Partial<FoundMounts>) => void }) {
  const { counts, equipped, unknown, complete, sure } = found;
  const [shown] = useState(() => RARITIES.filter((r, i) => i < 6 || counts[r]));
  // What the picture showed. It stays put while the boxes are changed.
  const [spare] = useState(() => Object.values(counts).reduce<number>((sum, n) => sum + (n ?? 0), 0) + unknown);
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">Mounts</legend>
      {complete ? (
        <p className="text-muted-foreground text-sm text-pretty">{equipped + spare} in the picture: {equipped} equipped and {spare} to merge.</p>
      ) : (
        <p className="text-legendary text-sm text-pretty">The picture may not show your whole mount list, so none were counted. Type how many you have, without the equipped one. A box left empty keeps what you saved.</p>
      )}
      {unknown > 0 && complete && <p className="text-legendary text-sm text-pretty">{unknown === 1 ? "The color of 1 wasn't clear. Add it" : `The colors of ${unknown} weren't clear. Add them`} to the right box.</p>}
      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
        {shown.map((r) => (
          <label key={r} className="flex min-w-0 items-center gap-1.5 text-sm">
            <span className={cn("size-2.5 shrink-0 rounded-full", RARITY_DOT[r])} />
            <span className="min-w-0 flex-1 truncate">{rarityName(r)}</span>
            <span className="w-13 shrink-0"><StockInput aria-label={`${rarityName(r)} mounts in the picture`} placeholder="–" className={cn("px-1.5", complete && !sure && Boolean(counts[r]) && UNSURE)} max={999_999} value={counts[r]} onChange={(v) => onChange({ counts: { ...counts, [r]: v }, sure: true })} /></span>
          </label>
        ))}
      </div>
      {complete && !sure && <p className="text-legendary text-xs">Check these</p>}
    </fieldset>
  );
}

function SkillRow({ skill, icon, taken, onChange, onDrop }: { skill: FoundSkill; icon: string; taken: SkillKey[]; onChange: (patch: Partial<FoundSkill>) => void; onDrop: () => void }) {
  const { key, level, copies, sure, rarity } = skill;
  const names = SKILLS.filter((s) => (!rarity || s.rarity === rarity || s.key === key) && !taken.includes(s.key));
  const name = SKILLS.find((s) => s.key === key)?.name ?? "Unnamed skill";
  // The list of names stays for a skill the picture couldn't name, so a wrong pick can be changed.
  const [pick] = useState(!sure.key);
  return (
    <li className="grid grid-cols-[2.5rem_1fr_3.25rem_4.75rem_1.25rem] items-center gap-2">
      <img src={icon} alt="" className="size-10 rounded-md" />
      <span className="flex min-w-0 items-center gap-2 text-sm leading-tight">{key && <SkillPicture skill={key} className="size-5" />}<span className="min-w-0">{key ? name : "Which one?"}</span></span>
      <StockInput aria-label={`${name} level in the picture`} placeholder="–" className={cn("px-2", !sure.level && UNSURE)} max={MAX_SKILL_LEVEL} value={level} onChange={(v) => onChange({ level: v || null, sure: { ...sure, level: true } })} />
      <StockInput aria-label={`${name} copies in the picture`} placeholder="–" className={cn("pr-7 pl-2", !sure.copies && UNSURE)} max={999_999} suffix={level && level < MAX_SKILL_LEVEL ? `/${skillCost(level)}` : undefined} value={copies} onChange={(v) => onChange({ copies: v, sure: { ...sure, copies: true } })} />
      <button type="button" className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 grid size-5 place-items-center rounded-md outline-none focus-visible:ring-[3px]" aria-label={`Leave out ${name}`} onClick={onDrop}><X className="size-4" /></button>
      {pick && (
        <div className="col-span-3 col-start-2">
          <NativeSelect aria-label={`Which skill, now ${name}`} className={cn(!sure.key && UNSURE)} value={key ?? ""} onChange={(e) => onChange({ key: (e.target.value || null) as SkillKey | null, sure: { ...sure, key: true } })}>
            <option value="">Pick its name</option>
            {names.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
          </NativeSelect>
        </div>
      )}
    </li>
  );
}
