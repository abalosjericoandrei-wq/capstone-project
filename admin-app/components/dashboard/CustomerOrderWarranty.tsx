import Link from 'next/link';
import { useCoverage } from '@/data/appointments/warranty-coverage';
import { WarrantyCoverage } from '@/components/appointments/WarrantyCoverage';

export function CustomerOrderWarranty({ orderId, userId }: { orderId: string; userId: string }) {
  const query = useCoverage('customer', orderId, userId);
  if (query.isPending) return <p role="status">Checking warranty coverage…</p>;
  if (query.isError) return <p role="alert">Warranty information is unavailable. <Link href="/#branches" prefetch={false} className="underline">Contact your branch</Link></p>;
  if (!query.data.length) return null;
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="font-semibold">Warranty information</h2>
      {query.data.map(unit => (
        <div key={unit.id} className="space-y-2 border-t pt-3">
          <h3 className="text-sm font-semibold">{unit.model} · {unit.variant} · SN {unit.serial}</h3>
          <WarrantyCoverage unit={unit} customer />
        </div>
      ))}
      <p className="text-sm text-muted-foreground">Each claim requires assessment. Maintenance coverage does not guarantee free parts or replacement.</p>
    </section>
  );
}
