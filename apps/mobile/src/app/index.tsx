import { signOut } from '@/lib/auth';
import { Body, PrimaryButton, Screen, Title } from '@/ui/components';

export default function HomeScreen() {
  return (
    <Screen>
      <Title>Bem-vindo(a) ao Meet & Eat</Title>
      <Body>Seu acesso está confirmado. O onboarding gastronômico chega no próximo marco.</Body>
      <PrimaryButton title="Sair" onPress={() => void signOut()} />
    </Screen>
  );
}
