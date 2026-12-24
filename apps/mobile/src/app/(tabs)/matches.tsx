import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  firstName,
  listTime,
  previewText,
  splitMatches,
  unreadA11y,
  unreadBadge,
} from '@/lib/chat-format';
import { loadMatches, photoUrl, type MatchSummary } from '@/lib/discovery';
import { settleReads } from '@/lib/read-sync';
import { useMyMatchSignals } from '@/lib/use-match-signals';
import { useSession } from '@/providers/session';
import { Avatar } from '@/ui/Avatar';
import { pressedStyle } from '@/ui/Button';
import { ErrorText, ScrollScreen, Title } from '@/ui/components';
import { EmptyState } from '@/ui/EmptyState';
import { LoadError } from '@/ui/LoadError';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, fonts, radii, spacing, touch, type } from '@/ui/theme';
import { useReducedMotion } from '@/ui/useReducedMotion';

interface Loaded {
  matches: MatchSummary[];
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
      // M10-A: get_my_matches já traz última mensagem, não lidas e jogo pendente (uma chamada só)
      // QA #49 P3-4: espera a marca de leitura do chat que acabou de fechar (com teto)
      await settleReads();
      const matches = await loadMatches();
      const urls = await Promise.all(matches.map((m) => photoUrl(m.photo_path).catch(() => null)));
      if (!isAlive()) return;
      const photos: Record<string, string | null> = {};
      matches.forEach((m, i) => (photos[m.match_id] = urls[i] ?? null));
      setData({ matches, photos });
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

  /**
   * M10-D: lista viva. Com a aba em foco, os sinais SEM conteúdo dos matches da pessoa (só o tipo)
   * recarregam `get_my_matches` (agrupados em 400 ms); a assinatura sai no blur. Sem Realtime,
   * segue como antes: foco e puxar para atualizar.
   */
  const onSignals = useCallback(() => void load(), [load]);
  useMyMatchSignals(me, onSignals);

  const [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const now = new Date();
  const split = data ? splitMatches(data.matches, me) : null;
  const fresh = split?.fresh ?? [];

  return (
    <ScrollScreen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          colors={[colors.primary]}
          accessibilityLabel="Atualizar matches"
        />
      }
    >
      <Title>Matches</Title>
      {data === null && !error ? (
        <SkeletonGroup variant="list" accessibilityLabel="Carregando…" />
      ) : null}
      {error && data === null ? (
        <LoadError message="Não foi possível carregar seus matches." onRetry={() => void load()} />
      ) : null}
      {/* GK29-3: a recarga falhou com dados na tela — a lista fica, com aviso discreto */}
      {error && data !== null ? (
        <View accessibilityLiveRegion="polite">
          <ErrorText>
            Não foi possível atualizar seus matches. Puxe para baixo para tentar de novo.
          </ErrorText>
        </View>
      ) : null}

      {data?.matches.length === 0 ? (
        <EmptyState
          icon="chatbubbles-outline"
          illustration="matches"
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
                accessibilityLabel={`${m.display_name ?? 'Sem nome'}, match novo${m.game_pending_for_me ? ', pergunta do jogo esperando você' : ''}. Ver match`}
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
            const badge = unreadBadge(m.unread_count);
            const unread = unreadA11y(m.unread_count);
            const game = m.game_pending_for_me ? 'Pergunta do jogo esperando você. ' : '';
            return (
              <Pressable
                key={m.match_id}
                accessibilityRole="button"
                accessibilityLabel={`Conversa com ${name}. ${unread ? `${unread}. ` : ''}${game}${preview}. ${time}`}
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
                    <Text style={[styles.time, badge ? styles.timeUnread : null]}>{time}</Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Text style={[styles.meta, badge ? styles.metaUnread : null]} numberOfLines={1}>
                      {preview}
                    </Text>
                    {m.game_pending_for_me ? (
                      <Ionicons
                        name="dice-outline"
                        size={16}
                        color={colors.primary}
                        testID={`game-pending-${m.match_id}`}
                      />
                    ) : null}
                    {badge ? (
                      <View style={styles.badge} testID={`unread-${m.match_id}`}>
                        <Text style={styles.badgeText}>{badge}</Text>
                      </View>
                    ) : null}
                  </View>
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
  },
  texts: { flex: 1, gap: spacing.xxs },
  nameRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  name: { ...type.subheading, color: colors.text, flexShrink: 1, flexGrow: 1 },
  time: { ...type.caption, color: colors.muted },
  meta: { ...type.small, color: colors.muted, flexShrink: 1, flexGrow: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  // não lida: peso e cor, não só a cor (WCAG 1.4.1) + contador
  timeUnread: { color: colors.primary, fontFamily: fonts.bold },
  metaUnread: { color: colors.text, fontFamily: fonts.semibold },
  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { ...type.caption, color: colors.primaryText, fontFamily: fonts.bold },
  hint: { ...type.small, color: colors.muted },
});
