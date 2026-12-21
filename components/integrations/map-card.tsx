import { MapPin } from "lucide-react";

import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { PlaceMap } from "@/components/integrations/place-map";
import { Text } from "@/components/ui/typography";

/**
 * A place on a map, the way the integrations show one: the map fills what is
 * left of the side column, so its bottom lines up with the left column's.
 * `query` is what Google Maps searches for: a Plus Code or "lat,lng".
 */
export function MapCard({
  title,
  description,
  query,
  address,
  label,
  footer,
}: {
  title: string;
  description?: React.ReactNode;
  query: string;
  address: string;
  /** Names the map for a screen reader: "Map of …". */
  label: string;
  footer?: React.ReactNode;
}): React.ReactElement {
  return (
    <Card className="flex-1">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <PlaceMap query={query} label={label} className="min-h-56 flex-1" />
        <Text variant="muted" className="flex items-start gap-1.5">
          <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere">{address}</span>
        </Text>
      </CardContent>
      {footer && <CardFooter className="grid grid-cols-2 gap-2">{footer}</CardFooter>}
    </Card>
  );
}
