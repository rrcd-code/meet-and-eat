import {
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from '@expo-google-fonts/bricolage-grotesque';
import {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
} from '@expo-google-fonts/figtree';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '@/providers/session';
import { LogoMark } from '@/ui/Logo';
import { colors, spacing } from '@/ui/theme';

// Mantém a splash até as fontes da marca carregarem (evita "piscar" a fonte do sistema).
SplashScreen.preventAutoHideAsync().catch(() => undefined);

function RootNavigator() {
  const { session, account, loading } = useSession();

  if (loading || (session && !account)) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.lg,
          backgroundColor: colors.background,
        }}
      >
        <LogoMark size={64} />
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
        <Stack.Screen name="menu/[restaurantId]" />
        <Stack.Screen name="surprise/[reservationId]" />
        <Stack.Screen name="surprise/plan" />
        <Stack.Screen name="surprise/accept" />
        <Stack.Screen name="report" options={{ presentation: 'modal' }} />
        <Stack.Screen name="privacy" />
        <Stack.Screen name="edit/photos" />
        <Stack.Screen name="edit/about" />
        <Stack.Screen name="edit/food" />
        <Stack.Screen name="edit/dietary" />
        <Stack.Screen name="edit/favorites" />
        <Stack.Screen name="edit/availability" />
        <Stack.Screen name="edit/prompts" />
        <Stack.Screen name="edit/details" />
        <Stack.Screen name="edit/food-visibility" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
  });
  const fontsReady = fontsLoaded || !!fontError;

  useEffect(() => {
    // Se a fonte falhar, segue com a do sistema em vez de travar na splash.
    if (fontsReady) SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsReady]);

  if (!fontsReady) return null;

  return (
    // raiz dos gestos (pilha de cartões do UX-2)
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SessionProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
