import { FOOD_VISIBILITY_FIELDS, type FoodVisibilityField } from '@meet-and-eat/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, StyleSheet, Switch, Text, View } from 'react-native';
import { loadFoodVisibility, saveFoodVisibility } from '@/lib/profile-food';
import {
  FOOD_FIELD_INFO,
  FOOD_IDENTITY_VISIBILITY_NOTE,
  toggleField,
} from '@/lib/profile-food-rules';
import { Body, ErrorText, Notice } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { LoadError } from '@/ui/LoadError';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, radii, spacing, type } from '@/ui/theme';
import { useEditForm } from '@/ui/useEditForm';

/**
 * "O que aparece no perfil" (M11-C2, US-86): um "Mostrar no perfil" por campo do bloco
 * gastronômico. Contas anteriores ao M11 começam com tudo oculto (D-26); contas novas com tudo
 * menos o preço (D-28, D-29). Salvar substitui a lista inteira (`set_food_visibility`) e vale na
 * próxima vez que alguém abrir o seu perfil. Restrições alimentares e gênero nunca aparecem.
 */
export default function EditFoodVisibilityScreen() {
  const [fields, setFields] = useState<FoodVisibilityField[]>([]);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const form = useEditForm({
    load: loadFoodVisibility,
    apply: (v) => {
      setFields(v.fields);
      setConfigured(v.configured);
    },
    snapshot: (v) => v.fields,
    current: fields,
  });

  async function handleSave() {
    setError(null);
    try {
      const saved = await form.save(async () => {
        await saveFoodVisibility(fields);
      });
      if (!saved) return;
      AccessibilityInfo.announceForAccessibility('Alterações salvas');
      router.back();
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    }
  }

  return (
    <EditScreen
      title="O que aparece no perfil"
      subtitle="Gostos gastronômicos"
      onBack={router.back}
      onSave={handleSave}
      saveDisabled={!form.ready}
      saving={form.saving}
    >
      <Body>
        Escolha o que outras pessoas veem dos seus gostos. Desligar esconde na próxima vez que
        alguém abrir seu perfil. A compatibilidade continua usando tudo, e suas restrições
        alimentares nunca aparecem.
      </Body>
      {form.status === 'loading' ? (
        <SkeletonGroup accessibilityLabel="Carregando o que aparece no seu perfil" />
      ) : null}
      {form.status === 'error' ? (
        <LoadError message="Não foi possível carregar suas escolhas." onRetry={form.retry} />
      ) : null}
      {form.ready && !configured ? (
        <Notice>Por enquanto nada disso aparece no seu perfil. Ligue o que quiser mostrar.</Notice>
      ) : null}
      {form.ready
        ? FOOD_VISIBILITY_FIELDS.map((f) => {
            const info = FOOD_FIELD_INFO[f];
            return (
              <View key={f} style={styles.row}>
                <View style={styles.text} importantForAccessibility="no-hide-descendants">
                  <Text style={styles.title}>{info.title}</Text>
                  <Text style={styles.hint}>{info.hint}</Text>
                </View>
                <Switch
                  testID={`food-visible-${f}`}
                  accessibilityLabel={`Mostrar no perfil: ${info.title.toLowerCase()}`}
                  accessibilityHint={info.hint}
                  accessibilityRole="switch"
                  value={fields.includes(f)}
                  onValueChange={(on) => setFields(toggleField(fields, f, on))}
                  trackColor={{ true: colors.success, false: colors.controlBorder }}
                  thumbColor={colors.surface}
                />
              </View>
            );
          })
        : null}
      {form.ready ? (
        <Text style={styles.hint} testID="food-identity-note">
          {FOOD_IDENTITY_VISIBILITY_NOTE}
        </Text>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </EditScreen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    minHeight: 64,
  },
  text: { flex: 1, gap: spacing.xxs },
  title: { ...type.bodyStrong, color: colors.text },
  hint: { ...type.small, color: colors.muted },
});
