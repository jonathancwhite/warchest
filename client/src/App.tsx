import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { Loading } from "@/components/bits";
import { Shell } from "@/components/shell";
import { Toaster } from "@/components/ui/sonner";
import { RequestError, useMe } from "@/lib/api";
import { ForgotPage, ResetPage, SignInPage, SignUpPage } from "@/pages/auth";
import { ClanPage } from "@/pages/clan";
import { ClansPage } from "@/pages/clans";
import { InvitePage } from "@/pages/invite";
import { LandingPage } from "@/pages/landing";
import { MembersPage } from "@/pages/members";
import { MemberResourcesPage, ResourcesPage } from "@/pages/resources";
import { SnipePage } from "@/pages/snipe";
import { WarPage } from "@/pages/war";

const makeClient = () => new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      // Asking again won't change a "no".
      retry: (count, error) => count < 2 && !(error instanceof RequestError && error.status >= 400 && error.status < 500),
    },
  },
});

function Home() {
  const { data, isPending } = useMe();
  if (isPending) return <Loading />;
  if (!data?.user) return <LandingPage />;
  return data.clans.length === 1 ? <Navigate to={`/c/${data.clans[0].id}`} replace /> : <Navigate to="/clans" replace />;
}

function SignedIn({ children }: { children: React.ReactNode }) {
  const { data, isPending } = useMe();
  const { pathname } = useLocation();
  if (isPending) return <Loading />;
  if (!data?.user) return <Navigate to={`/sign-in?next=${encodeURIComponent(pathname)}`} replace />;
  return children;
}

export function App() {
  const [client] = useState(makeClient);
  return (
    <QueryClientProvider client={client}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/sign-in" element={<SignInPage />} />
        <Route path="/sign-up" element={<SignUpPage />} />
        <Route path="/forgot" element={<ForgotPage />} />
        <Route path="/reset" element={<ResetPage />} />
        <Route path="/join/:code" element={<InvitePage />} />
        <Route path="/clans" element={<SignedIn><ClansPage /></SignedIn>} />
        <Route path="/c/:clanId" element={<SignedIn><Shell /></SignedIn>}>
          <Route index element={<WarPage />} />
          <Route path="resources" element={<ResourcesPage />} />
          <Route path="snipe" element={<SnipePage />} />
          <Route path="members" element={<MembersPage />} />
          <Route path="members/:memberId" element={<MemberResourcesPage />} />
          <Route path="clan" element={<ClanPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster position="top-center" />
    </QueryClientProvider>
  );
}
