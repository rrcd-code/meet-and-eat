import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import type { LikedMe } from '@/lib/discovery';
import { colors, palette, radii, spacing, type, withAlpha } from './theme';

/** Frase sobre o que foi curtido (meu conteúdo). Sem rótulo, fica genérico; removido → aviso. */
export function likedMeSummary(likedMe: LikedMe, name: string, targetLabel: string | null): string {
  if (likedMe.target_removed) return `${name} curtiu um conteúdo que não está mais no seu perfil`;
  if (likedMe.target_kind === 'foto') return `${name} curtiu sua foto`;
  if (likedMe.target_kind === 'resposta')
    return targetLabel
      ? `${name} curtiu sua resposta “${targetLabel}”`
      : `${name} curtiu uma resposta sua`;
  return `${name} curtiu seu perfil`;
}

/**
 * Curtida com comentário recebida (US-65, C-8): o cartão vem na frente do feed com o alvo
 * destacado e o comentário. Só quem recebeu vê (o servidor só manda para o alvo).
 */
export function LikedMeBanner({
  likedMe,
  name,
  targetLabel,
  variant = 'detail',
}: {
  likedMe: LikedMe;
  name: string;
  targetLabel: string | null;
  variant?: 'detail' | 'card';
}) {
  const summary = likedMeSummary(likedMe, name, targetLabel);
  const onCard = variant === 'card';
  return (
    <View
      testID="liked-me"
      style={[styles.box, onCard && styles.boxCard]}
      accessible
      accessibilityLabel={`${summary} e comentou: ${likedMe.comment}`}
    >
      <View style={styles.head}>
        <Ionicons name="heart" size={16} color={colors.primary} />
        <Text
          style={[styles.summary, onCard && styles.onCard]}
          numberOfLines={onCard ? 2 : undefined}
        >
          {summary}
        </Text>
      </View>
      <Text
        style={[styles.comment, onCard && styles.onCard]}
        numberOfLines={onCard ? 3 : undefined}
      >
        {`“${likedMe.comment}”`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.primarySoft,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  boxCard: {
    padding: spacing.sm + 4,
    backgroundColor: withAlpha(palette.carvao, 0.9),
    borderColor: colors.primary,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  summary: { ...type.smallStrong, color: colors.primary, flexShrink: 1 },
  comment: { ...type.body, color: colors.text },
  onCard: { color: palette.tinta },
});
