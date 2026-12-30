import { redirect } from "next/navigation"
import type { Metadata } from "next"

import { UpdatePasswordForm } from "@/components/auth/update-password-form"
import { createClient } from "@/lib/supabase-server"

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false },
}

export default async function UpdatePasswordPage() {
  // The reset link signs the user in before landing here; without a session
  // there is no account to set a password on, so send them to ask again.
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect("/forgot-password")

  return <UpdatePasswordForm />
}
