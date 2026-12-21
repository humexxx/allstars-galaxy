import { ExternalLink, Phone } from "lucide-react";

import { MapCard } from "@/components/integrations/map-card";
import { Button } from "@/components/ui/button";
import type { IntegrationDefinition, IntegrationPlace } from "@/lib/integrations/catalog";

/**
 * Where the shop is: a map on its Plus Code (the shop publishes no
 * coordinates, and a Plus Code puts the pin on its door), the address the
 * way it gives it, and the two things done from here: directions and a call.
 */
export function ShopLocation({ definition }: { definition: IntegrationDefinition & { place: IntegrationPlace } }): React.ReactElement {
  const { place } = definition;
  return (
    <MapCard
      title="Location"
      description={definition.name}
      query={place.plusCode}
      address={place.address}
      label={`${definition.name}, ${definition.location}`}
      footer={
        <>
          <Button asChild variant="outline" size="sm">
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place.plusCode)}`}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink data-icon="inline-start" />
              Directions
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={`tel:+506${place.phone.replace(/\D/g, "")}`}>
              <Phone data-icon="inline-start" />
              Call {place.phone}
            </a>
          </Button>
        </>
      }
    />
  );
}
