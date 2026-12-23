import { X } from "lucide-react";
import { useState } from "react";
import { MAX_SERVER } from "@shared/api";
import { StockInput } from "@/components/bits";
import { useCurrentClan } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { useSend } from "@/lib/api";

/** One number box for every place that asks for a server. Blank means not given. */
export const ServerInput = (props: { id?: string; value: number | null; onChange: (value: number | null) => void }) => (
  <StockInput {...props} max={MAX_SERVER} placeholder="Number" onChange={(v) => props.onChange(v || null)} />
);

const key = (clanId: string) => `server-later-${clanId}`;
/** Asks leaders of a clan without a server for it, once. */
export function AskServer() {
  const clan = useCurrentClan();
  const [server, setServer] = useState<number | null>(null);
  const [later, setLater] = useState(() => {
    try {
      return localStorage.getItem(key(clan.id)) !== null;
    } catch {
      return false;
    }
  });
  const send = useSend({ done: "Server saved" });
  if (!clan.leads || clan.server !== null || later) return null;
  const dismiss = () => {
    setLater(true);
    try {
      localStorage.setItem(key(clan.id), "yes");
    } catch {
      // Private windows can refuse storage. Then it asks again next time.
    }
  };
  return (
    <form
      className="bg-card mb-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border px-5 py-3.5 text-sm"
      onSubmit={(e) => { e.preventDefault(); if (server) send.mutate({ path: `/clans/${clan.id}`, method: "PATCH", json: { server } }); }}
    >
      <label htmlFor="ask-server" className="min-w-0 flex-1 basis-56 font-medium">Which game server is {clan.name} on?</label>
      <div className="flex items-center gap-2">
        <div className="w-24"><ServerInput id="ask-server" value={server} onChange={setServer} /></div>
        <Button type="submit" variant="secondary" disabled={!server || send.isPending}>Set server</Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Not now" onClick={dismiss}><X /></Button>
      </div>
    </form>
  );
}
