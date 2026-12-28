import type { Metadata } from "next"

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"

export const metadata: Metadata = {
  title: "Reset password",
  description: "Request a password reset for your Allstars Galaxy account.",
}

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />
}
