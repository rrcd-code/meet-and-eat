import { Redirect } from 'expo-router';
import { useSession } from '@/providers/session';

export default function OnboardingStart() {
  const { account } = useSession();
  return <Redirect href={account?.hasBirthDate ? '/consent' : '/birth-date'} />;
}
