import type { Metadata } from "next"
import { Suspense } from "react"

import { LoginForm } from "@/components/auth/login-form"
import { signupsAllowed } from "@/lib/auth/signups"
import { FormSkeleton } from "@/components/skeletons/form-skeleton"

export const metadata: Metadata = {
  title: "Log in",
  description: "Sign in to your Allstars Galaxy workspace.",
}

export default function LoginPage() {
  return (
    <Suspense fallback={<FormSkeleton rows={2} />}>
      <LoginForm signupsOpen={signupsAllowed()} />
    </Suspense>
  )
}
