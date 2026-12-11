import { signOut } from '@/lib/auth';
import { useSession } from '@/providers/session';
import { Body, PrimaryButton, Screen, Title } from '@/ui/components';

export default function BlockedScreen() {
  const { account } = useSession();
  const underage = account?.status === 'underage';
  return (
    <Screen>
      <Title>{underage ? 'Conta não disponível' : 'Conta suspensa'}</Title>
      <Body>
        {underage
          ? 'O Meet & Eat é exclusivo para maiores de 18 anos.'
          : 'Sua conta está suspensa enquanto analisamos uma denúncia. Fale com o suporte para saber mais.'}
      </Body>
      <PrimaryButton title="Sair" onPress={() => void signOut()} />
    </Screen>
  );
}
