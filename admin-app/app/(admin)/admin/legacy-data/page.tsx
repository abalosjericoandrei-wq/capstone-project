import { legacyOptions } from '@/data/actions/legacy';
import { HistoricalData } from '@/components/admin/legacy/HistoricalData';

export default async function Page() {
  return <HistoricalData options={await legacyOptions()} />;
}
