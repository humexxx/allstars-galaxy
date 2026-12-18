import { Suspense, type ReactNode } from "react";
import Link from "next/link";

import { Logo } from "@/components/logo";
import { ModeToggle } from "@/components/mode-toggle";
import { PortalPageContainer } from "@/components/portal/page-container";
import { ShareCta } from "@/components/travel/share-cta";
import { signupsAllowed } from "@/lib/auth/signups";
import { getCurrentUser } from "@/lib/services/auth-server";

/**
 * The bar a recipient sees, with the way in on it, over a shared trip or a
 * set of them.
 *
 * Sign in and sign up used to be a card above the trip, which is a lot of
 * furniture in front of the thing somebody was sent to look at. On the bar
 * they are available without being the first thing read.
 *
 * The shell itself awaits nothing: it sits above the segment's `loading.tsx`,
 * so anything it waited for would hold the skeleton back too. Who is reading
 * and who was invited only change the buttons, which stream in behind it.
 */
export function PublicTripShell({
  children,
  loadInviteeEmail,
  path,
}: {
  children: ReactNode;
  /** The address the link was labelled with: the sign-up prefills it. */
  loadInviteeEmail: () => Promise<string | null>;
  /** This page, where signing in returns the reader. */
  path: string;
}): React.ReactElement {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-8 lg:px-12">
          <Link href="/" className="flex shrink-0 items-center gap-2 font-medium">
            <Logo className="size-6" decorative />
            {/* The mark is decorative wherever the name is written beside it;
                on a phone, where the name is hidden, the link needs its own. */}
            <span className="sr-only sm:not-sr-only">Allstars Galaxy</span>
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            {/* Theme first, then the way in. The buttons that take somebody
                somewhere belong at the end of the bar, where the eye stops. */}
            <ModeToggle />
            <Suspense fallback={null}>
              <WayIn loadInviteeEmail={loadInviteeEmail} path={path} />
            </Suspense>
          </div>
        </div>
      </header>
      {/* The portal's own container, so a shared trip sits in the same gutters
          as the planner it mirrors (and the banner's phone bleed, which
          cancels exactly those 16px, lines up). Narrowed to the bar's
          `max-w-5xl` so the page lines up under it. */}
      <main className="flex flex-1 flex-col">
        <PortalPageContainer className="max-w-5xl max-sm:pt-6">{children}</PortalPageContainer>
      </main>
    </>
  );
}

async function WayIn({
  loadInviteeEmail,
  path,
}: {
  loadInviteeEmail: () => Promise<string | null>;
  path: string;
}): Promise<React.ReactElement> {
  const [inviteeEmail, currentUser] = await Promise.all([loadInviteeEmail(), getCurrentUser()]);
  return (
    <ShareCta
      inviteeEmail={inviteeEmail}
      currentUserEmail={currentUser?.email ?? null}
      nextPath={path}
      signupsOpen={signupsAllowed()}
    />
  );
}
