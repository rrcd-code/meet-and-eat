import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  loadIcebreakers,
  loadMessages,
  markMatchRead,
  MAX_MESSAGE,
  mergeMessages,
  sendMessage,
  type Message,
} from '@/lib/chat';
import {
  chatItems,
  clockTime,
  icebreakerChips,
  readMarkFor,
  type ChatItem,
} from '@/lib/chat-format';
import { blockUser, isRateLimited, unmatch } from '@/lib/discovery';
import {
  answerGame,
  loadGameCatalog,
  loadGames,
  loadMatchLikeComments,
  sendGame,
} from '@/lib/game';
import {
  gameErrorMessage,
  pendingForMe,
  pendingLabel,
  shouldReloadGames,
  type Game,
  type GameQuestion,
} from '@/lib/game-rules';
import { resolveLikeTarget } from '@/lib/like-context';
import { loadProfileCard } from '@/lib/profile-extras';
import type { SignalKind } from '@/lib/realtime';
import { useAppActive, useMatchSignals } from '@/lib/use-match-signals';
import { useSession } from '@/providers/session';
import { Avatar } from '@/ui/Avatar';
import { Button, IconButton, pressedStyle } from '@/ui/Button';
import { Chip, ErrorText } from '@/ui/components';
import { GameSheet } from '@/ui/GameSheet';
import { LikeCommentContext, type LikeCommentItem } from '@/ui/LikeCommentContext';
import { Sheet } from '@/ui/Sheet';
import { colors, radii, shadows, spacing, touch, type } from '@/ui/theme';
import { useReducedMotion } from '@/ui/useReducedMotion';

export default function ChatScreen() {
  const { id, name, other } = useLocalSearchParams<{ id: string; name?: string; other?: string }>();
  const { session } = useSession();
  const me = session?.user.id;
  const reduced = useReducedMotion();
  const [messages, setMessages] = useState<Message[]>([]);
  const [icebreakers, setIcebreakers] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const list = useRef<FlatList<ChatItem>>(null);
  const person = name || 'Outra pessoa';
  /** Jogo de perguntas (M9-E): só por RPC; a resposta do outro só chega depois da revelação. */
  const [games, setGames] = useState<Game[]>([]);
  const [gamesLoading, setGamesLoading] = useState(true);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<GameQuestion[] | null>(null);
  const [gameOpen, setGameOpen] = useState(false);
  /** "Comentário da curtida" (US-65): contexto no topo, não é mensagem. */
  const [likeItems, setLikeItems] = useState<LikeCommentItem[]>([]);

  const reloadGames = useCallback(async () => {
    if (!id) return;
    try {
      setGames(await loadGames(id));
      setGamesError(null);
    } catch {
      setGamesError('Não foi possível carregar as perguntas agora.');
    } finally {
      setGamesLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    loadGames(id)
      .then((g) => alive && setGames(g))
      .catch(() => alive && setGamesError('Não foi possível carregar as perguntas agora.'))
      .finally(() => alive && setGamesLoading(false));
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    (async () => {
      const comments = await loadMatchLikeComments(id);
      if (!alive || comments.length === 0) return;
      // o alvo está no card de quem é dono do conteúdo: o meu (a outra pessoa curtiu) ou o dela
      const needMine = comments.some((c) => !c.from_me && !c.target_removed);
      const needOther = comments.some((c) => c.from_me && !c.target_removed);
      const [mine, theirs] = await Promise.all([
        needMine && me ? loadProfileCard(me).catch(() => null) : Promise.resolve(null),
        needOther && other ? loadProfileCard(other).catch(() => null) : Promise.resolve(null),
      ]);
      if (!alive) return;
      setLikeItems(
        comments.map((c) => ({
          comment: c,
          target: resolveLikeTarget(c, c.from_me ? theirs : mine),
        })),
      );
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, me, other]);

  function openGame() {
    setGameOpen(true);
    void reloadGames();
    if (catalog === null || catalog.length === 0) {
      loadGameCatalog()
        .then(setCatalog)
        .catch(() => setCatalog([]));
    }
  }

  async function onSendGame(key: string | null): Promise<string | null> {
    if (!id) return 'Esta conversa não está mais disponível.';
    try {
      await sendGame(id, key);
      await reloadGames();
      return null;
    } catch (e) {
      if (shouldReloadGames(e)) void reloadGames();
      return gameErrorMessage(e, 'Não foi possível enviar a pergunta. Tente novamente.');
    }
  }

  async function onAnswerGame(gameId: string, answer: string): Promise<string | null> {
    try {
      const status = await answerGame(gameId, answer);
      await reloadGames();
      AccessibilityInfo.announceForAccessibility(
        status === 'revelada' ? 'Respostas reveladas' : 'Resposta enviada',
      );
      return null;
    } catch (e) {
      if (shouldReloadGames(e)) void reloadGames();
      return gameErrorMessage(e, 'Não foi possível enviar a resposta. Tente novamente.');
    }
  }

  const pendingGames = pendingForMe(games);
  const pendingText = pendingLabel(pendingGames);

  useEffect(() => {
    if (!id) return;
    let active = true;
    Promise.all([loadMessages(id), loadIcebreakers(id)])
      .then(([msgs, ice]) => {
        if (!active) return;
        setMessages(msgs);
        setIcebreakers(ice);
        setLoaded(true);
      })
      .catch(() => active && setError('Esta conversa não está mais disponível.'));
    return () => {
      active = false;
    };
  }, [id]);

  /** Recarrega as mensagens pela leitura de sempre (RLS do chat); falha silenciosa (fica o que já está). */
  const reloadMessages = useCallback(async () => {
    if (!id) return;
    try {
      const latest = await loadMessages(id);
      setMessages((prev) => mergeMessages(prev, latest));
    } catch {
      // sem rede: tenta de novo no próximo sinal, foco ou ao puxar
    }
  }, [id]);

  /**
   * Tempo real (M10-B): o sinal só diz O QUE mudou (mensagem/jogo), sem conteúdo; a tela recarrega
   * pelas RPCs. Assinado só com a tela em foco; sem Realtime, foco e "puxar para atualizar".
   */
  const onSignals = useCallback(
    (kinds: readonly SignalKind[]) => {
      if (kinds.includes('mensagem')) void reloadMessages();
      if (kinds.includes('jogo')) void reloadGames();
    },
    [reloadMessages, reloadGames],
  );
  const live = useMatchSignals(id, onSignals);
  const [refreshing, setRefreshing] = useState(false);
  async function refreshAll() {
    setRefreshing(true);
    await Promise.all([reloadMessages(), reloadGames()]);
    setRefreshing(false);
  }

  /**
   * Lidas (M10-A `mark_match_read`): ao abrir e a cada mensagem nova da outra pessoa com a tela em
   * foco, marca até a última mostrada. Sem confirmação de leitura: a outra pessoa nunca vê a marca.
   */
  const focused = useRef(false);
  const marked = useRef(0);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
      };
    }, []),
  );
  // GK49-2: com o app em segundo plano a pessoa não está vendo — não marca; ao voltar, marca.
  const appActive = useAppActive();
  useEffect(() => {
    if (!id || !focused.current || !appActive) return;
    const upTo = readMarkFor(messages, me, marked.current);
    if (upTo === null) return;
    const previous = marked.current;
    marked.current = upTo;
    markMatchRead(id, upTo).catch(() => {
      // falhou: a próxima mensagem/abertura tenta de novo
      if (marked.current === upTo) marked.current = previous;
    });
  }, [id, me, messages, appActive]);

  async function send(body: string) {
    if (!id || !body.trim()) return;
    setError(null);
    setSending(true);
    try {
      await sendMessage(id, body);
      setText('');
      const latest = await loadMessages(id);
      setMessages((prev) => mergeMessages(prev, latest));
    } catch (e) {
      setError(
        isRateLimited(e)
          ? 'Muitas mensagens em pouco tempo. Espere um minuto.'
          : 'Não foi possível enviar. Talvez o match tenha sido desfeito.',
      );
    } finally {
      setSending(false);
    }
  }

  function confirm(title: string, message: string, action: () => Promise<void>) {
    setMenu(false);
    Alert.alert(title, message, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Confirmar',
        style: 'destructive',
        onPress: () =>
          void action()
            .then(() => router.back())
            .catch(() => setError('Não foi possível concluir.')),
      },
    ]);
  }

  const items = useMemo(() => chatItems(messages, me, new Date()), [messages, me]);
  const chips = icebreakerChips(icebreakers);
  const canSend = !!text.trim() && !sending;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {/* edge-to-edge (SDK 58): no Android a janela não encolhe com o teclado; o padding resolve */}
      <KeyboardAvoidingView style={styles.screen} behavior="padding">
        <View style={styles.header}>
          <IconButton
            icon="chevron-back"
            accessibilityLabel="Voltar"
            onPress={() => router.back()}
          />
          <View style={styles.who}>
            <Avatar name={name || null} size={40} />
            <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
              {name || 'Conversa'}
            </Text>
          </View>
          {id ? (
            <IconButton
              icon="calendar-outline"
              accessibilityLabel="Planejar encontro"
              onPress={() =>
                router.push({
                  pathname: '/plan/[matchId]',
                  params: { matchId: id, name: name ?? '', other: other ?? '' },
                })
              }
            />
          ) : null}
          {id ? (
            <IconButton
              icon="dice-outline"
              accessibilityLabel={
                pendingText ? `Jogo de perguntas, ${pendingText}` : 'Jogo de perguntas'
              }
              onPress={openGame}
              testID="open-game"
            />
          ) : null}
          {id ? (
            <IconButton
              icon="shield-checkmark-outline"
              accessibilityLabel="Segurança: denunciar, desfazer match ou bloquear"
              onPress={() => setMenu(true)}
            />
          ) : null}
        </View>

        {pendingText ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${pendingText}. Abrir o jogo de perguntas`}
            onPress={openGame}
            style={({ pressed }) => [styles.pending, pressed && pressedStyle(reduced)]}
            testID="game-pending"
          >
            <Ionicons name="dice-outline" size={18} color={colors.primary} />
            <Text style={styles.pendingText}>{pendingText}</Text>
          </Pressable>
        ) : null}

        {live === 'offline' && loaded ? (
          <View style={styles.offline} accessibilityLiveRegion="polite" testID="chat-offline">
            <Text style={styles.offlineText}>A conversa não está atualizando sozinha agora.</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Atualizar conversa"
              onPress={() => void refreshAll()}
              style={({ pressed }) => [styles.offlineButton, pressed && pressedStyle(reduced)]}
            >
              <Text style={styles.offlineAction}>Atualizar</Text>
            </Pressable>
          </View>
        ) : null}

        <FlatList
          ref={list}
          data={items}
          keyExtractor={(it) => it.key}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refreshAll()}
              colors={[colors.primary]}
              accessibilityLabel="Atualizar conversa"
            />
          }
          ListHeaderComponent={
            likeItems.length > 0 ? (
              <LikeCommentContext
                items={likeItems}
                otherName={person}
                onReport={
                  other
                    ? () =>
                        router.push({
                          pathname: '/report',
                          params: { target: other, context: 'card' },
                        })
                    : undefined
                }
              />
            ) : undefined
          }
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: !reduced })}
          ListEmptyComponent={
            loaded ? (
              <View style={styles.empty}>
                <Ionicons
                  name="restaurant-outline"
                  size={40}
                  color={colors.brand}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
                <Text style={styles.emptyTitle}>Vocês deram match!</Text>
                <Text style={styles.emptyText}>
                  Comece pelo que vocês têm em comum. Toque em uma sugestão para usar no campo de
                  mensagem.
                </Text>
              </View>
            ) : error ? undefined : (
              <ActivityIndicator
                color={colors.primary}
                accessibilityLabel="Carregando conversa"
                style={styles.loading}
              />
            )
          }
          renderItem={({ item }) => {
            if (item.kind === 'day') {
              return (
                <View style={styles.day} accessibilityRole="header">
                  <Text style={styles.dayText}>{item.label}</Text>
                </View>
              );
            }
            const { message, mine, lastOfGroup } = item;
            const time = clockTime(message.created_at);
            return (
              <View
                accessible
                accessibilityLabel={`${mine ? 'Você' : person}, ${time}: ${message.body}`}
                style={[styles.bubbleWrap, mine ? styles.wrapMine : styles.wrapTheirs]}
              >
                <View
                  style={[
                    styles.bubble,
                    mine ? styles.mine : styles.theirs,
                    lastOfGroup && (mine ? styles.tailMine : styles.tailTheirs),
                  ]}
                >
                  <Text style={mine ? styles.mineText : styles.theirsText}>{message.body}</Text>
                </View>
                {lastOfGroup ? <Text style={styles.time}>{time}</Text> : null}
              </View>
            );
          }}
        />

        {loaded && messages.length === 0 && chips.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            accessibilityLabel="Sugestões para puxar assunto"
          >
            {chips.map((q) => (
              <Chip
                key={q}
                label={q}
                icon="sparkles-outline"
                selected={text === q}
                single
                onPress={() => setText(q)}
              />
            ))}
          </ScrollView>
        ) : null}

        {error ? (
          <View style={styles.error}>
            <ErrorText>{error}</ErrorText>
          </View>
        ) : null}
        <View style={styles.composer}>
          <TextInput
            accessibilityLabel="Mensagem"
            value={text}
            onChangeText={setText}
            maxLength={MAX_MESSAGE}
            multiline
            placeholder="Escreva uma mensagem"
            placeholderTextColor={colors.muted}
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Enviar"
            accessibilityState={{ disabled: !canSend, busy: sending }}
            disabled={!canSend}
            onPress={() => void send(text)}
            style={({ pressed }) => [
              styles.send,
              !canSend && styles.sendOff,
              pressed && pressedStyle(reduced),
            ]}
          >
            {sending ? (
              <ActivityIndicator color={colors.primaryText} accessibilityElementsHidden />
            ) : (
              <Ionicons name="send" size={20} color={colors.primaryText} />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {id ? (
        <GameSheet
          visible={gameOpen}
          onClose={() => setGameOpen(false)}
          otherName={person}
          games={games}
          catalog={catalog}
          loading={gamesLoading}
          loadError={gamesError}
          onSend={onSendGame}
          onAnswer={onAnswerGame}
          onSafety={() => {
            setGameOpen(false);
            setMenu(true);
          }}
        />
      ) : null}

      {id ? (
        <Sheet visible={menu} onClose={() => setMenu(false)} title="Segurança">
          {other ? (
            <Button
              title="Denunciar"
              variant="ghost"
              icon="flag-outline"
              onPress={() => {
                setMenu(false);
                router.push({ pathname: '/report', params: { target: other, context: 'chat' } });
              }}
            />
          ) : null}
          <Button
            title="Desfazer match"
            variant="ghost"
            icon="heart-dislike-outline"
            onPress={() =>
              confirm('Desfazer match?', 'Vocês deixam de se ver nos matches.', () => unmatch(id))
            }
          />
          {other ? (
            <Button
              title="Bloquear"
              variant="danger"
              icon="ban-outline"
              onPress={() =>
                confirm('Bloquear?', `${person} não verá mais você e não será avisado(a).`, () =>
                  blockUser(other),
                )
              }
            />
          ) : null}
        </Sheet>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flexShrink: 1, ...type.subheading, color: colors.text },
  list: { padding: spacing.md, gap: spacing.xs, flexGrow: 1 },
  loading: { marginTop: spacing.xl },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  emptyTitle: { ...type.heading, color: colors.text, textAlign: 'center' },
  emptyText: { ...type.body, color: colors.muted, textAlign: 'center', maxWidth: 320 },
  day: { alignItems: 'center', marginVertical: spacing.sm },
  dayText: {
    ...type.caption,
    color: colors.muted,
    backgroundColor: colors.skeleton,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.xxs,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  bubbleWrap: { maxWidth: '80%', gap: spacing.xxs },
  wrapMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  wrapTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: {
    paddingHorizontal: spacing.md - 2,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.lg,
  },
  mine: { backgroundColor: colors.primary },
  theirs: { backgroundColor: colors.surface, ...shadows.card },
  tailMine: { borderBottomRightRadius: radii.sm - 4 },
  tailTheirs: { borderBottomLeftRadius: radii.sm - 4 },
  mineText: { ...type.body, color: colors.primaryText },
  theirsText: { ...type.body, color: colors.text },
  time: { ...type.caption, color: colors.muted, marginBottom: spacing.xs },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  error: { paddingHorizontal: spacing.md },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: spacing.sm + 4,
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    minHeight: touch.min,
    maxHeight: 120,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...type.body,
    color: colors.text,
    backgroundColor: colors.background,
  },
  send: {
    width: touch.min,
    height: touch.min,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  sendOff: { opacity: 0.45 },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: touch.min,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.primarySoft,
  },
  pendingText: { ...type.smallStrong, color: colors.primary },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.skeleton,
  },
  offlineText: { ...type.small, color: colors.text, flex: 1 },
  offlineButton: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: spacing.sm },
  offlineAction: { ...type.smallStrong, color: colors.primary },
});
