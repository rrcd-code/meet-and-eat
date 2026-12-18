import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { signOut } from '@/lib/auth';
import { deleteAccount } from '@/lib/chat';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ErrorText, ScrollScreen, Title } from '@/ui/components';
import { colors, type } from '@/ui/theme';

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
      <Card tone="flat">
        <Ionicons name="construct-outline" size={24} color={colors.brand} />
        <Text style={styles.cardText}>
          A edição do perfil e da privacidade chega numa próxima entrega.
        </Text>
      </Card>
      <Button
        title="Sair"
        variant="secondary"
        icon="log-out-outline"
        onPress={() => void signOut()}
      />
      <Button
        title={busy ? 'Excluindo…' : 'Excluir minha conta'}
        variant="danger"
        icon="trash-outline"
        onPress={confirmDelete}
        disabled={busy}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  cardText: { ...type.body, color: colors.text },
});
