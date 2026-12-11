import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { loadMatches, type MatchSummary } from '@/lib/discovery';
import { Body, ErrorText, ScrollScreen, Title } from '@/ui/components';
import { colors, spacing } from '@/ui/theme';

export default function MatchesScreen() {
  const [items, setItems] = useState<MatchSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadMatches()
        .then(setItems)
        .catch(() => setError('Não foi possível carregar seus matches.'));
    }, []),
  );

  return (
    <ScrollScreen>
      <Title>Matches</Title>
      {items === null && !error ? <Body>Carregando…</Body> : null}
      {items?.length === 0 ? (
        <Body>Quando a curtida for recíproca, o match aparece aqui.</Body>
      ) : null}
      {items?.map((m) => (
        <Pressable
          key={m.match_id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/match/[id]', params: { id: m.match_id } })}
          style={styles.row}
        >
          <Text style={styles.name}>{m.display_name ?? 'Sem nome'}</Text>
          <Text style={styles.meta}>Ver restaurantes sugeridos</Text>
        </Pressable>
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    padding: spacing.md,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  name: { fontSize: 18, fontWeight: '700', color: colors.text },
  meta: { fontSize: 14, color: colors.muted },
});
