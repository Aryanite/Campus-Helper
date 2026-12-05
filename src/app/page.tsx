import { getTimetableService } from '@/lib/timetable-service';
import { getBootstrapData } from '@/lib/availability-engine';
import { CampusHelperClient } from '@/components/CampusHelperClient';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const timetable = await getTimetableService();
  return <CampusHelperClient initialData={getBootstrapData(timetable)} />;
}
