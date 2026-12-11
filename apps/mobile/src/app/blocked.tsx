import { signOut } from '@/lib/auth';
import { useSession } from '@/providers/session';
import { Body, PrimaryButton, Screen, Title } from '@/ui/components';

export default function BlockedScreen() {
  const { account } = useSession();
  const status = account?.status;
  const text =
    status === 'underage'
      ? { title: 'Conta não disponível', body: 'O Meet & Eat é exclusivo para maiores de 18 anos.' }
      : status === 'deleted'
        ? {
            title: 'Conta excluída',
            body: 'Esta conta foi excluída. Para voltar, crie uma nova conta.',
          }
        : {
            title: 'Conta suspensa',
            body: 'Sua conta está suspensa enquanto analisamos uma denúncia. Fale com o suporte para saber mais.',
          };
  return (
    <Screen>
      <Title>{text.title}</Title>
      <Body>{text.body}</Body>
      <PrimaryButton title="Sair" onPress={() => void signOut()} />
    </Screen>
  );
}
