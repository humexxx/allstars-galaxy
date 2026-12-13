"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { addIntegrationAction } from "@/app/actions/integrations";
import { runAction } from "@/lib/actions/run";

export function AddIntegrationButton({ integrationKey }: { integrationKey: string }): React.ReactElement {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await runAction(addIntegrationAction(integrationKey), {
            success: "Integration added",
            failure: "Failed to add the integration",
          });
          if (result.ok) router.refresh();
        })
      }
    >
      <Plus data-icon="inline-start" />
      Add integration
    </Button>
  );
}
