import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { loadFoodVisibility } from '@/lib/profile-food';
import { SIGNUP_HIDDEN_NOTICE } from '@/lib/profile-food-rules';
import { colors, radii, spacing, type } from './theme';

type Mode = 'loading' | 'visible' | 'hidden';

/**
 * Aviso do cadastro (M11-C2, D-28/D-29; trava de implantação do M11-C1): diz o que aparece no
 * perfil e que dá para ocultar depois. Lido inteiro pelo leitor de tela, sem interromper.
 *
 * QA #55: quem começou o cadastro antes do M11-C1 não tem linha de visibilidade (tudo oculto,
 * D-26). Nesse caso — e se a leitura falhar — o aviso não diz que algo aparece: mostra o texto
 * neutro de "nada aparece até você escolher".
 */
export function VisibilityNotice({ text }: { text: string }) {
  const [mode, setMode] = useState<Mode>('loading');
  useEffect(() => {
    let alive = true;
    loadFoodVisibility()
      .then((v) => alive && setMode(v.configured ? 'visible' : 'hidden'))
      .catch(() => alive && setMode('hidden'));
    return () => {
      alive = false;
    };
  }, []);
  if (mode === 'loading') return null;
  const shown = mode === 'visible' ? text : SIGNUP_HIDDEN_NOTICE;
  return (
    <View
      style={styles.box}
      accessible
      accessibilityLabel={`Aviso: ${shown}`}
      testID="visibility-notice"
    >
      <Ionicons name="eye-outline" size={18} color={colors.text} />
      <Text style={styles.text}>{shown}</Text>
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
