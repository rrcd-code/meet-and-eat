import Ionicons from '@expo/vector-icons/Ionicons';
import { PixelRatio, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  PERIOD_LABEL,
  slotA11yLabel,
  slotKey,
  toggleSlot,
  WEEKDAY_SHORT,
  type Period,
  type Slot,
} from '@/lib/onboarding-rules';
import { haptic } from './haptics';
import { colors, radii, spacing, touch, type } from './theme';

export const GRID_PERIODS: readonly Period[] = ['manha', 'tarde', 'noite'];

/** Acima desta escala de fonte o cabeçalho usa "M", "T", "N" com legenda (R-H1a, QA68-9a). */
export const GRID_SHORT_LABELS_FONT_SCALE = 1.3;
export const GRID_SHORT_LABEL: Record<Period, string> = { manha: 'M', tarde: 'T', noite: 'N' };
export const GRID_LEGEND = 'M = manhã · T = tarde · N = noite';

/**
 * Largura da coluna dos dias: cabe "Sáb" e deixa ≥48dp por célula em 320dp (M14-25). Com fonte
 * grande (modo "M/T/N") a coluna alarga para a sigla do dia caber sem corte.
 */
export const DAY_COLUMN = 52;
export const DAY_COLUMN_LARGE_FONT = 64;

/**
 * Grade fixa de disponibilidade (M14-A2, D-45, R-H1): os 7 dias nas linhas e Manhã, Tarde e Noite
 * em 3 colunas de mesma largura, com cabeçalho. Nenhuma linha usa `flexWrap`, então nunca quebra
 * em duas, nem em 320dp nem com fonte grande. Com escala de fonte > 1,3 (R-H1a) o cabeçalho mostra
 * "M", "T", "N" e aparece a legenda acima da grade; as células não têm texto, só o check.
 *
 * Acessibilidade (M14-26/27): cada célula é um `checkbox` ≥48×48dp com nome "Segunda, manhã" e o
 * estado marcado vem de `accessibilityState` (o TalkBack lê "Segunda, manhã, caixa de seleção,
 * marcada"), por extenso em qualquer escala. Cabeçalho, legenda e siglas dos dias são só visuais
 * (o nome da célula já os diz).
 * Marcada = fundo brasa sólido + ícone de check (não depende só da cor).
 * Usada no cadastro e na edição; quem grava continua sendo `saveAvailability` (sem mudança no banco).
 */
export function AvailabilityGrid({
  slots,
  onChange,
}: {
  slots: readonly Slot[];
  onChange: (next: Slot[]) => void;
}) {
  const keys = new Set(slots.map(slotKey));
  // useWindowDimensions faz a grade redesenhar quando a pessoa muda o tamanho da fonte
  useWindowDimensions();
  const short = PixelRatio.getFontScale() > GRID_SHORT_LABELS_FONT_SCALE;
  return (
    <View style={styles.grid} testID="availability-grid">
      {short ? (
        <Text
          style={styles.legend}
          testID="availability-grid-legend"
          importantForAccessibility="no"
          accessibilityElementsHidden
        >
          {GRID_LEGEND}
        </Text>
      ) : null}
      <View
        style={styles.row}
        testID="availability-grid-header"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <View style={[styles.dayCell, short && styles.dayCellLarge]} />
        {GRID_PERIODS.map((period) => (
          <View key={period} style={styles.headCell}>
            <Text style={styles.headText} numberOfLines={1}>
              {short ? GRID_SHORT_LABEL[period] : PERIOD_LABEL[period]}
            </Text>
          </View>
        ))}
      </View>
      {WEEKDAY_SHORT.map((day, weekday) => (
        <View key={day} style={styles.row} testID={`availability-row-${weekday}`}>
          <View
            style={[styles.dayCell, short && styles.dayCellLarge]}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <Text
              style={styles.dayText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.5}
            >
              {day}
            </Text>
          </View>
          {GRID_PERIODS.map((period) => {
            const slot = { weekday, period };
            const checked = keys.has(slotKey(slot));
            return (
              <Pressable
                key={period}
                testID={`availability-cell-${weekday}-${period}`}
                accessibilityRole="checkbox"
                accessibilityLabel={slotA11yLabel(slot)}
                accessibilityState={{ checked }}
                onPress={() => {
                  haptic('selection');
                  onChange(toggleSlot(slots, slot));
                }}
                style={({ pressed }) => [
                  styles.cell,
                  checked && styles.cellOn,
                  pressed && styles.pressed,
                ]}
              >
                {checked ? (
                  <Ionicons
                    name="checkmark"
                    size={22}
                    color={colors.chipSelectedText}
                    testID="availability-check"
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export const availabilityGridStyles = StyleSheet.create({
  grid: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dayCell: { width: DAY_COLUMN, justifyContent: 'center' },
  dayCellLarge: { width: DAY_COLUMN_LARGE_FONT },
  headCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: spacing.xxs,
  },
  headText: { ...type.caption, color: colors.text, textAlign: 'center' },
  legend: { ...type.caption, color: colors.muted },
  dayText: { ...type.label, color: colors.text },
  cell: {
    flex: 1,
    minWidth: touch.min,
    minHeight: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    backgroundColor: colors.chipBg,
  },
  cellOn: { backgroundColor: colors.chipSelectedBg, borderColor: colors.chipSelectedBg },
  pressed: { opacity: 0.8 },
});
const styles = availabilityGridStyles;
