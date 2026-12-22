import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Fragment, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Candidate } from '@/lib/discovery';
import { deriveProfileBlocks, reasonIcon } from '@/lib/profile-blocks';
import { initials } from './Avatar';
import { IconButton } from './Button';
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

function Photo({
  uri,
  name,
  n,
}: {
  uri: string | null | undefined;
  name: string | null;
  n: number;
}) {
  return (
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
  );
}

/**
 * Perfil detalhado (UX-2): fotos intercaladas com blocos, no padrão de "prompts".
 * Mostra só o que o feed já expõe a quem vê (ver lib/profile-blocks.ts). Restrições
 * alimentares e gênero nunca aparecem (OQ-06/06b).
 */
export function ProfileDetail({
  candidate,
  onClose,
  onLike,
  onPass,
  onReport,
  busy,
  preview,
}: ProfileDetailProps) {
  const reduced = useReducedMotion();
  const urls = usePhotoUrls(candidate?.photo_paths ?? []);
  if (!candidate) return null;

  const name = candidate.display_name ?? 'Sem nome';
  const blocks = deriveProfileBlocks(candidate.reasons, candidate.has_common_slot);
  const distance = distanceLabel(candidate.distance_km);

  // blocos na ordem de leitura; uma foto extra entra a cada dois blocos
  const sections: ReactNode[] = [];
  if (preview) {
    sections.push(
      <View key="preview" style={styles.previewNote}>
        <Ionicons name="eye-outline" size={18} color={colors.text} />
        <Text style={styles.whyText}>
          Assim as pessoas veem seu perfil. Cozinhas, estilo, favoritos e horários aparecem só
          quando houver algo em comum com quem vê, junto com a compatibilidade.
        </Text>
      </View>,
    );
  }
  if (candidate.reasons.length > 0) {
    sections.push(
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
  if (candidate.bio) {
    sections.push(
      <Block key="bio" title="Sobre" icon="chatbubble-ellipses-outline">
        <Text style={styles.body}>{candidate.bio}</Text>
      </Block>,
    );
  }
  if (blocks.commonCuisines.length > 0) {
    sections.push(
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
    sections.push(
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
    sections.push(
      <Block key="fav" title="Restaurantes favoritos" icon="storefront-outline">
        <Text style={styles.body}>Vocês têm pelo menos um restaurante favorito em comum.</Text>
      </Block>,
    );
  }
  if (!preview)
    sections.push(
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

  const content: ReactNode[] = [];
  let photo = 1;
  sections.forEach((s, i) => {
    content.push(s);
    if (i % 2 === 1 && photo < candidate.photo_paths.length) {
      content.push(
        <Photo
          key={`photo-${photo}`}
          n={photo + 1}
          uri={urls[photo]}
          name={candidate.display_name}
        />,
      );
      photo += 1;
    }
  });
  for (; photo < candidate.photo_paths.length; photo += 1) {
    content.push(
      <Photo
        key={`photo-${photo}`}
        n={photo + 1}
        uri={urls[photo]}
        name={candidate.display_name}
      />,
    );
  }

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
          <Photo n={1} uri={urls[0]} name={candidate.display_name} />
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
          </View>
          {content.map((c, i) => (
            <Fragment key={i}>{c}</Fragment>
          ))}
        </ScrollView>
        {preview || !onPass || !onLike ? null : (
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
              disabled={busy}
              haptics="medium"
            />
          </View>
        )}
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
  blockTitle: { ...type.label, color: colors.muted },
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
