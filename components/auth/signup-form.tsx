"use client"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useWarm } from "@/components/ui/deferred"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldError,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Heading, Text } from "@/components/ui/typography"
import { AuthService, preloadAuth } from "@/lib/auth/auth-client"
import { safeNextPath } from "@/lib/auth/safe-next"
import { signupSchema, type SignupData } from "@/schemas/auth"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"

import { GoogleButton } from "./google-button"

export function SignupForm({
  className,
  ...props
}: React.ComponentProps<"form">) {
  useWarm(preloadAuth)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const searchParams = useSearchParams()
  const prefillEmail = searchParams.get("email") ?? ""
  // Same allow-list as the login form — only same-origin paths survive.
  const nextRaw = searchParams.get("next")
  const next = safeNextPath(nextRaw)
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login"

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupData>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      email: prefillEmail,
    },
  })

  const onSubmit = async (data: SignupData): Promise<void> => {
    setError(null)

    try {
      await AuthService.signUpWithEmail(data.email, data.password, data.name, next)
      // Supabase holds the account until the email is confirmed, so the next
      // stop is the login page with that instruction on it.
      const params = new URLSearchParams({
        message: "Check your email for confirmation link",
      })
      if (next) params.set("next", next)
      router.push(`/login?${params.toString()}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error initializing signup")
    }
  }

  const isLoading = isSubmitting || isGoogleLoading

  return (
    <form
      className={cn("flex flex-col gap-6", className)}
      onSubmit={handleSubmit(onSubmit)}
      onFocus={() => void preloadAuth()}
      noValidate
      {...props}
    >
      <FieldGroup>
        <div className="flex flex-col items-center gap-1 text-center">
          <Heading level="title" as="h1">Create an account</Heading>
          <Text variant="muted" className="text-balance">
            Enter your email below to create your account
          </Text>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="name">Full name</FieldLabel>
          <Input id="name" type="text" placeholder="John Doe…" autoComplete="name" aria-invalid={!!errors.name} {...register("name")} />
          <FieldError errors={[errors.name]} />
        </Field>
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" type="email" placeholder="m@example.com…" autoComplete="email" spellCheck={false} autoCapitalize="none" aria-invalid={!!errors.email} {...register("email")} />
          <FieldError errors={[errors.email]} />
          <FieldDescription>
            We&apos;ll use this to contact you. We won&apos;t share your email.
          </FieldDescription>
        </Field>
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
          <FieldError errors={[errors.password]} />
          <FieldDescription>
            Must be at least 8 characters.
          </FieldDescription>
        </Field>
        <Field data-invalid={!!errors.confirmPassword}>
          <FieldLabel htmlFor="confirm-password">Confirm password</FieldLabel>
          <Input id="confirm-password" type="password" autoComplete="new-password" aria-invalid={!!errors.confirmPassword} {...register("confirmPassword")} />
          <FieldError errors={[errors.confirmPassword]} />
        </Field>
        <Field>
          <Button type="submit" disabled={isLoading} className="w-full">
            {isSubmitting ? "Creating account…" : "Create account"}
          </Button>
        </Field>
        <FieldSeparator>Or continue with</FieldSeparator>
        <Field>
          <GoogleButton
            next={next}
            disabled={isLoading}
            onError={setError}
            onPendingChange={setIsGoogleLoading}
          />
          <FieldDescription className="px-6 text-center">
            Already have an account? <Link href={loginHref} className="relative pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2">Log in</Link>
          </FieldDescription>
        </Field>
      </FieldGroup>
    </form>
  )
}
