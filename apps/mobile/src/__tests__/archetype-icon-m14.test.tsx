/**
 * M14-A2 (D-46) — ícone por arquétipo ao lado do rótulo da identidade gastronômica:
 * critérios M14-34, M14-35, M14-36 e M14-39 (docs/PRODUCT/M14-MELHORIAS.md §7).
 * Fixtures sintéticas (regra 9).
 */
import {
  FOOD_IDENTITY_ARCHETYPES,
  FOOD_IDENTITY_RULES_VERSION,
  type ArchetypeKey,
  type FoodIdentity,
  type ProfileFood,
} from '@meet-and-eat/shared';
import { render, screen, within } from '@testing-library/react-native';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { Candidate } from '@/lib/discovery';
import { formatFoodIdentity } from '@/lib/food-identity-text';
import { ARCHETYPE_DRAWINGS, ArchetypeIcon } from '@/ui/ArchetypeIcon';
import { CandidateCard } from '@/ui/CandidateCard';
import { FoodIdentitySection } from '@/ui/FoodIdentity';
import { ProfileDetail } from '@/ui/ProfileDetail';
import { colors, palette } from '@/ui/theme';

jest.mock('@/lib/discovery', () => ({ photoUrl: jest.fn().mockResolvedValue(null) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const identity = (archetype: ArchetypeKey): FoodIdentity => ({
  version: FOOD_IDENTITY_RULES_VERSION,
  archetype,
  regional: false,
  tendency: null,
  basis: 'both',
});

const item = (key: string, label: string) => ({ key, label, common: false });
// Paladar boêmio (A2): boteco entre os estilos
const FOOD_A2: ProfileFood = {
  cuisines: [item('japonesa', 'Japonesa'), item('nordestina', 'Nordestina')],
  outing_styles: [item('boteco', 'Boteco descontraído')],
};
const candidate = (food: ProfileFood | null): Candidate => ({
  profile_id: 'p-sintetico',
  display_name: 'Pessoa Teste',
  age: 29,
  bio: null,
  distance_km: 4,
  score: 70,
  reasons: [],
  has_common_slot: true,
  photo_paths: [],
  food,
});

describe('M14-34 — um ícone diferente por arquétipo', () => {
  it('o mapa cobre exatamente FOOD_IDENTITY_ARCHETYPES', () => {
    expect(Object.keys(ARCHETYPE_DRAWINGS).sort()).toEqual([...FOOD_IDENTITY_ARCHETYPES].sort());
  });

  it('os 7 desenhos são diferentes entre si', async () => {
    const drawings = new Set<string>();
    for (const a of FOOD_IDENTITY_ARCHETYPES) {
      const { unmount } = await render(<ArchetypeIcon archetype={a} />);
      drawings.add(
        JSON.stringify(
          screen.getByTestId(`archetype-icon-${a}`, { includeHiddenElements: true }).children,
        ),
      );
      await unmount();
    }
    expect(drawings.size).toBe(FOOD_IDENTITY_ARCHETYPES.length);
  });

  it.each(FOOD_IDENTITY_ARCHETYPES)('rótulo %s mostra o ícone do seu tipo', async (a) => {
    await render(<FoodIdentitySection result={identity(a)} who="other" />);
    const label = screen.getByTestId('food-identity-label');
    expect(
      within(label).getByTestId(`archetype-icon-${a}`, { includeHiddenElements: true }),
    ).toBeTruthy();
    for (const other of FOOD_IDENTITY_ARCHETYPES.filter((x) => x !== a))
      expect(
        screen.queryByTestId(`archetype-icon-${other}`, { includeHiddenElements: true }),
      ).toBeNull();
  });

  it('sem rótulo, sem ícone (seção e cartão)', async () => {
    await render(<FoodIdentitySection result={null} who="self" />);
    expect(screen.queryByTestId(/archetype-icon-/, { includeHiddenElements: true })).toBeNull();
    await render(<CandidateCard candidate={candidate(null)} />);
    expect(screen.queryByTestId(/archetype-icon-/, { includeHiddenElements: true })).toBeNull();
  });

  it('perfil aberto/pré-visualização (ProfileDetail) e cartão do Descobrir mostram o ícone', async () => {
    await render(<ProfileDetail candidate={candidate(FOOD_A2)} onClose={jest.fn()} preview />);
    expect(screen.getByTestId('archetype-icon-A2', { includeHiddenElements: true })).toBeTruthy();
    await render(<CandidateCard candidate={candidate(FOOD_A2)} />);
    const row = screen.getByTestId('card-food-identity', { includeHiddenElements: true });
    expect(
      within(row).getByTestId('archetype-icon-A2', { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('o perfil próprio usa o mesmo FoodIdentitySection (logo, o mesmo ícone)', () => {
    const src = readFileSync(resolve(__dirname, '../app/(tabs)/profile.tsx'), 'utf8');
    expect(src).toContain('<FoodIdentitySection result={result} who="self" />');
  });
});

describe('M14-35 — o ícone é decorativo e o texto não muda', () => {
  it('o ícone fica fora da árvore de acessibilidade', async () => {
    await render(<ArchetypeIcon archetype="A4" />);
    expect(screen.queryByTestId('archetype-icon-A4')).toBeNull();
    const svg = screen.getByTestId('archetype-icon-A4', { includeHiddenElements: true });
    expect(svg.props.accessible).toBe(false);
    expect(svg.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it.each(FOOD_IDENTITY_ARCHETYPES)('rótulo %s: nome acessível = string a11y do M13', async (a) => {
    await render(<FoodIdentitySection result={identity(a)} who="other" />);
    expect(screen.getByTestId('food-identity-label').props.accessibilityLabel).toBe(
      formatFoodIdentity(identity(a), 'a11y'),
    );
    expect(screen.getByText(formatFoodIdentity(identity(a), 'visual')!)).toBeTruthy();
  });

  it('o resumo do cartão continua com a string a11y da identidade', async () => {
    await render(<CandidateCard candidate={candidate(FOOD_A2)} />);
    const a11y = formatFoodIdentity(identity('A2'), 'a11y')!;
    expect(screen.getByLabelText(new RegExp(a11y))).toBeTruthy();
  });

  it('cores: traço tinta e destaque brasa na área; no cartão tudo em tinta (como o texto)', async () => {
    // react-native-svg serializa a cor como inteiro ARGB
    const argb = (hex: string) => (0xff000000 + parseInt(hex.slice(1), 16)) >>> 0;
    const paints = (json: unknown) =>
      new Set([...JSON.stringify(json).matchAll(/"payload":(\d+)/g)].map((m) => Number(m[1])));
    await render(<ArchetypeIcon archetype="A5" />);
    const own = paints(screen.toJSON());
    expect(own.has(argb(colors.text))).toBe(true);
    expect(own.has(argb(colors.brand))).toBe(true);
    await render(<CandidateCard candidate={candidate(FOOD_A2)} />);
    type J = { props: Record<string, unknown>; children: (J | string)[] | null };
    const find = (n: J | string | null): J | null =>
      !n || typeof n === 'string'
        ? null
        : n.props.testID === 'archetype-icon-A2'
          ? n
          : ((n.children ?? []).map(find).find(Boolean) ?? null);
    const card = paints(find(screen.toJSON() as J));
    expect(card.has(argb(palette.tinta))).toBe(true);
    expect(card.has(argb(palette.brasa))).toBe(false);
  });
});

describe('M14-36 / M14-39 — regras e licença', () => {
  it('FOOD_IDENTITY_RULES_VERSION continua 1', () => {
    expect(FOOD_IDENTITY_RULES_VERSION).toBe(1);
  });

  it('os ícones são desenhos do repositório: só react-native-svg, sem pacote de ícones novo', () => {
    const src = readFileSync(resolve(__dirname, '../ui/ArchetypeIcon.tsx'), 'utf8');
    const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    expect(imports.sort()).toEqual([
      './theme',
      '@meet-and-eat/shared',
      'react',
      'react-native-svg',
    ]);
  });
});
