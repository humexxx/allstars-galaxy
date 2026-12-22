"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, KeyRound, LockKeyhole, MailCheck, Trash2, Unplug } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Mono, Text } from "@/components/ui/typography";
import {
  confirmIntegrationCodeAction,
  connectIntegrationAction,
  disconnectIntegrationAction,
  requestIntegrationCodeAction,
  removeIntegrationAction,
} from "@/app/actions/integrations";
import { runAction } from "@/lib/actions/run";
import type { IntegrationDefinition } from "@/lib/integrations/catalog";
import type { UserIntegration } from "@/types/integrations";

/** The shape the server accepts, checked here first so a typo never spends a try. */
const CODE_PATTERN = /^[A-Za-z0-9]{4,10}$/;

/**
 * Connects the account on the provider's side. The barbershop has a password:
 * it goes to the server once, is checked against the shop, and is stored
 * sealed. Papa John's has none: it emails a code, and what is stored sealed is
 * the sign-in that code earns. Neither is ever sent back to the browser.
 */
export function AccountConnection({
  definition,
  integration,
}: {
  definition: IntegrationDefinition;
  integration: UserIntegration;
}): React.ReactElement {
  const router = useRouter();
  const [email, setEmail] = useState(integration.accountEmail ?? "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  /** Set once a code is on its way: the sealed challenge the server wants back with it. */
  const [challenge, setChallenge] = useState<string | null>(null);
  /** Why the last answer did not connect, shown under the field. */
  const [codeError, setCodeError] = useState<string | null>(null);
  /** Out of tries or expired: only a new code can follow. A plain typo leaves it usable. */
  const [spent, setSpent] = useState(false);
  const [editing, setEditing] = useState(!integration.connected);
  const [pending, startTransition] = useTransition();
  const [resending, setResending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const food = definition.provider.kind === "papajohns-order";

  const resetCode = (): void => {
    setChallenge(null);
    setCode("");
    setCodeError(null);
    setSpent(false);
  };

  const sendCode = (): void => {
    setResending(challenge !== null);
    startTransition(async () => {
      const result = await runAction(requestIntegrationCodeAction({ key: integration.key, email }), {
        success: "Code sent to your email",
        failure: "Failed to send the code",
      });
      setResending(false);
      if (!result.ok || !result.data) return;
      setChallenge(result.data.challenge);
      setCode("");
      setCodeError(null);
      setSpent(false);
      codeRef.current?.focus();
    });
  };

  const confirmCode = (sealed: string): void => {
    const typed = code.replace(/\s+/g, "");
    if (!CODE_PATTERN.test(typed)) {
      setCodeError("Enter the code from the email, as it is written there.");
      codeRef.current?.focus();
      return;
    }
    startTransition(async () => {
      try {
        const result = await confirmIntegrationCodeAction({ key: integration.key, code: typed, challenge: sealed });
        if (result.success && result.data?.status === "connected") {
          toast.success("Account connected");
          resetCode();
          setEditing(false);
          return;
        }
        if (result.success && result.data?.status === "wrong-code") {
          setChallenge(result.data.challenge);
          setCodeError("That code is not right. Check the email and type it again.");
        } else {
          setSpent(true);
          setCodeError((!result.success && result.error) || "Failed to connect the account");
        }
      } catch {
        setCodeError("The server did not answer. Try again.");
      }
      codeRef.current?.focus();
    });
  };

  const connect = (e: React.FormEvent): void => {
    e.preventDefault();
    if (food) {
      if (!challenge || spent) return sendCode();
      return confirmCode(challenge);
    }
    startTransition(async () => {
      const result = await runAction(connectIntegrationAction({ key: integration.key, email, password }), {
        success: "Account connected",
        failure: "Failed to connect the account",
      });
      setPassword("");
      if (result.ok) setEditing(false);
    });
  };

  const switchEmail = (): void => {
    resetCode();
    // The email field stays mounted (only its read-only flag changes), so it can take focus now.
    emailRef.current?.focus();
  };

  const asksForCode = food && (challenge === null || spent);
  const submitLabel = asksForCode
    ? pending
      ? "Sending…"
      : challenge === null
        ? "Send code"
        : "Send a new code"
    : pending && !resending
      ? "Checking…"
      : "Connect";

  const cancel = (): void => {
    resetCode();
    setEditing(false);
  };

  const disconnect = async (): Promise<void> => {
    const result = await runAction(disconnectIntegrationAction(integration.key), {
      success: "Account disconnected",
      failure: "Failed to disconnect the account",
    });
    if (result.ok) setEditing(true);
  };

  const remove = async (): Promise<void> => {
    const result = await runAction(removeIntegrationAction(integration.key), {
      success: "Integration removed",
      failure: "Failed to remove the integration",
    });
    if (result.ok) router.push("/portal/integrations");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{definition.accountLabel}</CardTitle>
        <CardDescription>
          {food
            ? integration.connected
              ? "Orders are placed with this account, as if you ordered on papajohns.cr."
              : "Enter the email of your papajohns.cr account. Papa John’s emails you a code, the same way its site signs you in."
            : integration.connected
              ? "Bookings are made with this account, as if you booked on the shop's site."
              : "Sign in with the email and password you use on the shop's “Agenda ahora” page."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {editing ? (
          <form id="connect-account" onSubmit={connect} className="max-w-md">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="integration-email">Email</FieldLabel>
                <Input
                  ref={emailRef}
                  id="integration-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  readOnly={challenge !== null}
                  className="read-only:bg-muted read-only:text-muted-foreground"
                  required
                />
              </Field>
              {food ? (
                challenge !== null && (
                  <Field>
                    <FieldLabel htmlFor="integration-code">Code from the email</FieldLabel>
                    <Input
                      ref={codeRef}
                      id="integration-code"
                      name="code"
                      autoComplete="one-time-code"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      maxLength={12}
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value);
                        if (!spent) setCodeError(null);
                      }}
                      aria-invalid={codeError !== null || undefined}
                      aria-describedby={codeError !== null ? "integration-code-error integration-code-hint" : "integration-code-hint"}
                      readOnly={spent}
                      autoFocus
                      required
                    />
                    {codeError !== null && <FieldError id="integration-code-error">{codeError}</FieldError>}
                    <FieldDescription id="integration-code-hint" className="flex items-start gap-1.5">
                      <MailCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 wrap-anywhere">
                        {spent
                          ? "Ask for a new code: each one takes a single answer."
                          : `Papa John’s sent it to ${email}. The sign-in it gives is stored encrypted, never the code.`}
                      </span>
                    </FieldDescription>
                  </Field>
                )
              ) : (
              <Field>
                <FieldLabel htmlFor="integration-password">Password</FieldLabel>
                <Input
                  id="integration-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby="integration-password-hint"
                  required
                />
                <FieldDescription id="integration-password-hint" className="flex items-start gap-1.5">
                  <LockKeyhole className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  Checked with the shop, then stored encrypted. Never shown again.
                </FieldDescription>
              </Field>
              )}
            </FieldGroup>
          </form>
        ) : (
          // Connected: who is signed in on the left, what can be done about it on the right, in
          // one row that wraps on a phone. The buttons keep their own width.
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-muted/40 p-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <KeyRound className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <Mono className="truncate text-sm">{integration.accountEmail}</Mono>
              <Badge variant="success" className="shrink-0">
                Connected
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <ArrowLeftRight data-icon="inline-start" />
                Change account
              </Button>
              <ConfirmAction
                title="Disconnect this account?"
                description="The saved sign-in is deleted. You can connect again any time."
                confirmLabel="Disconnect"
                onConfirm={disconnect}
              >
                <Button variant="ghost" size="sm">
                  <Unplug data-icon="inline-start" />
                  Disconnect
                </Button>
              </ConfirmAction>
            </div>
          </div>
        )}
      </CardContent>
      {editing ? (
        <CardFooter className="flex-wrap gap-2">
          <ConfirmAction
          title={`Remove ${definition.name}?`}
          description={`The integration and its saved sign-in are deleted. ${food ? "Orders already placed are not cancelled." : "Appointments already booked stay booked."}`}
          confirmLabel="Remove"
          onConfirm={remove}
        >
          <Button variant="ghost" size="sm" className="text-muted-foreground">
            <Trash2 data-icon="inline-start" />
            Remove
          </Button>
        </ConfirmAction>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {challenge !== null ? (
              <Button variant="ghost" onClick={integration.connected ? cancel : switchEmail} disabled={pending}>
                {integration.connected ? "Cancel" : "Use another email"}
              </Button>
            ) : (
              integration.connected && (
                <Button variant="ghost" onClick={cancel} disabled={pending}>
                  Cancel
                </Button>
              )
            )}
            {challenge !== null && !spent && (
              <Button variant="outline" onClick={sendCode} disabled={pending}>
                {resending ? "Sending…" : "Send a new code"}
              </Button>
            )}
            <Button type="submit" form="connect-account" disabled={pending}>
              {submitLabel}
            </Button>
          </div>
        </CardFooter>
      ) : (
        // Removing the integration is its own, quieter line: it is not about the account.
        <CardFooter className="justify-between gap-2 border-t">
          <Text variant="small">Removing it also deletes the saved sign-in.</Text>
          <ConfirmAction
            title={`Remove ${definition.name}?`}
            description={`The integration and its saved sign-in are deleted. ${food ? "Orders already placed are not cancelled." : "Appointments already booked stay booked."}`}
            confirmLabel="Remove"
            onConfirm={remove}
          >
            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive">
              <Trash2 data-icon="inline-start" />
              Remove {definition.name}
            </Button>
          </ConfirmAction>
        </CardFooter>
      )}
    </Card>
  );
}
