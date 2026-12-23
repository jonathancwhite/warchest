import { Coins, Egg, FlaskConical, Gem, Hammer, KeyRound, Loader2, PawPrint, Rabbit, Shell, Sparkles, Ticket, TimerReset, type LucideIcon } from "lucide-react";
import { useId, useState } from "react";
import { eggPicture, skillPicture, type Role } from "@shared/api";
import { SKILLS, type ActionKey, type Rarity, type SkillKey } from "@shared/war/data";
import type { ResourceGroup } from "@shared/war/resources";
import { GuideButton } from "@/components/guide";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { runtime, usePictures } from "@/lib/api";
import { cn, full, initials, readNumber } from "@/lib/utils";

export const GROUP_ICON: Record<ResourceGroup, LucideIcon> = {
  hammers: Hammer, keys: KeyRound, tickets: Ticket, skillUpgrades: Sparkles, winders: TimerReset, mounts: Rabbit, coins: Coins,
  gems: Gem, tech: FlaskConical, hatch: Egg, eggs: Egg, eggshells: Shell, pets: PawPrint,
};
export const ACTION_ICON: Record<ActionKey, LucideIcon> = {
  forge: Hammer, key: KeyRound, skillSummon: Ticket, skillUpgrade: Sparkles, forgeUpgrade: Coins, tech: FlaskConical,
  mountSummon: TimerReset, mountMerge: Rabbit, hatch: Egg, petMerge: PawPrint,
};
/** Written out so the styles are found when the site is built. */
export const RARITY_DOT: Record<Rarity, string> = {
  common: "bg-common", rare: "bg-rare", epic: "bg-epic", legendary: "bg-legendary", ultimate: "bg-ultimate",
  mythic: "bg-mythic", heroic: "bg-heroic", infinite: "bg-infinite", eternal: "bg-eternal",
};
export const rarityName = (r: Rarity) => r[0].toUpperCase() + r.slice(1);

/** The same colors for text and outlines. */
const RARITY_TEXT: Record<Rarity, string> = {
  common: "text-common", rare: "text-rare", epic: "text-epic", legendary: "text-legendary", ultimate: "text-ultimate",
  mythic: "text-mythic", heroic: "text-heroic", infinite: "text-infinite", eternal: "text-eternal",
};
/** The game's picture, or a plain shape in the rarity's color where we have none. The name always stands beside it.
 * Many skills are drawn dark for a white background, so they get a light tile in their rarity's color. */
function Picture({ name, plain: Plain, rarity, tile = false, className }: { name: string; plain: LucideIcon; rarity: Rarity; tile?: boolean; className?: string }) {
  const { data } = usePictures();
  if (!data?.includes(name)) return <Plain aria-hidden="true" className={cn("size-6 shrink-0 fill-current/20 p-0.5", RARITY_TEXT[rarity], className)} />;
  return (
    <img
      src={runtime.pictureUrl(name)}
      alt=""
      draggable={false}
      className={cn("size-6 shrink-0 object-contain", tile && ["rounded-md bg-[linear-gradient(rgb(255_255_255/0.65)_0_0)] p-0.5", RARITY_DOT[rarity]], className)}
    />
  );
}
export const EggPicture = ({ rarity, className }: { rarity: Rarity; className?: string }) => <Picture name={eggPicture(rarity)} plain={Egg} rarity={rarity} className={className} />;
export const SkillPicture = ({ skill, className }: { skill: SkillKey; className?: string }) => (
  <Picture tile name={skillPicture(skill)} plain={Sparkles} rarity={SKILLS.find((s) => s.key === skill)!.rarity} className={className} />
);

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 24 24" className="text-primary size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 9.5h18V20H3zM3 9.5 6 4h12l3 5.5" />
        <circle cx="12" cy="14.5" r="1.9" fill="currentColor" stroke="none" />
      </svg>
      Warchest
    </span>
  );
}

export function Loading() {
  return (
    <div className="text-muted-foreground grid min-h-[50dvh] place-items-center" role="status">
      <Loader2 className="size-6 animate-spin" />
      <span className="sr-only">Loading</span>
    </div>
  );
}

export function Problem({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="grid min-h-[40dvh] place-items-center px-6 text-center">
      <div className="max-w-sm space-y-3">
        <p>{message}</p>
        {retry && (
          <button type="button" className="text-primary font-medium underline-offset-4 hover:underline" onClick={retry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

export function PageHeader({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <GuideButton />
        </div>
        {children && <p className="text-muted-foreground mt-1 max-w-prose text-pretty">{children}</p>}
      </div>
      {action}
    </header>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  if (role === "member") return null;
  return <Badge variant={role === "owner" ? "default" : "secondary"}>{role === "owner" ? "Owner" : "Leader"}</Badge>;
}

export function Initials({ name, className }: { name: string; className?: string }) {
  // A steady color per name, so people are easy to spot in a long list.
  const hue = [...name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 7);
  return (
    <span
      aria-hidden="true"
      className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-xs font-semibold", className)}
      style={{ background: `oklch(0.6 0.11 ${hue} / 0.22)`, color: `color-mix(in oklch, oklch(0.7 0.13 ${hue}), var(--foreground) 35%)` }}
    >
      {initials(name)}
    </span>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: React.ReactNode; error?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {error ? <p className="text-destructive text-sm">{error}</p> : hint ? <p className="text-muted-foreground text-xs text-pretty">{hint}</p> : null}
    </div>
  );
}

type BoxProps = { max?: number; decimals?: boolean; suffix?: string } & Omit<React.ComponentProps<"input">, "value" | "onChange" | "max">;

function NumberBox({ value, shown, onNumber, max = 1_000_000_000, decimals = false, className, suffix, ...props }: BoxProps & { value: number; shown: string; onNumber: (value: number, text: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const parsed = draft === null ? value : readNumber(draft);
  const bad = parsed === null || parsed > max;
  return (
    <div className="relative">
      <Input
        {...props}
        inputMode={max >= 1_000_000 ? "text" : decimals ? "decimal" : "numeric"}
        autoComplete="off"
        className={cn("tabular-nums", suffix && "pr-9", className)}
        value={draft ?? shown}
        aria-invalid={bad || undefined}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          const next = readNumber(e.target.value);
          if (next !== null && next <= max) onNumber(decimals ? next : Math.round(next), e.target.value.trim());
        }}
        onBlur={() => setDraft(null)}
      />
      {suffix && <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-sm">{suffix}</span>}
    </div>
  );
}
const write = (value: number, decimals?: boolean) => (decimals ? String(value) : full(value));

/** A number box that also takes "12.5k" and "1.2m", as the game writes them. Empty is 0. */
export function NumberInput({ value, onChange, ...props }: BoxProps & { value: number; onChange: (value: number) => void }) {
  return <NumberBox placeholder="0" {...props} value={value} shown={value === 0 ? "" : write(value, props.decimals)} onNumber={onChange} />;
}

/** The same, but empty means "not given" and 0 means none. */
export function StockInput({ value, onChange, ...props }: BoxProps & { value: number | null; onChange: (value: number | null) => void }) {
  return <NumberBox placeholder="Blank" {...props} value={value ?? 0} shown={value === null ? "" : write(value, props.decimals)} onNumber={(n, text) => onChange(text === "" ? null : n)} />;
}
