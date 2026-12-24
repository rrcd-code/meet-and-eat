import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { photoUrl } from '@/lib/discovery';
import type { MatchLikeComment } from '@/lib/game';
import { likeContextSummary, type LikeTargetInfo } from '@/lib/like-context';
import { Button } from './Button';
import { colors, radii, spacing, type } from './theme';

export interface LikeCommentItem {
  comment: MatchLikeComment;
  target: LikeTargetInfo;
}

function Thumb({ path }: { path: string }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    photoUrl(path)
      .then((u) => alive && setUri(u))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [path]);
  // decorativa: o texto ao lado já diz qual foto foi curtida
  return (
    <View style={styles.thumb} accessibilityElementsHidden importantForAccessibility="no">
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
    </View>
  );
}

/**
 * "Comentário da curtida" (US-65): no topo do chat, como contexto — não é mensagem e não conta no
 * limite do US-28. Só os dois do match recebem (get_match_like_comments). Comentário da outra
 * pessoa pode ser denunciado (contexto `card`, o servidor copia o comentário).
 */
export function LikeCommentContext({
  items,
  otherName,
  onReport,
}: {
  items: LikeCommentItem[];
  otherName: string;
  onReport?: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <View style={styles.wrap} testID="like-context">
      {items.map(({ comment: c, target }) => {
        const summary = likeContextSummary(c, otherName, target);
        return (
          <View key={`${c.from_me ? 'eu' : 'outro'}-${c.created_at}`} style={styles.box}>
            <View
              style={styles.row}
              accessible
              accessibilityLabel={`Comentário da curtida. ${summary} e comentou: ${c.comment}`}
            >
              {target.photoPath ? <Thumb path={target.photoPath} /> : null}
              <View style={styles.texts}>
                <View style={styles.head}>
                  <Ionicons name="heart" size={14} color={colors.primary} />
                  <Text style={styles.label}>Comentário da curtida</Text>
                </View>
                <Text style={styles.summary}>{summary}</Text>
                <Text style={styles.comment}>{`“${c.comment}”`}</Text>
              </View>
            </View>
            {!c.from_me && onReport ? (
              <Button
                title="Denunciar comentário"
                variant="ghost"
                icon="flag-outline"
                onPress={onReport}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, marginBottom: spacing.md },
  box: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.primarySoft,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  row: { flexDirection: 'row', gap: spacing.sm + 4, alignItems: 'flex-start' },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.skeleton,
  },
  texts: { flex: 1, gap: spacing.xxs },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  label: { ...type.caption, color: colors.primary },
  summary: { ...type.smallStrong, color: colors.text },
  comment: { ...type.body, color: colors.text },
});
