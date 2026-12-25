import Ionicons from '@expo/vector-icons/Ionicons';
import type { FoodIdentity } from '@meet-and-eat/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  explainFoodIdentity,
  formatFoodIdentity,
  WHY_BUTTON_LABEL,
  type FoodIdentityViewer,
} from '@/lib/food-identity-text';
import { ArchetypeIcon } from './ArchetypeIcon';
import { colors, radii, spacing, touch, type } from './theme';

/**
 * M13 (§3.7, §3.8, §6): rótulo da identidade gastronômica no perfil aberto do Descobrir, na
 * pré-visualização e no perfil próprio. O rótulo é um elemento próprio com a string `a11y` (sem "·",
 * M13-A1). "Por que este rótulo?" expande em linha logo abaixo do botão, sem modal e sem animação;
 * o botão continua montado com o mesmo `testID` e o foco do TalkBack fica nele (M13-A4/A5).
 * O cartão do Descobrir não usa este componente (nó acessível único, sem botão).
 */
export function FoodIdentitySection({
  result,
  who,
}: {
  result: FoodIdentity | null;
  who: FoodIdentityViewer;
}) {
  const [open, setOpen] = useState(false);
  const visual = formatFoodIdentity(result, 'visual');
  const a11y = formatFoodIdentity(result, 'a11y');
  if (!result || !visual || !a11y) return null;
  return (
    <View style={styles.wrap} testID="food-identity">
      <View
        style={styles.labelRow}
        accessible
        accessibilityLabel={a11y}
        testID="food-identity-label"
      >
        {/* M14-A2 (D-46): ícone do arquétipo, decorativo; o nome acessível continua sendo `a11y` */}
        <ArchetypeIcon archetype={result.archetype} size={22} />
        <Text style={styles.label}>{visual}</Text>
      </View>
      <Pressable
        testID="food-identity-why"
        accessibilityRole="button"
        accessibilityLabel={WHY_BUTTON_LABEL}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={({ pressed }) => [styles.why, pressed && styles.whyPressed]}
      >
        <Text style={styles.whyText}>{WHY_BUTTON_LABEL}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.link} />
      </Pressable>
      {open ? (
        <View testID="food-identity-explanation" style={styles.explanation}>
          {explainFoodIdentity(result, who).map((line) => (
            <Text key={line} style={styles.body}>
              {line}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export const foodIdentityStyles = StyleSheet.create({
  // M13-A2: sem limite de linhas (quebra com fonte grande); M13-A3: tinta (colors.text) sobre superficie
  label: { ...type.bodyStrong, color: colors.text, flexShrink: 1 },
});

const styles = StyleSheet.create({
  wrap: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: foodIdentityStyles.label,
  // M13-A4: alvo de toque real (tamanho mínimo, não área estendida)
  why: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    minHeight: touch.min,
    minWidth: touch.min,
  },
  whyPressed: { opacity: 0.7 },
  whyText: { ...type.button, color: colors.link },
  explanation: {
    gap: spacing.xs,
    padding: spacing.smd,
    borderRadius: radii.md,
    backgroundColor: colors.surface2,
  },
  body: { ...type.body, color: colors.text },
});
