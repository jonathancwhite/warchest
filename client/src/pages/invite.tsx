import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { InvitePreview } from "@shared/api";
import { Field, Loading, Logo } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, useMe, useSend } from "@/lib/api";

export function InvitePage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const { data: me, isPending } = useMe();
  const invite = useQuery({ queryKey: ["invite", code, me?.user?.id], queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(code)}`), enabled: !isPending });
  const [name, setName] = useState("");
  useEffect(() => setName((n) => n || me?.user?.name || ""), [me]);
  const join = useSend<{ clanId: string }>({ onDone: ({ clanId }) => void navigate(`/c/${clanId}/resources`, { replace: true }) });
  if (isPending || invite.isPending) return <Loading />;
  const next = `?next=${encodeURIComponent(`/join/${code}`)}`;
  const clan = invite.data;
  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-8 flex justify-center"><Logo className="text-lg" /></Link>
        <Card>
          <CardContent className="space-y-6">
            {!clan ? (
              <>
                <h1 className="text-xl font-semibold">This invite doesn't work</h1>
                <p className="text-muted-foreground">{invite.error?.message}</p>
                <Button asChild variant="secondary" className="w-full"><Link to="/">Go to Warchest</Link></Button>
              </>
            ) : (
              <>
                <div>
                  <p className="text-muted-foreground text-sm">You're invited to</p>
                  <h1 className="mt-1 text-2xl font-semibold tracking-tight">{clan.clanName}</h1>
                  <p className="text-muted-foreground mt-1 text-sm">{clan.server !== null && `Server ${clan.server} · `}{clan.members} {clan.members === 1 ? "member" : "members"} on Warchest</p>
                </div>
                {clan.joined ? (
                  <Button asChild className="w-full"><Link to={`/c/${clan.clanId}`}>You're in already. Open the clan</Link></Button>
                ) : me?.user ? (
                  <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); join.mutate({ path: `/invites/${encodeURIComponent(code)}/join`, json: { playerName: name } }); }}>
                    <Field label="Your name in the game" hint="Spell it like the game does. The clan's leaders will see the resources you save here.">{(id) => <Input id={id} required maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
                    <Button type="submit" className="w-full" disabled={join.isPending}>Join clan</Button>
                  </form>
                ) : (
                  <div className="space-y-2.5">
                    <Button asChild className="w-full"><Link to={`/sign-up${next}`}>Create an account to join</Link></Button>
                    <Button asChild variant="outline" className="w-full"><Link to={`/sign-in${next}`}>I have an account</Link></Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
