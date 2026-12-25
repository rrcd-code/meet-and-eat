// Importa cada peso pelo subcaminho: a raiz do pacote faz `require` de todos os
// TTF e o export levaria pesos que o app não usa (GK60-1).
import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { accountRoute } from '@/lib/account-route';
import { SessionProvider, useSession } from '@/providers/session';
import { BrandLoading } from '@/ui/Illustrations';
import { colors } from '@/ui/theme';

// Mantém a splash até as fontes da marca carregarem (evita "piscar" a fonte do sistema).
SplashScreen.preventAutoHideAsync().catch(() => undefined);

function RootNavigator() {
  const { session, account, loading } = useSession();

  if (loading || (session && !account)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <BrandLoading />
      </View>
    );
  }

  // Lista positiva (QA62-12): só "active" chega às tabs e só "pending_onboarding" ao onboarding (data de
  // nascimento + consentimentos + 5 passos). Suspensa, banida, menor, excluída ou status desconhecido → blocked.
  // Regra do app. O servidor só segue a lista positiva depois do M13-C (exceções do QA65-1), e mesmo então a
  // suspensa/banida ainda revoga o consentimento de genero_preferencia e restricoes_alimentares (D-40, D-41).
  const route = accountRoute(!!session, account?.status);
  const signedIn = route !== 'auth';
  const blocked = route === 'blocked';
  const onboarding = route === 'onboarding';
  const ready = route === 'ready';

  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    >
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
        <Stack.Screen name="licenses" />
        <Stack.Screen name="edit/photos" />
        <Stack.Screen name="edit/about" />
        <Stack.Screen name="edit/food" />
        <Stack.Screen name="edit/dietary" />
        <Stack.Screen name="edit/favorites" />
        <Stack.Screen name="edit/availability" />
        <Stack.Screen name="edit/prompts" />
        <Stack.Screen name="edit/details" />
        <Stack.Screen name="edit/food-visibility" />
        <Stack.Screen name="edit/children" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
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
          <StatusBar style="light" />
          <RootNavigator />
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
