import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  loadIcebreakers,
  loadMessages,
  MAX_MESSAGE,
  mergeMessages,
  sendMessage,
  subscribeMessages,
  type Message,
} from '@/lib/chat';
import { isRateLimited } from '@/lib/discovery';
import { useSession } from '@/providers/session';
import { Chip, ErrorText, PrimaryButton, SecondaryButton } from '@/ui/components';
import { Avatar } from '@/ui/Avatar';
import { colors, radii, shadows, spacing, type } from '@/ui/theme';

export default function ChatScreen() {
  const { id, name, other } = useLocalSearchParams<{ id: string; name?: string; other?: string }>();
  const { session } = useSession();
  const me = session?.user.id;
  const [messages, setMessages] = useState<Message[]>([]);
  const [icebreakers, setIcebreakers] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<FlatList<Message>>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    Promise.all([loadMessages(id), loadIcebreakers(id)])
      .then(([msgs, ice]) => {
        if (!active) return;
        setMessages(msgs);
        setIcebreakers(ice);
      })
      .catch(() => active && setError('Esta conversa não está mais disponível.'));
    const unsubscribe = subscribeMessages(id, (m) =>
      setMessages((prev) => mergeMessages(prev, [m])),
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [id]);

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

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <View style={styles.who}>
            <Avatar name={name ?? null} size={40} />
            <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
              {name ?? 'Conversa'}
            </Text>
          </View>
          <View style={styles.headerActions}>
            {id ? (
              <SecondaryButton
                title="Planejar encontro"
                onPress={() =>
                  router.push({
                    pathname: '/plan/[matchId]',
                    params: { matchId: id, name: name ?? '', other: other ?? '' },
                  })
                }
              />
            ) : null}
            {other ? (
              <SecondaryButton
                title="Denunciar"
                onPress={() =>
                  router.push({ pathname: '/report', params: { target: other, context: 'chat' } })
                }
              />
            ) : null}
          </View>
        </View>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={styles.list}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>Comece pelo que vocês têm em comum:</Text>
              {icebreakers.map((q) => (
                <Chip key={q} label={q} selected={false} onPress={() => setText(q)} />
              ))}
            </View>
          }
          renderItem={({ item }) => {
            const mine = item.sender_id === me;
            return (
              <View
                style={[styles.bubble, mine ? styles.mine : styles.theirs]}
                accessibilityLabel={`${mine ? 'Você' : (name ?? 'Outra pessoa')}: ${item.body}`}
              >
                <Text style={mine ? styles.mineText : styles.theirsText}>{item.body}</Text>
              </View>
            );
          }}
        />
        {error ? <ErrorText>{error}</ErrorText> : null}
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
          <PrimaryButton
            title="Enviar"
            onPress={() => void send(text)}
            disabled={!text.trim()}
            loading={sending}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerActions: { flexDirection: 'row', gap: spacing.xs },
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  title: {
    flexShrink: 1,
    ...type.heading,
    color: colors.text,
    paddingVertical: spacing.md,
  },
  list: { padding: spacing.md, gap: spacing.sm, flexGrow: 1 },
  empty: { gap: spacing.sm },
  emptyText: { ...type.small, color: colors.muted },
  bubble: {
    maxWidth: '80%',
    paddingHorizontal: spacing.md - 2,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.lg,
  },
  mine: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primary,
    borderBottomRightRadius: radii.sm,
  },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderBottomLeftRadius: radii.sm,
    ...shadows.card,
  },
  mineText: { ...type.body, color: colors.primaryText },
  theirsText: { ...type.body, color: colors.text },
  composer: {
    padding: spacing.md,
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    minHeight: 48,
    maxHeight: 120,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    ...type.body,
    color: colors.text,
    backgroundColor: colors.background,
  },
});
