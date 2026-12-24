import { useState } from 'react';
import { blockedText } from '@/lib/account-route';
import { signOut } from '@/lib/auth';
import { deleteAccount } from '@/lib/chat';
import { useSession } from '@/providers/session';
import { Body, ErrorText, PrimaryButton, Screen, SecondaryButton, Title } from '@/ui/components';

export default function BlockedScreen() {
  const { account } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = account?.status;
  const text = blockedText(status);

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
