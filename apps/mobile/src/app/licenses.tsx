import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { LICENSES } from '@/lib/licenses';
import { Card } from '@/ui/Card';
import { Body, ScrollScreen } from '@/ui/components';
import { Header } from '@/ui/Header';
import { colors, spacing, type } from '@/ui/theme';

/** Licenças de terceiros distribuídas dentro do app (QA60-2: a OFL exige aviso e texto junto). */
export default function LicensesScreen() {
  return (
    <ScrollScreen header={<Header title="Licenças" onBack={router.back} />}>
      <Body>Componentes de terceiros que vão dentro do app e as licenças deles.</Body>
      {LICENSES.map((l) => (
        <Card key={l.title} style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            {l.title}
          </Text>
          <Text style={styles.summary}>{l.summary}</Text>
          <Card tone="nested">
            <View>
              <Text selectable style={styles.text} testID="license-text">
                {l.text}
              </Text>
            </View>
          </Card>
        </Card>
      ))}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.smd },
  title: { ...type.tituloBloco, color: colors.text },
  summary: { ...type.small, color: colors.muted },
  text: { ...type.small, color: colors.text },
});
