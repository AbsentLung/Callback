import { Redirect } from 'expo-router';
import { useMe } from '../api/me';

// Only the home route decides, so direct links still work. Waits for /me so Matches doesn't flash first.
export default function Index() {
  const me = useMe();
  if (me.isPending) return null;
  // Setup shows only while Core says it hasn't been done; an older Core without the field skips it.
  return <Redirect href={me.data?.onboardedAt === null ? '/welcome' : '/matches'} />;
}
