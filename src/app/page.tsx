import { loadWorkspaceSnapshot } from '@/lib/db/repository';
import { RosterWorkspace } from '@/components/RosterWorkspace';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const initialSnapshot = await loadWorkspaceSnapshot();
  return <RosterWorkspace initialSnapshot={initialSnapshot} />;
}
