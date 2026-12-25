import Ionicons from '@expo/vector-icons/Ionicons';
import { foodIdentity } from '@meet-and-eat/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
} from 'react-native';
import { photoUrl, type Candidate } from '@/lib/discovery';
import { INTENT_LABEL } from '@/lib/onboarding-rules';
import { reasonIcon } from '@/lib/profile-blocks';
import { formatFoodIdentity } from '@/lib/food-identity-text';
import { cardCuisineLine } from '@/lib/profile-food-rules';
import { INTENT_ICON, isIntent } from '@/lib/profile-extras-rules';
import { ArchetypeIcon } from './ArchetypeIcon';
import { PlatePlaceholder } from './Illustrations';
import { LikedMeBanner, likedMeSummary } from './LikedMeBanner';
import { ScoreBadge } from './ScoreBadge';
import { colors, fonts, palette, radii, spacing, type, withAlpha } from './theme';

/** Resolve as URLs assinadas de todas as fotos do candidato (na ordem de `photo_paths`). */
export function usePhotoUrls(paths: string[]): (string | null)[] {
  const [urls, setUrls] = useState<(string | null)[]>([]);
  const key = paths.join('|');
  useEffect(() => {
    let active = true;
    const list = key ? key.split('|') : [];
    Promise.all(list.map((p) => photoUrl(p).catch(() => null))).then((u) => active && setUrls(u));
    return () => {
      active = false;
    };
  }, [key]);
  return urls;
}

export function distanceLabel(km: number | null): string | null {
  return km === null ? null : `até ${km} km`;
}

export interface CandidateCardProps {
  candidate: Candidate;
  /** Toque na área de informações (e ação "ativar" do leitor de tela). */
  onOpenProfile?: () => void;
  onLike?: () => void;
  onPass?: () => void;
  /** Cartão de trás da pilha: só imagem, fora da árvore de acessibilidade. */
  behind?: boolean;
  /** Rótulo da minha resposta que a pessoa curtiu (quando veio com comentário). */
  likedMeTargetLabel?: string | null;
}

/**
 * Cartão da pilha de descoberta: foto em tela cheia, indicadores de foto no topo, gradiente
 * carvão embaixo com nome, idade, faixa de distância, selo e motivos em chips.
 * Toque na metade esquerda/direita da foto troca a foto; toque embaixo abre o perfil.
 * Para o leitor de tela o cartão é UM elemento com ações (curtir, passar, fotos, perfil).
 */
export function CandidateCard({
  candidate,
  onOpenProfile,
  onLike,
  onPass,
  behind,
  likedMeTargetLabel,
}: CandidateCardProps) {
  const urls = usePhotoUrls(candidate.photo_paths);
  const [index, setIndex] = useState(0);
  const total = candidate.photo_paths.length;
  const current = Math.min(index, Math.max(total - 1, 0));
  const uri = urls[current] ?? null;
  const name = candidate.display_name ?? 'Sem nome';
  const distance = distanceLabel(candidate.distance_km);
  const intent = isIntent(candidate.intent) ? candidate.intent : null;
  const likedMe = candidate.liked_me ?? null;
  // M11-C2: até 3 cozinhas do bloco food (em comum primeiro); oculto pelo dono = sem linha
  const cuisineLine = cardCuisineLine(candidate.food);
  // M13 (§3.7): identidade gastronômica, só do bloco food visível; null = nada desenhado
  const identity = foodIdentity(candidate.food);
  const identityText = formatFoodIdentity(identity, 'visual');

  /** Troca a foto e anuncia "Foto N de T" ao leitor de tela (QA #26 P3-3). */
  const go = (delta: number) => {
    const target = Math.max(0, Math.min(total - 1, current + delta));
    if (target === current) return;
    setIndex(target);
    AccessibilityInfo.announceForAccessibility(`Foto ${target + 1} de ${total}`);
  };
  const prev = () => go(-1);
  const next = () => go(1);

  const summary = [
    likedMe
      ? `${likedMeSummary(likedMe, name, likedMeTargetLabel ?? null)} e comentou: ${likedMe.comment}`
      : null,
    `${name}, ${candidate.age} anos`,
    intent ? `procura ${INTENT_LABEL[intent].toLowerCase()}` : null,
    distance,
    `compatibilidade ${candidate.score} por cento`,
    total > 1 ? `foto ${current + 1} de ${total}` : null,
    cuisineLine?.a11y ?? null,
    formatFoodIdentity(identity, 'a11y'),
    ...candidate.reasons,
  ]
    .filter(Boolean)
    .join('. ');

  const actions = [
    { name: 'activate', label: 'Ver perfil completo' },
    { name: 'like', label: 'Curtir' },
    { name: 'pass', label: 'Passar' },
    ...(total > 1
      ? [
          { name: 'nextPhoto', label: 'Próxima foto' },
          { name: 'prevPhoto', label: 'Foto anterior' },
        ]
      : []),
  ];

  function onAction(e: AccessibilityActionEvent) {
    switch (e.nativeEvent.actionName) {
      case 'activate':
        onOpenProfile?.();
        break;
      case 'like':
        onLike?.();
        break;
      case 'pass':
        onPass?.();
        break;
      case 'nextPhoto':
        next();
        break;
      case 'prevPhoto':
        prev();
        break;
    }
  }

  return (
    <View
      testID={behind ? 'card-behind' : 'candidate-card'}
      style={styles.card}
      accessible={!behind}
      accessibilityLabel={behind ? undefined : summary}
      accessibilityHint={behind ? undefined : 'Use as ações para curtir, passar ou ver o perfil'}
      accessibilityActions={behind ? undefined : actions}
      onAccessibilityAction={behind ? undefined : onAction}
      importantForAccessibility={behind ? 'no-hide-descendants' : 'yes'}
      accessibilityElementsHidden={behind}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <PlatePlaceholder name={candidate.display_name} />
      )}

      {behind ? null : (
        <>
          {/* zonas de toque para trocar de foto: só para quem enxerga; no leitor de tela a troca
              é feita pelas ações "Próxima foto"/"Foto anterior" do cartão (QA #26 P3-2) */}
          <View
            style={styles.tapZones}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <Pressable
              testID="photo-prev"
              style={styles.zone}
              onPress={prev}
              accessible={false}
              importantForAccessibility="no"
            />
            <Pressable
              testID="photo-next"
              style={styles.zone}
              onPress={next}
              accessible={false}
              importantForAccessibility="no"
            />
          </View>

          <View style={styles.top} pointerEvents="none">
            {total > 1 ? (
              <View style={styles.indicators}>
                {candidate.photo_paths.map((p, i) => (
                  <View
                    key={p}
                    testID={i === current ? 'photo-indicator-active' : 'photo-indicator'}
                    style={[styles.indicator, i === current && styles.indicatorActive]}
                  />
                ))}
              </View>
            ) : null}
            <View style={styles.badge}>
              <ScoreBadge score={candidate.score} />
            </View>
          </View>

          <Pressable
            testID="card-info"
            onPress={onOpenProfile}
            style={styles.infoWrap}
            accessible={false}
            importantForAccessibility="no"
          >
            <LinearGradient
              colors={[
                withAlpha(palette.carvao, 0),
                withAlpha(palette.carvao, 0.72),
                withAlpha(palette.carvao, 0.94),
              ]}
              locations={[0, 0.35, 1]}
              style={styles.gradient}
            >
              {likedMe ? (
                <LikedMeBanner
                  likedMe={likedMe}
                  name={name}
                  targetLabel={likedMeTargetLabel ?? null}
                  variant="card"
                />
              ) : null}
              <View style={styles.nameRow}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}, <Text style={styles.age}>{candidate.age}</Text>
                </Text>
                <Ionicons name="information-circle-outline" size={26} color={palette.tinta} />
              </View>
              {intent ? (
                <View style={styles.metaRow}>
                  <Ionicons name={INTENT_ICON[intent]} size={16} color={palette.tinta} />
                  <Text style={styles.meta}>{INTENT_LABEL[intent]}</Text>
                </View>
              ) : null}
              {distance ? (
                <View style={styles.metaRow}>
                  <Ionicons name="location-outline" size={16} color={palette.tinta} />
                  <Text style={styles.meta}>{distance}</Text>
                  {!candidate.has_common_slot ? (
                    <>
                      <Ionicons name="calendar-outline" size={16} color={palette.tinta} />
                      <Text style={styles.meta}>Sem horário em comum</Text>
                    </>
                  ) : null}
                </View>
              ) : null}
              {cuisineLine ? (
                <View style={styles.metaRow} testID="card-cuisines">
                  <Ionicons name="restaurant-outline" size={16} color={palette.tinta} />
                  <Text style={[styles.meta, styles.cuisines]} numberOfLines={1}>
                    {cuisineLine.text}
                  </Text>
                </View>
              ) : null}
              {identity && identityText ? (
                // M13-A2: sem numberOfLines (quebra linha com fonte grande); sem foco próprio:
                // o cartão é um nó acessível único e o texto a11y entra no summary
                <View style={styles.metaRow} testID="card-food-identity">
                  {/* M14-A2 (D-46): ícone do arquétipo em tinta (mesma cor do texto sobre a foto) */}
                  <ArchetypeIcon
                    archetype={identity.archetype}
                    size={18}
                    color={palette.tinta}
                    accent={palette.tinta}
                  />
                  <Text style={[styles.meta, styles.identity]}>{identityText}</Text>
                </View>
              ) : null}
              {candidate.reasons.length > 0 ? (
                <View style={styles.reasons}>
                  {candidate.reasons.slice(0, 2).map((r) => (
                    <View key={r} style={styles.reasonChip}>
                      <Ionicons name={reasonIcon(r)} size={14} color={palette.mare} />
                      <Text style={styles.reason} numberOfLines={1}>
                        {r}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </LinearGradient>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: colors.skeleton,
  },
  tapZones: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    bottom: '35%',
    flexDirection: 'row',
  },
  zone: { flex: 1 },
  top: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    right: spacing.sm,
    gap: spacing.sm,
  },
  indicators: { flexDirection: 'row', gap: spacing.xs },
  indicator: {
    flex: 1,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(palette.tinta, 0.45),
  },
  indicatorActive: { backgroundColor: palette.tinta },
  badge: { alignSelf: 'flex-end' },
  infoWrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  gradient: {
    paddingHorizontal: spacing.lg - 4,
    paddingTop: spacing.xxl + spacing.md,
    paddingBottom: spacing.lg - 4,
    gap: spacing.sm,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { ...type.display, color: palette.tinta, flexShrink: 1 },
  age: { fontFamily: fonts.displayBold },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  meta: { ...type.smallStrong, color: palette.tinta, marginRight: spacing.sm },
  cuisines: { flexShrink: 1 },
  identity: { flexShrink: 1 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  reasonChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    maxWidth: '100%',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(palette.carvao, 0.85),
    borderWidth: 1,
    borderColor: palette.mare,
  },
  reason: { ...type.caption, color: palette.tinta, flexShrink: 1 },
});
