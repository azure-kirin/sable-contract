// The same card the token way: spacing on the 4 px ladder, colour from Sable's
// roles and `tone`, a layer inside the component, a motion token. `sable lint`
// passes it.
import { Button, Card, Text } from "@sable/ui";

export function InvoiceCard({ number, amount }: { number: string; amount: string }) {
  return (
    <Card data-slot="invoice-card" className="relative w-88 p-5">
      <div data-slot="invoice-header" className="flex items-center justify-between gap-2">
        <Text variant="heading">{number}</Text>
        <span data-slot="invoice-status" className="absolute top-2 right-2 z-1 tint-warning/14 text-warning">
          Overdue
        </span>
      </div>
      <Text variant="body" tone="secondary" className="tabular-nums">
        {amount}
      </Text>
      <Button className="transition-opacity duration-fast">Send reminder</Button>
    </Card>
  );
}
