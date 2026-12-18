import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { photoUrl, type Candidate } from '@/lib/discovery';
import { initials } from './Avatar';
import { ScoreBadge } from './ScoreBadge';
import { colors, fonts, radii, shadows, spacing, type } from './theme';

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
        ) : (
          <View
            style={styles.placeholder}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <Text style={styles.placeholderText}>{initials(candidate.display_name)}</Text>
          </View>
        )}
        <View style={styles.badge}>
          <ScoreBadge score={candidate.score} />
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
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={16} color={colors.muted} />
            <Text style={styles.meta}>até {candidate.distance_km} km</Text>
          </View>
        ) : null}
        {candidate.reasons.length > 0 ? (
          <View style={styles.reasons}>
            <Text style={styles.reasonsTitle}>Por que combinam</Text>
            {candidate.reasons.map((r) => (
              <View key={r} style={styles.reasonRow}>
                <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                <Text style={styles.reason}>{r}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {!candidate.has_common_slot ? (
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={16} color={colors.muted} />
            <Text style={styles.warn}>Sem horário em comum</Text>
          </View>
        ) : null}
        {candidate.bio ? <Text style={styles.bio}>{candidate.bio}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    overflow: 'hidden',
    ...shadows.raised,
  },
  photo: { height: 380, backgroundColor: colors.skeleton },
  image: { width: '100%', height: '100%' },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  placeholderText: { fontFamily: fonts.display, fontSize: 96, color: colors.brand },
  badge: { position: 'absolute', top: spacing.md, right: spacing.md },
  body: { padding: spacing.lg, gap: spacing.sm },
  name: { ...type.title, color: colors.text },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  meta: { ...type.small, color: colors.muted },
  reasons: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.successSoft,
  },
  reasonsTitle: { ...type.smallStrong, color: colors.success },
  reasonRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  reason: { ...type.small, color: colors.text, flex: 1 },
  warn: { ...type.small, color: colors.muted },
  bio: { ...type.body, color: colors.text },
});
