import type { Metadata } from "next";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { ConnectionBadge } from "@/components/connection-badge";
import { AlertsBell } from "@/components/live-alerts";
import { LiveAlertsProvider } from "@/components/providers/live-alerts-provider";
import { LivePitchesProvider } from "@/components/providers/live-pitches-provider";
import { ReplayIndicator } from "@/components/replay-indicator";
import { fetchRecentAlerts, fetchRecentPitches } from "@/lib/supabase/server";
import "./globals.css";

// The layout persists across client navigations, so the realtime subscription
// and pitch buffer it hosts survive page changes. Always render fresh data.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL) : undefined,
  title: "VeloWatch — Live MLB Pitch Analytics",
  description: "Real-time MLB pitch tracking, velocity analytics and strike-zone intelligence.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [initialPitches, initialAlerts] = await Promise.all([fetchRecentPitches(), fetchRecentAlerts()]);

  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-background text-foreground">
        <LivePitchesProvider initialPitches={initialPitches}>
          <LiveAlertsProvider initialAlerts={initialAlerts}>
            <SidebarProvider>
              <div className="flex min-h-screen w-full">
                <AppSidebar />
                <div className="flex min-w-0 flex-1 flex-col">
                  <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-md">
                    <SidebarTrigger className="-ml-1" />
                    <div className="hidden h-5 w-px bg-border md:block" />
                    <div className="flex-1" />
                    <div className="flex items-center gap-2">
                      <ReplayIndicator />
                      <ConnectionBadge className="hidden rounded-md border border-border bg-secondary/40 px-2.5 py-1 sm:inline-flex" />
                      <AlertsBell />
                    </div>
                  </header>
                  <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
                  <footer className="border-t border-border px-4 py-4 text-center text-xs text-muted-foreground">
                    Unofficial fan project. Not affiliated with or endorsed by MLB or the Toronto Blue Jays. Data from
                    the MLB Stats API.
                  </footer>
                </div>
              </div>
            </SidebarProvider>
          </LiveAlertsProvider>
        </LivePitchesProvider>
      </body>
    </html>
  );
}
