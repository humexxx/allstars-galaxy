import { redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { firstName, greeting } from "@/lib/utils/greeting";
import { SkipLink } from "@/components/skip-link";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileDock } from "@/components/portal/mobile-dock";
import { DevToolsProvider } from "@/components/dev-tools/dev-tools-context";
import { DevToolsDrawer } from "@/components/dev-tools/dev-tools-drawer";
import { ReaderTimeZoneProvider } from "@/components/reader-time-zone";
import { AiKeyExpiryNotice } from "@/components/portal/ai-key-expiry-notice";
import { keyExpiryWarning, type KeyExpiryWarning } from "@/lib/ai/key-expiry";
import { getAiSettingsCached } from "@/lib/services/ai-service";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { getDisabledModules } from "@/lib/services/module-access-service";
import { getUserPreferences } from "@/lib/services/user-preferences-service";
import { getRequestTimeZone, getRequestTodayIso } from "@/lib/utils/request-today";

/**
 * Topology matches the shadcn docs site: sticky full-width header on top,
 * sidebar below offset by the header height, content fills the rest.
 *
 * SidebarProvider has to wrap the WHOLE tree (not just the row beneath the
 * header) because AppHeader contains a `SidebarTrigger` that needs the
 * context. The Sidebar + SidebarInset still live as flex siblings inside
 * the row below the header — their `peer-data-*` relationship is preserved.
 */
export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [ctx, timeZone] = await Promise.all([
    getEffectiveContext(),
    getRequestTimeZone(),
  ]);

  if (!ctx) {
    redirect("/login");
  }

  // Every page ends in a mascot that asks for the preferences once the page
  // has its data, a round trip of its own behind everything else. Asked for
  // here, the answer is waiting (the read is request-cached).
  getUserPreferences(ctx.effectiveUserId).catch(() => undefined);

  // Admins only, and only once the key's date has been entered in Settings.
  const [keyExpiry, disabledModules] = await Promise.all([
    ctx.realRole === "admin" ? aiKeyExpiry() : null,
    getDisabledModules(ctx.effectiveUserId),
  ]);

  const greetingName = firstName(
    ctx.impersonatedUser ? ctx.impersonatedUser.fullName : (ctx.realUser.user_metadata.full_name as string | undefined)
  );

  return (
    <ReaderTimeZoneProvider timeZone={timeZone}>
      {/* 12rem, not shadcn's 16rem: the labels are short, and every rem the
          sidebar gives back pulls the page's centred column towards the
          middle of the window. */}
      <SidebarProvider
        defaultOpen={true}
        style={{ "--sidebar-width": "12rem" } as React.CSSProperties}
      >
        <DevToolsProvider>
          {/* On a phone the DOCUMENT scrolls, so the browser's own pull-to-refresh
            works — it only fires when the root scroller is overscrolled at the
            top, and a shell pinned to `h-svh` with the content in an inner
            `overflow-auto` never gives it the chance. From `md` up the shell
            goes back to filling the viewport with its own scrolling pane,
            which is what keeps the sidebar and header fixed. */}
          {/* The sidebar is a panel the full height of the window; the header
            sits over the content only, in the content's own column. */}
          <div className="flex min-h-svh w-full md:h-svh">
            <SkipLink />
              <AppSidebar
                role={ctx.realRole ?? "user"}
                isImpersonating={ctx.isImpersonating}
                disabledModules={disabledModules}
              />
              {/* `min-w-0`: a flex child never shrinks below its content's
                min-content width by default, so from `lg` (sidebar showing) a
                wide board or table pushed the whole page sideways by the
                sidebar's width instead of scrolling inside its own card. */}
              <SidebarInset className="min-h-0 min-w-0 bg-transparent">
                <AppHeader
                  greeting={greeting(timeZone, greetingName)}
                  greetingName={greetingName}
                  realUser={ctx.realUser}
                  impersonatedUser={ctx.impersonatedUser}
                  role={ctx.realRole ?? "user"}
                  isImpersonating={ctx.isImpersonating}
                  disabledModules={disabledModules}
                />
                {/* No container here: each route renders its own
                  `PortalPageContainer`. `relative`: an absolutely placed
                  descendant with nothing positioned nearer (every `sr-only`
                  label) otherwise sits outside this scroller, unclipped, and
                  lengthened the document into a second scroll. */}
                <main
                  id="main-content"
                  tabIndex={-1}
                  className="relative flex min-h-0 min-w-0 flex-1 flex-col outline-none md:overflow-auto"
                >
                  {/* A page with a mascot is at least a little taller than the
                      window, so the mascot only peeks in under the fold and
                      the page's own content has the screen. */}
                  <div className="flex flex-1 flex-col max-md:pb-dock has-[[data-page-mascot]]:min-h-[calc(100svh+4rem)]">
                    {children}
                  </div>
                </main>
              </SidebarInset>
          </div>
          <MobileDock
            user={{
              name:
                (ctx.realUser.user_metadata.full_name as string | undefined) ||
                ctx.realUser.email?.split("@")[0] ||
                "User",
              email: ctx.realUser.email || "",
              avatar: (ctx.realUser.user_metadata.avatar_url as string | undefined) || "",
            }}
            role={ctx.realRole ?? "user"}
            isImpersonating={ctx.isImpersonating}
            disabledModules={disabledModules}
          />
          <DevToolsDrawer />
          {keyExpiry && <AiKeyExpiryNotice {...keyExpiry} />}
        </DevToolsProvider>
      </SidebarProvider>
    </ReaderTimeZoneProvider>
  );
}

/** The reminder an admin is due, if any. */
async function aiKeyExpiry(): Promise<{ warning: KeyExpiryWarning; expiresOn: string } | null> {
  const [{ apiKeyExpiresOn }, today] = await Promise.all([getAiSettingsCached(), getRequestTodayIso()]);
  const warning = keyExpiryWarning(apiKeyExpiresOn, today);
  return warning && apiKeyExpiresOn ? { warning, expiresOn: apiKeyExpiresOn } : null;
}
