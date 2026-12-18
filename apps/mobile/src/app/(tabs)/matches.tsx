import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { loadMatches, type MatchSummary } from '@/lib/discovery';
import { Avatar } from '@/ui/Avatar';
import { ErrorText, ScrollScreen, Title } from '@/ui/components';
import { EmptyState } from '@/ui/EmptyState';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, radii, shadows, spacing, type } from '@/ui/theme';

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
      {items === null && !error ? (
        <SkeletonGroup variant="list" accessibilityLabel="Carregando…" />
      ) : null}
      {items?.length === 0 ? (
        <EmptyState
          icon="chatbubbles-outline"
          title="Nenhum match ainda"
          text="Quando a curtida for recíproca, o match aparece aqui."
        />
      ) : null}
      {items?.map((m) => {
        const name = m.display_name ?? 'Sem nome';
        return (
          <Pressable
            key={m.match_id}
            accessibilityRole="button"
            accessibilityLabel={`${name}. Ver restaurantes sugeridos`}
            onPress={() => router.push({ pathname: '/match/[id]', params: { id: m.match_id } })}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Avatar name={m.display_name} size={56} />
            <View style={styles.texts}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.meta}>Ver restaurantes sugeridos</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </Pressable>
        );
      })}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  pressed: { opacity: 0.9 },
  texts: { flex: 1, gap: spacing.xxs },
  name: { ...type.subheading, color: colors.text },
  meta: { ...type.small, color: colors.muted },
});
