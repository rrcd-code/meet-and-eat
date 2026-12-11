import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '@/providers/session';
import { colors } from '@/ui/theme';

function RootNavigator() {
  const { session, account, loading } = useSession();

  if (loading || (session && !account)) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.background,
        }}
      >
        <ActivityIndicator accessibilityLabel="Carregando" color={colors.primary} />
      </View>
    );
  }

  const signedIn = !!session;
  const blocked =
    signedIn &&
    (account?.status === 'underage' ||
      account?.status === 'suspended' ||
      account?.status === 'deleted');
  // Onboarding cobre data de nascimento + consentimentos + 5 passos; só "active" chega à tela inicial.
  const onboarding = signedIn && !blocked && account?.status === 'pending_onboarding';
  const ready = signedIn && !blocked && account?.status === 'active';

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={blocked}>
        <Stack.Screen name="blocked" />
      </Stack.Protected>
      <Stack.Protected guard={onboarding}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="match/[id]" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="plan/[matchId]" />
        <Stack.Screen name="report" options={{ presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <RootNavigator />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
