"use client"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useWarm } from "@/components/ui/deferred"
import {
  Field,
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
import { loginSchema, type LoginData } from "@/schemas/auth"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"

import { GoogleButton } from "./google-button"

export function LoginForm({
  className,
  /** Hides the sign-up link while the app isn't taking new accounts. The real
   *  gate is server-side (see lib/auth/signups.ts); this just avoids offering
   *  a door that's shut. */
  signupsOpen = true,
  ...props
}: React.ComponentProps<"form"> & { signupsOpen?: boolean }) {
  useWarm(preloadAuth)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  // OAuth failures come back as ?error= from /auth/callback. Read it on every
  // render rather than seeding state from it once: a second failed OAuth round
  // trip changes the URL without remounting the form.
  const [submitError, setError] = useState<string | null>(null)
  const [urlErrorDismissed, setUrlErrorDismissed] = useState(false)
  const urlError = urlErrorDismissed ? null : searchParams.get("error")
  const error = submitError ?? urlError
  // Sign-up hands off here with ?message= ("check your email"); it was written
  // but never read, so a new account landed on a bare login form.
  const message = searchParams.get("message")
  const next = safeNextPath(searchParams.get("next")) ?? "/portal"
  const signupHref =
    next === "/portal" ? "/signup" : `/signup?next=${encodeURIComponent(next)}`

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginData>({
    resolver: zodResolver(loginSchema),
  })

  const onSubmit = async (data: LoginData): Promise<void> => {
    setError(null)
    setUrlErrorDismissed(true)

    try {
      await AuthService.loginWithPassword(data.email, data.password)
      router.push(next)
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error initializing login")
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
          <Heading level="title" as="h1">Log in to your account</Heading>
          <Text variant="muted" className="text-balance">
            Enter your email below to log in
          </Text>
        </div>
        
        {message && !error && (
          <Alert role="status">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" type="email" placeholder="m@example.com…" autoComplete="email" spellCheck={false} autoCapitalize="none" aria-invalid={!!errors.email} {...register("email")} />
          <FieldError errors={[errors.email]} />
        </Field>
        <Field data-invalid={!!errors.password}>
          <div className="flex items-center">
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Link
              href="/forgot-password"
              className="relative ml-auto text-sm underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2"
            >
              Forgot your password?
            </Link>
          </div>
          <Input id="password" type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register("password")} />
          <FieldError errors={[errors.password]} />
        </Field>
        <Field>
          <Button type="submit" disabled={isLoading} className="w-full">
            {isSubmitting ? "Logging in…" : "Log in"}
          </Button>
        </Field>
        <FieldSeparator>Or continue with</FieldSeparator>
        <Field>
          <GoogleButton
            next={next === "/portal" ? null : next}
            disabled={isLoading}
            onError={setError}
            onPendingChange={setIsGoogleLoading}
          />
        </Field>

        {signupsOpen && (
          <div className="text-center text-sm">
            Don&apos;t have an account?{" "}
            <Link href={signupHref} className="relative underline underline-offset-4 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2">
              Sign up
            </Link>
          </div>
        )}
      </FieldGroup>
    </form>
  )
}
