import { createInitialPersistedState } from '@/lib/store/workspace-store';
import { RosterWorkspace } from '@/components/RosterWorkspace';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const initialState = createInitialPersistedState();
  return <RosterWorkspace initialState={initialState} />;
}
