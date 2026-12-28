import { Switch } from "@/components/ui/switch";
import { OptionRow } from "@/components/travel/message-option-row";
import { messagePayments, type MessageReader } from "@/lib/travel/share-message";

/** The switch that lists each payment in a message, or why there is nothing to list. */
export function PaymentBreakdownRow({
  id,
  readers,
  checked,
  onCheckedChange,
}: {
  id: string;
  readers: MessageReader[];
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}): React.ReactElement {
  const listed = readers.some((reader) => messagePayments(reader).length > 0);
  const logged = readers.some(({ trip, memberId }) =>
    trip.contributions.some((c) => (memberId === null || c.memberId === memberId) && Number(c.amount) > 0)
  );
  const hint = listed
    ? "Each payment's day and amount"
    : logged
      ? "Needs a price on the trip first"
      : "No payments logged yet";
  return (
    <OptionRow id={id} label="Payment breakdown" hint={hint}>
      <Switch id={id} checked={listed && checked} onCheckedChange={onCheckedChange} disabled={!listed} />
    </OptionRow>
  );
}
