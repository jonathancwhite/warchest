import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, CircleHelp } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { GuideKey, Me, Role } from "@shared/api";
import { Button } from "@/components/ui/button";
import { api, useMe } from "@/lib/api";
import { GUIDES, REPLAY_STEP, type GuideStep } from "@/lib/guides";
import { cn } from "@/lib/utils";

const GuideContext = createContext<(() => void) | null>(null);

/** Next to a page's title: plays that page's guide again. */
export function GuideButton() {
  const replay = useContext(GuideContext);
  if (!replay) return null;
  return (
    <Button type="button" variant="outline" size="sm" data-guide="guide" aria-label="Show this page's guide" className="text-muted-foreground hover:text-foreground h-7 gap-1.5 rounded-full px-2.5 text-xs" onClick={replay}>
      <CircleHelp className="size-3.5" /> Guide
    </Button>
  );
}

/** The one on screen, where phones and computers each have their own. */
function find(name?: string): HTMLElement | null {
  if (!name) return null;
  return [...document.querySelectorAll<HTMLElement>(`[data-guide="${name}"]`)].find((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden") ?? null;
}

/** Shows a page's guide the first time someone opens the page, and again when they ask. */
export function Guides({ guide, role, children }: { guide: GuideKey | null; role: Role; children: React.ReactNode }) {
  const { data: me } = useMe();
  const client = useQueryClient();
  const loading = useIsFetching() > 0;
  const [playing, setPlaying] = useState<{ guide: GuideKey; steps: GuideStep[]; first: boolean } | null>(null);
  const seen = me?.guides;
  const unseen = guide !== null && seen !== undefined && !seen.includes(guide);

  const play = useCallback(
    (first: boolean) => {
      if (!guide) return;
      const steps = GUIDES[guide].filter((s) => (!s.only || s.only === role) && (!s.needs || find(s.at)));
      setPlaying({ guide, steps: first && seen?.length === 0 ? [...steps, REPLAY_STEP] : steps, first });
    },
    [guide, role, seen],
  );
  // Waits until the page has loaded, so the guide knows what's on it.
  useEffect(() => {
    if (!unseen || loading || playing) return;
    const timer = setTimeout(() => !document.querySelector("[role=dialog], [role=alertdialog], [role=menu]") && play(true), 450);
    return () => clearTimeout(timer);
  }, [unseen, loading, playing, play]);

  function close(finished: boolean) {
    if (!playing) return;
    setPlaying(null);
    if (!playing.first) return;
    if (!finished) toast("Press Guide at the top of any page to see its steps.");
    client.setQueryData<Me>(["me"], (old) => old && { ...old, guides: [...old.guides, playing.guide] });
    // If this fails it shows once more next time, which is no harm.
    void api(`/me/guides/${playing.guide}`, "PUT").catch(() => {});
  }
  const shown = playing?.guide === guide ? playing : null;
  return (
    <GuideContext value={guide ? () => play(false) : null}>
      {children}
      {shown && <Stepper steps={shown.steps} onClose={close} />}
    </GuideContext>
  );
}

const GAP = 12;
const EDGE = 12;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
/** Bars that stay put while the page scrolls. */
const pinned = (el: HTMLElement) => {
  for (let e: HTMLElement | null = el; e; e = e.parentElement) {
    const { position } = getComputedStyle(e);
    if (position === "fixed" || (position === "sticky" && /^(HEADER|NAV|ASIDE)$/.test(e.tagName))) return true;
  }
  return false;
};
/** Where the page starts below the bar at the top, and ends above a phone's home indicator. */
function room() {
  const bars = [...document.querySelectorAll<HTMLElement>("[data-guide-bar]")].filter((e) => e.getClientRects().length > 0);
  const top = bars.find((e) => e.dataset.guideBar === "top");
  const bottom = bars.find((e) => e.dataset.guideBar === "bottom");
  return { top: Math.max(0, top?.getBoundingClientRect().bottom ?? 0), safe: bottom ? parseFloat(getComputedStyle(bottom).paddingBottom) || 0 : 0 };
}

function Stepper({ steps, onClose }: { steps: GuideStep[]; onClose: (finished: boolean) => void }) {
  const [index, setIndex] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const from = useRef(0);
  const step = steps[index]!;
  const last = index === steps.length - 1;
  const go = (by: number) => (by > 0 && last ? onClose(true) : setIndex((i) => clamp(i + by, 0, steps.length - 1)));

  useEffect(() => {
    from.current = window.scrollY;
    return () => window.scrollTo(0, from.current);
  }, []);

  // Brings the thing into view, then keeps the light and the card on it while the page moves.
  useLayoutEffect(() => {
    let frame = 0;
    let scrolled = false;
    const place = () => {
      frame = requestAnimationFrame(place);
      const [box, spot] = [card.current, light.current];
      if (!box || !spot) return;
      const [vw, vh] = [document.documentElement.clientWidth, window.innerHeight];
      const [w, h] = [box.offsetWidth, box.offsetHeight];
      const { top, safe } = room();
      const el = find(step.at);
      if (el && !scrolled) {
        scrolled = true;
        const r = el.getBoundingClientRect();
        const fits = r.top >= top + EDGE && r.bottom + h + 2 * GAP + EDGE + safe <= vh;
        if (!fits && !pinned(el)) window.scrollBy(0, r.top - top - 2 * GAP);
      }
      const r = el?.getBoundingClientRect();
      const phone = vw < 640;
      const low = vh - h - EDGE - safe;
      let [x, y] = [(vw - w) / 2, (vh - h) / 2];
      let [left, right, up, down] = [vw / 2, vw / 2, vh / 2, vh / 2];
      if (r) {
        [left, right, up, down] = [Math.max(4, r.left - 6), Math.min(vw - 4, r.right + 6), Math.max(4, r.top - 6), Math.min(vh - 4, r.bottom + 6)];
        const beside = right + GAP + w <= vw - EDGE ? right + GAP : left - GAP - w >= EDGE ? left - GAP - w : null;
        const under = down + GAP + h <= vh - EDGE - safe ? down + GAP : up - GAP - h >= EDGE ? up - GAP - h : null;
        if (!phone && beside !== null && (right - left < 320 || under === null)) [x, y] = [beside, clamp(up, EDGE, low)];
        else {
          x = clamp(left, EDGE, vw - w - EDGE);
          // On a phone the card stays at the bottom where it can, so the buttons don't move about.
          y = phone && down + GAP <= low ? low : (under ?? low);
          // Something taller than the space left: light the part the card leaves free.
          if (y >= up) down = Math.min(down, Math.max(up + 24, y - GAP));
        }
      }
      box.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      Object.assign(spot.style, { transform: `translate(${left}px, ${up}px)`, width: `${right - left}px`, height: `${down - up}px`, opacity: "1" });
      box.style.opacity = "1";
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [step]);

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose(false)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="animate-in fade-in-0 fixed inset-0 z-50">
          <div ref={light} data-guide-light aria-hidden="true" className="border-primary absolute top-0 left-0 rounded-xl border-2 shadow-[0_0_0_100vmax_oklch(0_0_0/0.62)] transition-[transform,width,height] duration-300 ease-out motion-reduce:transition-none" />
        </DialogPrimitive.Overlay>
        <DialogPrimitive.Content
          ref={card}
          data-slot="guide"
          style={{ opacity: 0 }}
          className="bg-popover fixed top-0 left-0 z-50 w-[calc(100%-1.5rem)] max-w-[23rem] rounded-xl border p-5 shadow-2xl transition-transform duration-300 ease-out outline-none motion-reduce:transition-none"
          onPointerDownOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => { e.preventDefault(); next.current?.focus({ preventScroll: true }); }}
          onCloseAutoFocus={(e) => { e.preventDefault(); find("guide")?.focus({ preventScroll: true }); }}
          onKeyDown={(e) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); }}
        >
          {steps.length > 1 && <div className="mb-4 flex items-center gap-3">
            <ol className="flex flex-1 gap-1" aria-hidden="true">
              {steps.map((_, i) => <li key={i} className={cn("h-1 flex-1 rounded-full transition-colors duration-300", i <= index ? "bg-primary" : "bg-muted")} />)}
            </ol>
            <span className="text-muted-foreground text-xs tabular-nums">{index + 1} of {steps.length}</span>
          </div>}
          <div aria-live="polite">
            <DialogPrimitive.Title className="text-lg leading-tight font-semibold text-balance">{step.title}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="text-muted-foreground mt-2 text-sm text-pretty">{step.text}</DialogPrimitive.Description>
          </div>
          <div className="mt-5 flex items-center gap-2">
            {!last && <Button type="button" variant="ghost" size="sm" className="text-muted-foreground -ml-2" onClick={() => onClose(false)}>Skip</Button>}
            <span className="flex-1" />
            {index > 0 && <Button type="button" variant="outline" size="sm" onClick={() => go(-1)}><ArrowLeft /> Back</Button>}
            <Button ref={next} type="button" size="sm" onClick={() => go(1)}>{last ? <>Done <Check /></> : <>Next <ArrowRight /></>}</Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
