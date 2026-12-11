import { useState } from 'react';
import { Alert } from 'react-native';
import { signOut } from '@/lib/auth';
import { deleteAccount } from '@/lib/chat';
import {
  Body,
  ErrorText,
  PrimaryButton,
  ScrollScreen,
  SecondaryButton,
  Title,
} from '@/ui/components';

export default function ProfileScreen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function confirmDelete() {
    Alert.alert(
      'Excluir conta?',
      'Seu perfil, fotos, gostos, matches e mensagens serão apagados. Isso não pode ser desfeito.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: () => {
            setBusy(true);
            setError(null);
            deleteAccount()
              .catch(() => setError('Não foi possível excluir agora. Tente novamente.'))
              .finally(() => setBusy(false));
          },
        },
      ],
    );
  }

  return (
    <ScrollScreen>
      <Title>Seu perfil</Title>
      <Body>A edição do perfil e da privacidade chega numa próxima entrega.</Body>
      <PrimaryButton title="Sair" onPress={() => void signOut()} />
      <SecondaryButton
        title={busy ? 'Excluindo…' : 'Excluir minha conta'}
        onPress={confirmDelete}
        disabled={busy}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}
