/**
 * M14-A2 (D-45, R-H1) — grade fixa de disponibilidade: critérios M14-25 a M14-28
 * (docs/PRODUCT/M14-MELHORIAS.md §6). Fixtures sintéticas.
 */
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { PixelRatio, StyleSheet } from 'react-native';
import AvailabilityScreen from '@/app/(onboarding)/availability';
import EditAvailabilityScreen from '@/app/edit/availability';
import * as onboarding from '@/lib/onboarding';
import { WEEKDAY_LONG, WEEKDAY_SHORT, slotA11yLabel, type Slot } from '@/lib/onboarding-rules';
import {
  AvailabilityGrid,
  availabilityGridStyles,
  DAY_COLUMN,
  DAY_COLUMN_LARGE_FONT,
  GRID_LEGEND,
  GRID_PERIODS,
} from '@/ui/AvailabilityGrid';
import { colors, touch } from '@/ui/theme';

jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn().mockResolvedValue(undefined) }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  usePreventRemove: () => undefined,
}));
jest.mock('@/lib/onboarding', () => ({
  saveAvailability: jest.fn(),
  completeOnboarding: jest.fn(),
  loadSavedAvailability: jest.fn(),
}));
jest.mock('@/providers/session', () => ({ useSession: () => ({ refreshAccount: jest.fn() }) }));
jest.mock('@/lib/profile-food', () => ({
  loadFoodVisibility: jest.fn().mockResolvedValue({ fields: [], configured: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

const flat = (s: unknown) => (StyleSheet.flatten(s as never) ?? {}) as Record<string, unknown>;
const SLOTS: Slot[] = [
  { weekday: 1, period: 'manha' },
  { weekday: 5, period: 'noite' },
];

type JsonNode = {
  type: string;
  props: Record<string, unknown>;
  children: (JsonNode | string)[] | null;
};
/** Todos os nós de host da árvore renderizada (toJSON). */
function hosts(n: JsonNode | string | null): JsonNode[] {
  if (!n || typeof n === 'string') return [];
  return [n, ...(n.children ?? []).flatMap(hosts)];
}

// o mock do jest-expo devolve escala 2 por padrão; cada teste fixa a sua (1,0 salvo indicação)
beforeEach(() => jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(1));
afterEach(() => jest.restoreAllMocks());

describe('AvailabilityGrid — layout (M14-25)', () => {
  it('cabeçalho (vazio, Manhã, Tarde, Noite) e 7 linhas, na ordem Dom..Sáb', async () => {
    await render(<AvailabilityGrid slots={[]} onChange={jest.fn()} />);
    const header = screen.getByTestId('availability-grid-header', { includeHiddenElements: true });
    expect(
      within(header)
        .getAllByText(/./, { includeHiddenElements: true })
        .map((t) => t.props.children),
    ).toEqual(['Manhã', 'Tarde', 'Noite']);
    WEEKDAY_SHORT.forEach((day, i) => {
      const row = screen.getByTestId(`availability-row-${i}`);
      expect(within(row).getByText(day, { includeHiddenElements: true })).toBeTruthy();
      expect(within(row).getAllByRole('checkbox')).toHaveLength(3);
    });
    expect(screen.getAllByRole('checkbox')).toHaveLength(21);
  });

  it('nenhum nó da grade usa flexWrap: as linhas nunca quebram em duas', async () => {
    await render(<AvailabilityGrid slots={SLOTS} onChange={jest.fn()} />);
    const all = hosts(screen.toJSON() as JsonNode);
    expect(all.length).toBeGreaterThan(21);
    for (const n of all) expect(flat(n.props.style).flexWrap).toBeUndefined();
    expect(flat(availabilityGridStyles.row)).toMatchObject({ flexDirection: 'row' });
  });

  it('as 3 colunas têm a mesma largura (flex: 1) no cabeçalho e nas células', async () => {
    await render(<AvailabilityGrid slots={SLOTS} onChange={jest.fn()} />);
    expect(availabilityGridStyles.headCell.flex).toBe(1);
    for (const cell of screen.getAllByRole('checkbox')) expect(flat(cell.props.style).flex).toBe(1);
  });

  it.each([
    ['escala ≤ 1,3', DAY_COLUMN],
    ['escala > 1,3 (coluna do dia mais larga)', DAY_COLUMN_LARGE_FONT],
  ])('em 320dp cada célula ainda tem ≥48dp de largura — %s', (_n, day) => {
    // tela 320 − padding da ScrollScreen (2×24) − padding da Section (2×16)
    const inner = 320 - 2 * 24 - 2 * 16;
    const gaps = 3 * (availabilityGridStyles.row.gap as number);
    expect((inner - day - gaps) / 3).toBeGreaterThanOrEqual(touch.min);
  });

  it.each([1, 1.3])('escala de fonte %s: "Manhã", "Tarde", "Noite" sem legenda', async (scale) => {
    jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(scale);
    await render(<AvailabilityGrid slots={SLOTS} onChange={jest.fn()} />);
    const header = screen.getByTestId('availability-grid-header', { includeHiddenElements: true });
    const labels = within(header).getAllByText(/./, { includeHiddenElements: true });
    expect(labels.map((t) => t.props.children)).toEqual(['Manhã', 'Tarde', 'Noite']);
    for (const t of labels) expect(t.props.numberOfLines).toBe(1);
    expect(
      screen.queryByTestId('availability-grid-legend', { includeHiddenElements: true }),
    ).toBeNull();
  });

  it('escala de fonte 2,0: "M", "T", "N" numa linha, com a legenda acima da grade', async () => {
    jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(2);
    await render(<AvailabilityGrid slots={SLOTS} onChange={jest.fn()} />);
    const header = screen.getByTestId('availability-grid-header', { includeHiddenElements: true });
    const labels = within(header).getAllByText(/./, { includeHiddenElements: true });
    expect(labels.map((t) => t.props.children)).toEqual(['M', 'T', 'N']);
    for (const t of labels) expect(t.props.numberOfLines).toBe(1);
    const legend = screen.getByTestId('availability-grid-legend', { includeHiddenElements: true });
    expect(legend.props.children).toBe(GRID_LEGEND);
    expect(GRID_LEGEND).toBe('M = manhã · T = tarde · N = noite');
    // a legenda e o cabeçalho não são controles; as células continuam com nome por extenso
    expect(screen.queryByText(GRID_LEGEND)).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(21);
    expect(screen.getByRole('checkbox', { name: 'Segunda, manhã' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Sábado, noite' })).not.toBeChecked();
    for (const n of hosts(screen.toJSON() as JsonNode))
      expect(flat(n.props.style).flexWrap).toBeUndefined();
  });

  it.each([1, 2])('escala %s: as células não têm texto e medem ≥48×48dp', async (scale) => {
    jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(scale);
    await render(<AvailabilityGrid slots={SLOTS} onChange={jest.fn()} />);
    for (const cell of screen.getAllByRole('checkbox')) {
      expect(
        within(cell)
          .queryAllByText(/./, { includeHiddenElements: true })
          .filter((t) => flat(t.props.style).fontFamily !== 'ionicons'),
      ).toHaveLength(0);
      const st = flat(cell.props.style);
      expect(st.minWidth).toBeGreaterThanOrEqual(touch.min);
      expect(st.minHeight).toBeGreaterThanOrEqual(touch.min);
    }
  });
});

describe('AvailabilityGrid — toque e acessibilidade (M14-26, M14-27)', () => {
  it('cada célula é checkbox ≥48×48dp com nome "<dia por extenso>, <período>"', async () => {
    await render(<AvailabilityGrid slots={SLOTS} onChange={jest.fn()} />);
    WEEKDAY_LONG.forEach((day, weekday) =>
      GRID_PERIODS.forEach((period) => {
        const name = slotA11yLabel({ weekday, period });
        expect(name.startsWith(`${day}, `)).toBe(true);
        const cell = screen.getByRole('checkbox', { name });
        const s = flat(cell.props.style);
        expect(s.minHeight).toBeGreaterThanOrEqual(touch.min);
        expect(s.minWidth).toBeGreaterThanOrEqual(touch.min);
      }),
    );
    expect(screen.getByRole('checkbox', { name: 'Segunda, manhã' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Sexta, noite' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Segunda, tarde' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Sábado, noite' })).not.toBeChecked();
  });

  it('o cabeçalho e as siglas dos dias ficam fora do leitor de tela (não são controles)', async () => {
    await render(<AvailabilityGrid slots={[]} onChange={jest.fn()} />);
    expect(screen.queryByText('Manhã')).toBeNull();
    expect(screen.queryByText('Seg')).toBeNull();
    const header = screen.getByTestId('availability-grid-header', { includeHiddenElements: true });
    expect(header.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('marcada = check + fundo brasa; desmarcada = sem check (não depende só da cor)', async () => {
    await render(<AvailabilityGrid slots={SLOTS} onChange={jest.fn()} />);
    const on = screen.getByRole('checkbox', { name: 'Segunda, manhã' });
    const off = screen.getByRole('checkbox', { name: 'Segunda, tarde' });
    expect(within(on).getByTestId('availability-check')).toBeTruthy();
    expect(within(off).queryByTestId('availability-check')).toBeNull();
    expect(screen.getAllByTestId('availability-check')).toHaveLength(SLOTS.length);
    expect(flat(on.props.style).backgroundColor).toBe(colors.chipSelectedBg);
    expect(flat(off.props.style).backgroundColor).toBe(colors.chipBg);
    expect(flat(off.props.style).borderColor).toBe(colors.controlBorder);
  });

  it('tocar liga e desliga o período, sem mexer nos outros', async () => {
    const onChange = jest.fn();
    await render(<AvailabilityGrid slots={SLOTS} onChange={onChange} />);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Quarta, tarde' }));
    expect(onChange).toHaveBeenLastCalledWith([...SLOTS, { weekday: 3, period: 'tarde' }]);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Segunda, manhã' }));
    expect(onChange).toHaveBeenLastCalledWith([{ weekday: 5, period: 'noite' }]);
  });
});

describe('Cadastro e edição usam a mesma grade (M14-28)', () => {
  const m = onboarding as jest.Mocked<typeof onboarding>;
  beforeEach(() => m.loadSavedAvailability.mockResolvedValue({ slots: SLOTS, radiusKm: 10 }));

  it.each([
    ['cadastro', AvailabilityScreen],
    ['edição', EditAvailabilityScreen],
  ])('%s mostra a AvailabilityGrid com o que está salvo', async (_n, Screen) => {
    await render(<Screen />);
    expect(await screen.findByTestId('availability-grid')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Sexta, noite' })).toBeChecked();
  });

  it('as duas telas importam o componente e não montam linhas de chips com flexWrap', () => {
    for (const f of ['app/(onboarding)/availability.tsx', 'app/edit/availability.tsx']) {
      const src = readFileSync(resolve(__dirname, '../..', f), 'utf8');
      expect(src).toContain("from '@/ui/AvailabilityGrid'");
      expect(src).not.toContain('flexWrap');
      expect(src).not.toContain('WEEKDAY_SHORT');
    }
  });
});
