import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { loadLastMessages, type Message } from '@/lib/chat';
import { firstName, listTime, previewText, splitMatches } from '@/lib/chat-format';
import { loadMatches, photoUrl, type MatchSummary } from '@/lib/discovery';
import { useSession } from '@/providers/session';
import { Avatar } from '@/ui/Avatar';
import { pressedStyle } from '@/ui/Button';
import { ErrorText, ScrollScreen, Title } from '@/ui/components';
import { EmptyState } from '@/ui/EmptyState';
import { LoadError } from '@/ui/LoadError';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, radii, shadows, spacing, touch, type } from '@/ui/theme';
import { useReducedMotion } from '@/ui/useReducedMotion';

interface Loaded {
  matches: MatchSummary[];
  /** null = não foi possível buscar as últimas mensagens (a lista continua utilizável). */
  last: Map<string, Message | null> | null;
  photos: Record<string, string | null>;
}

function openChat(m: MatchSummary) {
  router.push({
    pathname: '/chat/[id]',
    params: { id: m.match_id, name: m.display_name ?? '', other: m.other_id },
  });
}

function openMatch(m: MatchSummary) {
  router.push({ pathname: '/match/[id]', params: { id: m.match_id } });
}

export default function MatchesScreen() {
  const { session } = useSession();
  const me = session?.user.id;
  const reduced = useReducedMotion();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async (isAlive: () => boolean = () => true) => {
    try {
      const matches = await loadMatches();
      const [last, urls] = await Promise.all([
        loadLastMessages(matches.map((m) => m.match_id)).catch(() => null),
        Promise.all(matches.map((m) => photoUrl(m.photo_path).catch(() => null))),
      ]);
      if (!isAlive()) return;
      const photos: Record<string, string | null> = {};
      matches.forEach((m, i) => (photos[m.match_id] = urls[i] ?? null));
      setData({ matches, last, photos });
      setError(false);
    } catch {
      if (isAlive()) setError(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void load(() => alive);
      return () => {
        alive = false;
      };
    }, [load]),
  );

  const now = new Date();
  const split = data?.last ? splitMatches(data.matches, data.last) : null;
  const fresh = split?.fresh ?? [];

  return (
    <ScrollScreen>
      <Title>Matches</Title>
      {data === null && !error ? (
        <SkeletonGroup variant="list" accessibilityLabel="Carregando…" />
      ) : null}
      {error && data === null ? (
        <LoadError message="Não foi possível carregar seus matches." onRetry={() => void load()} />
      ) : null}

      {data?.matches.length === 0 ? (
        <EmptyState
          icon="chatbubbles-outline"
          title="Nenhum match ainda"
          text="Quando a curtida for recíproca, o match aparece aqui. Que tal ver quem está por perto?"
          action={{ label: 'Ir para Descobrir', onPress: () => router.navigate('/') }}
        />
      ) : null}

      {fresh.length > 0 ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Novos matches
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.carousel}
            accessibilityLabel="Novos matches, ainda sem conversa"
          >
            {fresh.map((m) => (
              <Pressable
                key={m.match_id}
                accessibilityRole="button"
                accessibilityLabel={`${m.display_name ?? 'Sem nome'}, match novo. Ver match`}
                onPress={() => openMatch(m)}
                style={({ pressed }) => [styles.freshItem, pressed && pressedStyle(reduced)]}
              >
                <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <Avatar name={m.display_name} uri={data?.photos[m.match_id]} size={72} ring />
                </View>
                <Text style={styles.freshName} numberOfLines={1}>
                  {firstName(m.display_name)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {split && split.conversations.length > 0 ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Conversas
          </Text>
          {split.conversations.map(({ match: m, last }) => {
            const name = m.display_name ?? 'Sem nome';
            const preview = previewText(last, me);
            const time = listTime(last.created_at, now);
            return (
              <Pressable
                key={m.match_id}
                accessibilityRole="button"
                accessibilityLabel={`Conversa com ${name}. ${preview}. ${time}`}
                onPress={() => openChat(m)}
                style={({ pressed }) => [styles.row, pressed && pressedStyle(reduced)]}
              >
                <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <Avatar name={m.display_name} uri={data?.photos[m.match_id]} size={56} />
                </View>
                <View style={styles.texts}>
                  <View style={styles.nameRow}>
                    <Text style={styles.name} numberOfLines={1}>
                      {name}
                    </Text>
                    <Text style={styles.time}>{time}</Text>
                  </View>
                  <Text style={styles.meta} numberOfLines={1}>
                    {preview}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {split && split.conversations.length === 0 && fresh.length > 0 ? (
        <Text style={styles.hint}>
          Nenhuma conversa ainda. Toque em um match novo para mandar a primeira mensagem.
        </Text>
      ) : null}

      {/* Sem as últimas mensagens: lista simples, sem separar novos/conversas */}
      {data && data.last === null
        ? data.matches.map((m) => {
            const name = m.display_name ?? 'Sem nome';
            return (
              <Pressable
                key={m.match_id}
                accessibilityRole="button"
                accessibilityLabel={`${name}. Abrir conversa`}
                onPress={() => openChat(m)}
                style={({ pressed }) => [styles.row, pressed && pressedStyle(reduced)]}
              >
                <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <Avatar name={m.display_name} uri={data.photos[m.match_id]} size={56} />
                </View>
                <View style={styles.texts}>
                  <Text style={styles.name}>{name}</Text>
                  <Text style={styles.meta}>Toque para conversar</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.muted} />
              </Pressable>
            );
          })
        : null}
      {data && data.last === null ? (
        <ErrorText>Não foi possível carregar as últimas mensagens.</ErrorText>
      ) : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  sectionTitle: { ...type.subheading, color: colors.text },
  carousel: { gap: spacing.md, paddingVertical: spacing.xs, paddingRight: spacing.md },
  freshItem: {
    width: 80,
    minHeight: touch.min,
    alignItems: 'center',
    gap: spacing.xs,
  },
  freshName: { ...type.smallStrong, color: colors.text, maxWidth: 80, textAlign: 'center' },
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
  texts: { flex: 1, gap: spacing.xxs },
  nameRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  name: { ...type.subheading, color: colors.text, flexShrink: 1, flexGrow: 1 },
  time: { ...type.caption, color: colors.muted },
  meta: { ...type.small, color: colors.muted },
  hint: { ...type.small, color: colors.muted },
});
