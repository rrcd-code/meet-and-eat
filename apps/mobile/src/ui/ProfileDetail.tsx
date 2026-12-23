import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Candidate, LikeTarget, LikeTargetKind } from '@/lib/discovery';
import { INTENT_LABEL } from '@/lib/onboarding-rules';
import { deriveProfileBlocks, reasonIcon } from '@/lib/profile-blocks';
import {
  BUSY_MESSAGE,
  detailChips,
  detailIcon,
  INTENT_ICON,
  isIntent,
  LIKE_COMMENT_MAX,
  LIMIT_REACHED_TEXT,
  LIMIT_REACHED_TITLE,
  normalizeText,
  type ActOutcome,
} from '@/lib/profile-extras-rules';
import { initials } from './Avatar';
import { Button, IconButton } from './Button';
import { ErrorText, Field } from './components';
import { foodBlocks } from './FoodProfileBlocks';
import { LikedMeBanner } from './LikedMeBanner';
import { Sheet } from './Sheet';
import { distanceLabel, usePhotoUrls } from './CandidateCard';
import { ScoreBadge } from './ScoreBadge';
import { colors, fonts, palette, radii, shadows, spacing, type } from './theme';
import { useReducedMotion } from './useReducedMotion';

export interface ProfileDetailProps {
  candidate: Candidate | null;
  onClose: () => void;
  onLike?: () => void;
  onPass?: () => void;
  onReport?: () => void;
  busy?: boolean;
  /**
   * Pré-visualização do próprio perfil (UX-3): sem curtir/passar/denunciar, sem selo e sem
   * blocos "em comum" — esses dependem de quem vê.
   */
  preview?: boolean;
  /** Aviso extra da pré-visualização (ex.: respostas em análise não aparecem para os outros). */
  previewHint?: string | null;
  /**
   * "Curtir isto" (US-64): curte uma foto/resposta com comentário opcional. `ok` fecha o
   * formulário; `busy` (outra ação ainda em andamento, nada enviado) e `error` mantêm o
   * formulário aberto com o aviso (GK #43 P3-3).
   */
  onLikeTarget?: (target: LikeTarget) => Promise<ActOutcome>;
  /** Curtidas do dia esgotadas (US-63): curtir fica desativado; passar continua. */
  likesExhausted?: boolean;
  /** Rótulo da minha resposta curtida (cartão de quem curtiu com comentário). */
  likedMeTargetLabel?: string | null;
}

/** Aviso da pré-visualização: com o bloco food (M11-C2) o que aparece segue o "Mostrar no perfil". */
function previewText(hasFood: boolean): string {
  return hasFood
    ? 'Assim as pessoas veem seu perfil. Cozinhas, estilo e preço aparecem conforme "O que aparece no perfil". Horários em comum dependem de quem vê, e restaurantes favoritos em comum só aparecem depois do match.'
    : 'Assim as pessoas veem seu perfil. Cozinhas, estilo, favoritos e horários aparecem só quando houver algo em comum com quem vê, junto com a compatibilidade.';
}

interface PendingLike {
  kind: LikeTargetKind;
  ref: string;
  /** O que está sendo curtido, para o formulário e o leitor de tela. */
  label: string;
}

function Block({ title, icon, children }: { title: string; icon: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <View style={styles.blockHead}>
        <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={18} color={colors.primary} />
        <Text accessibilityRole="header" style={styles.blockTitle}>
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

function Tag({ label, emoji, icon }: { label: string; emoji?: string; icon?: string }) {
  return (
    <View style={styles.tag} accessible accessibilityLabel={label}>
      {emoji ? <Text style={styles.tagEmoji}>{emoji}</Text> : null}
      {icon ? (
        <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={16} color={colors.text} />
      ) : null}
      <Text style={styles.tagText}>{label}</Text>
    </View>
  );
}

function LikeThis({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
}) {
  if (!onPress) return null;
  return (
    <IconButton
      icon="heart-outline"
      tone="neutral"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      haptics="light"
    />
  );
}

function Photo({
  uri,
  name,
  n,
  onLike,
  likeDisabled,
}: {
  uri: string | null | undefined;
  name: string | null;
  n: number;
  onLike?: () => void;
  likeDisabled?: boolean;
}) {
  return (
    <View style={styles.photoWrap}>
      <View
        style={styles.photo}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Foto ${n} de ${name ?? 'pessoa sem nome'}`}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <Text style={styles.photoInitials}>{initials(name)}</Text>
        )}
      </View>
      {onLike ? (
        <View style={styles.photoLike}>
          <LikeThis label={`Curtir a foto ${n}`} onPress={onLike} disabled={likeDisabled} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Perfil detalhado (UX-2, M9-B): foto 1, respostas intercaladas com as fotos, intenção e campos
 * visíveis, motivos do score e blocos "em comum". Mostra só o que o servidor entrega a quem vê
 * (campos ocultos e conteúdo em análise nem chegam). Restrições alimentares e gênero nunca
 * aparecem (OQ-06/06b). Cada foto e resposta tem "Curtir isto" com comentário opcional (US-64).
 */
export function ProfileDetail({
  candidate,
  onClose,
  onLike,
  onPass,
  onReport,
  busy,
  preview,
  previewHint,
  onLikeTarget,
  likesExhausted,
  likedMeTargetLabel,
}: ProfileDetailProps) {
  const reduced = useReducedMotion();
  const urls = usePhotoUrls(candidate?.photo_paths ?? []);
  const [pendingState, setPending] = useState<(PendingLike & { owner: string }) | null>(null);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [likeError, setLikeError] = useState<string | null>(null);
  // outro perfil: o formulário de curtida não passa de um para o outro
  const pending =
    pendingState && pendingState.owner === candidate?.profile_id ? pendingState : null;
  if (!candidate) return null;

  const name = candidate.display_name ?? 'Sem nome';
  const blocks = deriveProfileBlocks(candidate.reasons, candidate.has_common_slot);
  const distance = distanceLabel(candidate.distance_km);
  const canLikeTarget = !preview && !!onLikeTarget;
  const likeDisabled = !!busy || !!likesExhausted;
  // ids das fotos (M9-A1) na mesma ordem de photo_paths; sem id, a foto não tem "Curtir isto"
  const photoIds = [...(candidate.photos ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((p) => p.id);
  const prompts = [...(candidate.prompts ?? [])]
    .filter((p) => p.kind === 'texto' && p.answer)
    .sort((a, b) => a.position - b.position);
  const intent = isIntent(candidate.intent) ? candidate.intent : null;
  const chips = detailChips(candidate.details);

  function startLike(target: PendingLike) {
    if (!candidate) return;
    setLikeError(null);
    setComment('');
    setPending({ ...target, owner: candidate.profile_id });
  }

  async function sendLike() {
    if (!pending || !onLikeTarget || sendingRef.current) return;
    const text = normalizeText(comment);
    if (text.length > LIKE_COMMENT_MAX) {
      setLikeError(`O comentário pode ter até ${LIKE_COMMENT_MAX} caracteres.`);
      return;
    }
    sendingRef.current = true;
    setSending(true);
    setLikeError(null);
    try {
      const out = await onLikeTarget({
        kind: pending.kind,
        ref: pending.ref,
        comment: text || null,
      });
      if (out.status === 'ok') setPending(null);
      else if (out.status === 'busy') setLikeError(BUSY_MESSAGE);
      else setLikeError(out.message);
    } catch {
      setLikeError('Não foi possível registrar. Tente novamente.');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const photoNode = (i: number) => {
    const id = photoIds[i];
    return (
      <Photo
        key={`photo-${i}`}
        n={i + 1}
        uri={urls[i]}
        name={candidate.display_name}
        likeDisabled={likeDisabled}
        onLike={
          canLikeTarget && id
            ? () => startLike({ kind: 'foto', ref: id, label: `a foto ${i + 1}` })
            : undefined
        }
      />
    );
  };

  // US-61: foto 1 → respostas intercaladas com as fotos → intenção e campos → motivos → em comum
  const sections: ReactNode[] = [];
  if (preview) {
    sections.push(
      <View key="preview" style={styles.previewNote}>
        <Ionicons name="eye-outline" size={18} color={colors.text} />
        <Text style={styles.whyText}>
          {`${previewText(!!candidate.food)}${previewHint ? ` ${previewHint}` : ''}`}
        </Text>
      </View>,
    );
  }
  if (!preview && likesExhausted) {
    sections.push(
      <View key="limit" style={styles.previewNote} accessible>
        <Ionicons name="time-outline" size={18} color={colors.text} />
        <Text style={styles.whyText}>{`${LIMIT_REACHED_TITLE} ${LIMIT_REACHED_TEXT}`}</Text>
      </View>,
    );
  }

  const content: ReactNode[] = [];
  if (candidate.liked_me && !preview) {
    content.push(
      <LikedMeBanner
        key="liked-me"
        likedMe={candidate.liked_me}
        name={name}
        targetLabel={likedMeTargetLabel ?? null}
      />,
    );
  }
  sections.forEach((s) => content.push(s));

  let photo = 1;
  prompts.forEach((p, i) => {
    content.push(
      <View key={`prompt-${p.id}`} style={styles.block} testID="public-prompt">
        <View style={styles.promptHead}>
          <Text style={styles.blockTitle}>{p.prompt}</Text>
          <LikeThis
            label={`Curtir a resposta: ${p.prompt}`}
            disabled={likeDisabled}
            onPress={
              canLikeTarget
                ? () =>
                    startLike({ kind: 'resposta', ref: p.id, label: `a resposta “${p.prompt}”` })
                : undefined
            }
          />
        </View>
        <Text style={styles.promptAnswer}>{p.answer}</Text>
      </View>,
    );
    if (i < prompts.length && photo < candidate.photo_paths.length) {
      content.push(photoNode(photo));
      photo += 1;
    }
  });

  const rest: ReactNode[] = [];
  if (candidate.bio) {
    rest.push(
      <Block key="bio" title="Sobre" icon="chatbubble-ellipses-outline">
        <Text style={styles.body}>{candidate.bio}</Text>
      </Block>,
    );
  }
  if (intent || chips.length > 0) {
    rest.push(
      <Block key="details" title="Intenção e estilo de vida" icon="person-outline">
        <View style={styles.tags}>
          {intent ? (
            <Tag
              label={`Procura: ${INTENT_LABEL[intent].toLowerCase()}`}
              icon={INTENT_ICON[intent]}
            />
          ) : null}
          {chips.map((c) => (
            <Tag key={c.key} label={c.label} icon={detailIcon(c.key)} />
          ))}
        </View>
      </Block>,
    );
  }
  if (candidate.reasons.length > 0) {
    rest.push(
      <View key="why" style={styles.why}>
        <Text accessibilityRole="header" style={styles.whyTitle}>
          Por que combinam
        </Text>
        {candidate.reasons.map((r) => (
          <View key={r} style={styles.whyRow}>
            <Ionicons name={reasonIcon(r)} size={18} color={colors.success} />
            <Text style={styles.whyText}>{r}</Text>
          </View>
        ))}
      </View>,
    );
  }
  if (candidate.food) {
    // M11-C2: bloco food do servidor (M11-C1) — chave ausente = oculto pelo dono
    foodBlocks(candidate.food, !!preview).forEach((b) => rest.push(b));
  } else {
    // servidor anterior ao M11-C1: só o que é em comum, deduzido dos motivos
    if (blocks.commonCuisines.length > 0) {
      rest.push(
        <Block key="cuisines" title="Cozinhas em comum" icon="restaurant-outline">
          <View style={styles.tags}>
            {blocks.commonCuisines.map((c) => (
              <Tag key={c.label} label={c.label} emoji={c.emoji} />
            ))}
          </View>
        </Block>,
      );
    }
    if (blocks.commonStyle || blocks.samePrice) {
      rest.push(
        <Block key="style" title="Jeito de sair" icon="sparkles-outline">
          <View style={styles.tags}>
            {blocks.commonStyle ? (
              <Tag label={`Estilo: ${blocks.commonStyle}`} icon="wine-outline" />
            ) : null}
            {blocks.samePrice ? <Tag label="Mesma faixa de preço" icon="wallet-outline" /> : null}
          </View>
        </Block>,
      );
    }
    if (blocks.commonFavorite) {
      rest.push(
        <Block key="fav" title="Restaurantes favoritos" icon="storefront-outline">
          <Text style={styles.body}>Vocês têm pelo menos um restaurante favorito em comum.</Text>
        </Block>,
      );
    }
    if (!preview)
      rest.push(
        <Block key="slot" title="Disponibilidade em comum" icon="calendar-outline">
          {blocks.hasCommonSlot ? (
            <Text style={styles.body}>
              {blocks.commonSlot
                ? `Vocês dois estão livres ${blocks.commonSlot}.`
                : 'Vocês têm horário livre em comum.'}
            </Text>
          ) : (
            <Text style={styles.muted}>Ainda sem horário em comum.</Text>
          )}
        </Block>,
      );
  }

  // fotos que sobraram: uma a cada dois blocos, depois o resto no fim
  rest.forEach((s, i) => {
    content.push(s);
    if (i % 2 === 1 && photo < candidate.photo_paths.length) {
      content.push(photoNode(photo));
      photo += 1;
    }
  });
  for (; photo < candidate.photo_paths.length; photo += 1) content.push(photoNode(photo));

  const showActions = !preview && !!onPass && !!onLike;

  return (
    <Modal
      visible
      animationType={reduced ? 'none' : 'slide'}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <SafeAreaView style={styles.root} accessibilityViewIsModal>
        <View style={styles.topBar}>
          <IconButton icon="chevron-down" accessibilityLabel="Fechar perfil" onPress={onClose} />
          {preview || !onReport ? null : (
            <IconButton
              icon="flag-outline"
              accessibilityLabel={`Denunciar ${name}`}
              onPress={onReport}
            />
          )}
        </View>
        <ScrollView contentContainerStyle={styles.scroll}>
          {photoNode(0)}
          <View style={styles.identity}>
            <View style={styles.nameRow}>
              <Text accessibilityRole="header" style={styles.name}>
                {candidate.age > 0 ? `${name}, ${candidate.age}` : name}
              </Text>
              {preview ? null : <ScoreBadge score={candidate.score} />}
            </View>
            {distance ? (
              <View style={styles.meta}>
                <Ionicons name="location-outline" size={16} color={colors.muted} />
                <Text style={styles.muted}>{distance}</Text>
              </View>
            ) : null}
            {intent ? (
              <View style={styles.meta}>
                <Ionicons name={INTENT_ICON[intent]} size={16} color={colors.muted} />
                <Text style={styles.muted}>{INTENT_LABEL[intent]}</Text>
              </View>
            ) : null}
          </View>
          {content.map((c, i) => (
            <Fragment key={i}>{c}</Fragment>
          ))}
        </ScrollView>
        {showActions ? (
          <View style={styles.actions}>
            <IconButton
              icon="close"
              size="lg"
              accessibilityLabel="Passar"
              onPress={onPass}
              disabled={busy}
              haptics="light"
            />
            <IconButton
              icon="heart"
              size="lg"
              tone="primary"
              accessibilityLabel="Curtir"
              onPress={onLike}
              disabled={likeDisabled}
              haptics="medium"
            />
          </View>
        ) : null}
        <Sheet
          visible={pending !== null}
          onClose={() => {
            // com o envio em andamento a folha não fecha: o resultado ainda vai aparecer nela
            if (!sendingRef.current) setPending(null);
          }}
          title="Curtir com comentário"
        >
          {pending ? (
            <>
              <Text style={styles.body}>{`Você está curtindo ${pending.label} de ${name}.`}</Text>
              <Field
                label="Comentário (opcional)"
                value={comment}
                onChangeText={setComment}
                multiline
                maxLength={LIKE_COMMENT_MAX + 20}
                placeholder="Puxe assunto sobre isso"
                accessibilityHint={`Até ${LIKE_COMMENT_MAX} caracteres. Sem contatos ou redes sociais.`}
              />
              <Text
                style={[
                  styles.counter,
                  normalizeText(comment).length > LIKE_COMMENT_MAX && styles.counterOver,
                ]}
                accessibilityLabel={`${normalizeText(comment).length} de ${LIKE_COMMENT_MAX} caracteres`}
              >
                {`${normalizeText(comment).length}/${LIKE_COMMENT_MAX}`}
              </Text>
              {likeError ? <ErrorText>{likeError}</ErrorText> : null}
              <Button
                title={normalizeText(comment) ? 'Curtir e comentar' : 'Enviar curtida'}
                icon="heart"
                onPress={() => void sendLike()}
                loading={sending}
                disabled={!!likesExhausted || (!!busy && !sending)}
                haptics="medium"
              />
            </>
          ) : null}
        </Sheet>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  scroll: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl * 2, gap: spacing.md },
  photoWrap: { position: 'relative' },
  photoLike: { position: 'absolute', right: spacing.sm, bottom: spacing.sm },
  promptHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  promptAnswer: { ...type.heading, color: colors.text },
  counter: { ...type.caption, color: colors.muted, alignSelf: 'flex-end' },
  counterOver: { color: colors.error },
  photo: {
    aspectRatio: 4 / 5,
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoInitials: { fontFamily: fonts.display, fontSize: 96, lineHeight: 108, color: colors.brand },
  identity: { gap: spacing.xs, paddingHorizontal: spacing.xs },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  name: { ...type.title, color: colors.text, flexShrink: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  why: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.successSoft,
  },
  whyTitle: { ...type.subheading, color: colors.success },
  whyRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  whyText: { ...type.body, color: colors.text, flex: 1 },
  previewNote: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.primarySoft,
  },
  block: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  blockTitle: { ...type.label, color: colors.muted, flex: 1 },
  body: { ...type.body, color: colors.text },
  muted: { ...type.small, color: colors.muted },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md - 4,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: palette.flour,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tagEmoji: { fontSize: 18 },
  tagText: { ...type.label, color: colors.text },
  actions: {
    position: 'absolute',
    bottom: spacing.lg,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xl,
  },
});
