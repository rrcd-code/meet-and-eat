import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing, type } from './theme';

/**
 * Aviso do cadastro (M11-C2, D-28/D-29; trava de implantação do M11-C1): diz o que aparece no
 * perfil e que dá para ocultar depois. Lido inteiro pelo leitor de tela, sem interromper.
 */
export function VisibilityNotice({ text }: { text: string }) {
  return (
    <View
      style={styles.box}
      accessible
      accessibilityLabel={`Aviso: ${text}`}
      testID="visibility-notice"
    >
      <Ionicons name="eye-outline" size={18} color={colors.text} />
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.primarySoft,
  },
  text: { ...type.small, color: colors.text, flex: 1 },
});
