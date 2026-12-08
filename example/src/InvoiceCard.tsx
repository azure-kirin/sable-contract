// An invoice card written the quick way, with raw values a design system
// already has tokens for. `npm run example` lists what `sable lint` finds here;
// InvoiceCard.fixed.tsx says the same with tokens.
import { Button, Card, Text } from "@sable/ui";

export function InvoiceCard({ number, amount }: { number: string; amount: string }) {
  return (
    <Card data-slot="invoice-card" className="relative w-[22rem] p-[18px]">
      <div data-slot="invoice-header" className="flex items-center justify-between gap-1.5">
        <Text variant="heading">{number}</Text>
        <span data-slot="invoice-status" className="absolute top-2 right-2 z-50 bg-amber-500 text-black">
          Overdue
        </span>
      </div>
      <p data-slot="invoice-amount" className="tabular-nums" style={{ color: "#a39e98" }}>
        {amount}
      </p>
      <Button className="transition-opacity duration-200">Send reminder</Button>
    </Card>
  );
}
