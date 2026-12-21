import { ExternalLink, MapPin, Phone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/typography";
import type { IntegrationDefinition, IntegrationPlace } from "@/lib/integrations/catalog";

const mapsQuery = (place: IntegrationPlace): string => encodeURIComponent(place.plusCode);

/**
 * Where the shop is: a map on its Plus Code (the shop publishes no
 * coordinates, and a Plus Code puts the pin on its door), the address the
 * way it gives it, and the two things done from here: directions and a call.
 */
export function ShopLocation({ definition }: { definition: IntegrationDefinition & { place: IntegrationPlace } }): React.ReactElement {
  const { place } = definition;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Location</CardTitle>
        <CardDescription>{definition.name}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="overflow-hidden rounded-lg bg-muted ring-1 ring-border">
          <iframe
            title={`Map of ${definition.name}, ${definition.location}`}
            src={`https://www.google.com/maps?q=${mapsQuery(place)}&z=16&output=embed`}
            className="aspect-4/3 w-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
        <Text variant="muted" className="flex items-start gap-1.5">
          <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere">{place.address}</span>
        </Text>
      </CardContent>
      <CardFooter className="grid grid-cols-2 gap-2">
        <Button asChild variant="outline" size="sm">
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${mapsQuery(place)}`} target="_blank" rel="noreferrer">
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
      </CardFooter>
    </Card>
  );
}
