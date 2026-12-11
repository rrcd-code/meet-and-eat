import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { photoUrl, type Candidate } from '@/lib/discovery';
import { colors, spacing } from './theme';

export function CandidateCard({ candidate }: { candidate: Candidate }) {
  const [uri, setUri] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    photoUrl(candidate.photo_paths[0]).then((u) => active && setUri(u));
    return () => {
      active = false;
    };
  }, [candidate.photo_paths]);

  const name = candidate.display_name ?? 'Sem nome';
  return (
    <View style={styles.card}>
      <View style={styles.photo}>
        {uri ? (
          <Image source={{ uri }} style={styles.image} accessibilityIgnoresInvertColors />
        ) : null}
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{candidate.score}%</Text>
        </View>
      </View>
      <View style={styles.body}>
        <Text
          style={styles.name}
          accessibilityRole="header"
          accessibilityLabel={`${name}, ${candidate.age} anos, compatibilidade ${candidate.score} por cento`}
        >
          {name}, {candidate.age}
        </Text>
        {candidate.distance_km !== null ? (
          <Text style={styles.meta}>até {candidate.distance_km} km</Text>
        ) : null}
        {candidate.reasons.map((r) => (
          <Text key={r} style={styles.reason}>
            • {r}
          </Text>
        ))}
        {!candidate.has_common_slot ? <Text style={styles.warn}>Sem horário em comum</Text> : null}
        {candidate.bio ? <Text style={styles.bio}>{candidate.bio}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  photo: { height: 340, backgroundColor: colors.border },
  image: { width: '100%', height: '100%' },
  badge: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  badgeText: { color: colors.primaryText, fontWeight: '800', fontSize: 16 },
  body: { padding: spacing.md, gap: spacing.xs },
  name: { fontSize: 22, fontWeight: '700', color: colors.text },
  meta: { fontSize: 14, color: colors.muted },
  reason: { fontSize: 15, color: colors.text },
  warn: { fontSize: 13, color: colors.muted, fontStyle: 'italic' },
  bio: { fontSize: 15, color: colors.muted, marginTop: spacing.xs },
});
