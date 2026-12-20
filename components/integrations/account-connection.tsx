"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LockKeyhole, MailCheck, Trash2, Unplug } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Mono } from "@/components/ui/typography";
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
  const [editing, setEditing] = useState(!integration.connected);
  const [pending, startTransition] = useTransition();
  const food = definition.provider.kind === "papajohns-order";

  const sendCode = (): void => {
    startTransition(async () => {
      const result = await runAction(requestIntegrationCodeAction({ key: integration.key, email }), {
        success: "Code sent to your email",
        failure: "Failed to send the code",
      });
      setCode("");
      if (result.ok && result.data) setChallenge(result.data.challenge);
    });
  };

  const connect = (e: React.FormEvent): void => {
    e.preventDefault();
    if (food && !challenge) return sendCode();
    startTransition(async () => {
      if (food && challenge) {
        const result = await runAction(confirmIntegrationCodeAction({ key: integration.key, code, challenge }), {
          success: "Account connected",
          failure: "Failed to connect the account",
        });
        setCode("");
        if (result.ok) {
          setChallenge(null);
          setEditing(false);
        }
        return;
      }
      const result = await runAction(connectIntegrationAction({ key: integration.key, email, password }), {
        success: "Account connected",
        failure: "Failed to connect the account",
      });
      setPassword("");
      if (result.ok) setEditing(false);
    });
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
              : "Enter the email of your papajohns.cr account. Papa John's emails you a code, the same way its site signs you in."
            : integration.connected
              ? "Bookings are made with this account, as if you booked on the shop's site."
              : "Sign in with the email and password you use on the shop's “Agenda ahora” page."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {editing ? (
          <form id="connect-account" onSubmit={connect}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="integration-email">Email</FieldLabel>
                <Input
                  id="integration-email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  readOnly={challenge !== null}
                  required
                />
              </Field>
              {food ? (
                challenge !== null && (
                  <Field>
                    <FieldLabel htmlFor="integration-code">Code from the email</FieldLabel>
                    <Input
                      id="integration-code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      autoFocus
                      required
                    />
                    <FieldDescription className="flex items-start gap-1.5">
                      <MailCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      Papa John&apos;s sent it to {email}. The sign-in it gives is stored encrypted, never the code.
                    </FieldDescription>
                  </Field>
                )
              ) : (
              <Field>
                <FieldLabel htmlFor="integration-password">Password</FieldLabel>
                <Input
                  id="integration-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <FieldDescription className="flex items-start gap-1.5">
                  <LockKeyhole className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  Checked with the shop, then stored encrypted. Never shown again.
                </FieldDescription>
              </Field>
              )}
            </FieldGroup>
          </form>
        ) : (
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
            <Mono className="truncate text-sm">{integration.accountEmail}</Mono>
          </div>
        )}
      </CardContent>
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
          {editing ? (
            <>
              {challenge !== null ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setChallenge(null);
                    setCode("");
                  }}
                  disabled={pending}
                >
                  Use another email
                </Button>
              ) : (
                integration.connected && (
                  <Button variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
                    Cancel
                  </Button>
                )
              )}
              {challenge !== null && (
                <Button variant="outline" onClick={sendCode} disabled={pending}>
                  Send a new code
                </Button>
              )}
              <Button type="submit" form="connect-account" disabled={pending}>
                {food && challenge === null ? (pending ? "Sending…" : "Send code") : pending ? "Checking…" : "Connect"}
              </Button>
            </>
          ) : (
            <>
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
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                Change account
              </Button>
            </>
          )}
        </div>
      </CardFooter>
    </Card>
  );
}
