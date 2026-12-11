import { useState } from 'react';
import { signOut } from '@/lib/auth';
import { deleteAccount } from '@/lib/chat';
import { useSession } from '@/providers/session';
import { Body, ErrorText, PrimaryButton, Screen, SecondaryButton, Title } from '@/ui/components';

export default function BlockedScreen() {
  const { account } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = account?.status;
  const text =
    status === 'underage'
      ? { title: 'Conta não disponível', body: 'O Meet & Eat é exclusivo para maiores de 18 anos.' }
      : status === 'deleted'
        ? {
            title: 'Exclusão em andamento',
            body: 'Seus dados já foram removidos do app. Toque em "Concluir exclusão" para apagar também o seu login.',
          }
        : {
            title: 'Conta suspensa',
            body: 'Sua conta está suspensa enquanto analisamos uma denúncia. Fale com o suporte para saber mais.',
          };

  function finishDeletion() {
    setBusy(true);
    setError(null);
    deleteAccount()
      .catch(() => setError('Ainda não foi possível concluir. Tente de novo em instantes.'))
      .finally(() => setBusy(false));
  }

  return (
    <Screen>
      <Title>{text.title}</Title>
      <Body>{text.body}</Body>
      {status === 'deleted' ? (
        <PrimaryButton title="Concluir exclusão" onPress={finishDeletion} loading={busy} />
      ) : null}
      <SecondaryButton title="Sair" onPress={() => void signOut()} />
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Screen>
  );
}
