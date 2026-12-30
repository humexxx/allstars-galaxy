import Link from "next/link"

import { AuthAside } from "@/components/auth/auth-aside"
import { Logo } from "@/components/logo"

/** The frame of the auth pages; it stays mounted while moving between them. */
export default function AuthLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <main className="grid min-h-svh lg:grid-cols-2">
      <section className="flex flex-col gap-4 p-6 md:p-12">
        <header className="flex justify-center gap-2 md:justify-start">
          <Link
            href="/"
            className="relative flex items-center gap-2 font-medium pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1.5"
          >
            <Logo className="size-6" decorative />
            Allstars Galaxy
          </Link>
        </header>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-xs">{children}</div>
        </div>
      </section>
      <AuthAside />
    </main>
  )
}
