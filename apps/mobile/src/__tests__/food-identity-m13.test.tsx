/**
 * M13 — identidade gastronômica no app (docs/PRODUCT/M13-IDENTIDADE.md §3.6–3.8, §4.1, §6).
 * Fixtures sintéticas (regra 9): nomes e chaves fictícios, nenhum dado real.
 */
import {
  FOOD_IDENTITY_ARCHETYPES,
  FOOD_IDENTITY_BASES,
  FOOD_IDENTITY_CUISINES,
  FOOD_IDENTITY_FAMILIES,
  FOOD_IDENTITY_STYLES,
  foodIdentity,
  type FoodCatalogItem,
  type FoodIdentity,
  type ProfileFood,
} from '@meet-and-eat/shared';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, resolve } from 'path';
import { StyleSheet, View } from 'react-native';
import type { Candidate } from '@/lib/discovery';
import {
  ARCHETYPE_TEXT,
  CUISINE_TEXT,
  EXPLANATION_ARCHETYPE,
  EXPLANATION_BASIS,
  EXPLANATION_REGIONAL,
  EXPLANATION_TENDENCY,
  explainFoodIdentity,
  FAMILY_TEXT,
  formatFoodIdentity,
  REGIONAL_SUFFIX,
  WHO_TEXT,
  WHY_BUTTON_LABEL,
} from '@/lib/food-identity-text';
import { CandidateCard } from '@/ui/CandidateCard';
import { foodIdentityStyles } from '@/ui/FoodIdentity';
import { ProfileDetail } from '@/ui/ProfileDetail';
import { colors, mix, palette } from '@/ui/theme';

jest.mock('@/lib/discovery', () => ({ photoUrl: jest.fn().mockResolvedValue(null) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const LABELS: Record<string, string> = {
  nordestina: 'Nordestina',
  frutos_do_mar: 'Frutos do mar',
  japonesa: 'Japonesa',
  chinesa: 'Chinesa',
  italiana: 'Italiana',
  pizza: 'Pizza',
  petiscos: 'Petiscos',
  churrasco: 'Churrasco',
  cafe_doces: 'Café e doces',
  vegetariana: 'Vegetariana',
  arabe: 'Árabe',
  mexicana: 'Mexicana',
  boteco: 'Boteco descontraído',
  brunch: 'Brunch',
  jantar_romantico: 'Jantar romântico',
  almoco: 'Almoço',
  cafe: 'Café',
  experiencia_gastronomica: 'Experiência gastronômica',
};
const items = (keys: readonly string[], common = false): FoodCatalogItem[] =>
  keys.map((key) => ({ key, label: LABELS[key] ?? `Item ${key}`, common }));
function food(c: readonly string[] | null, s: readonly string[] | null, common = false) {
  return {
    ...(c ? { cuisines: items(c, common) } : {}),
    ...(s ? { outing_styles: items(s, common) } : {}),
  } satisfies ProfileFood;
}

// §3.6 — oráculo do M13-01b (duas últimas colunas)
const ROWS: [number, string[] | null, string[] | null, string | null, string | null][] = [
  [
    1,
    ['nordestina', 'frutos_do_mar', 'japonesa', 'cafe_doces'],
    ['boteco', 'brunch'],
    'Paladar boêmio nordestino · tendência japonesa',
    'Identidade gastronômica: Paladar boêmio nordestino, tendência japonesa',
  ],
  [
    2,
    ['frutos_do_mar', 'nordestina', 'italiana', 'petiscos'],
    ['jantar_romantico', 'boteco'],
    'Paladar romântico nordestino · tendência italiana',
    'Identidade gastronômica: Paladar romântico nordestino, tendência italiana',
  ],
  [
    3,
    ['nordestina', 'japonesa', 'chinesa', 'italiana', 'pizza', 'petiscos', 'churrasco'],
    ['almoco'],
    'Paladar explorador nordestino · tendência asiática',
    'Identidade gastronômica: Paladar explorador nordestino, tendência asiática',
  ],
  [
    4,
    ['cafe_doces', 'vegetariana', 'arabe', 'japonesa'],
    ['cafe', 'brunch'],
    'Paladar diurno · tendência japonesa',
    'Identidade gastronômica: Paladar diurno, tendência japonesa',
  ],
  [
    5,
    null,
    ['experiencia_gastronomica'],
    'Paladar apreciador',
    'Identidade gastronômica: Paladar apreciador',
  ],
  [
    6,
    ['italiana', 'pizza', 'mexicana'],
    null,
    'Paladar certeiro · tendência mediterrânea',
    'Identidade gastronômica: Paladar certeiro, tendência mediterrânea',
  ],
  [7, null, null, null, null],
  [8, null, ['estilo_novo'], null, null],
  [9, null, ['brunch', 'estilo_novo'], 'Paladar diurno', 'Identidade gastronômica: Paladar diurno'],
  [
    10,
    ['nordestina', 'cozinha_nova_1', 'cozinha_nova_2'],
    null,
    'Paladar certeiro nordestino',
    'Identidade gastronômica: Paladar certeiro nordestino',
  ],
  [
    11,
    ['cozinha_nova_1', 'cozinha_nova_2', 'japonesa'],
    ['estilo_novo'],
    'Paladar certeiro · tendência japonesa',
    'Identidade gastronômica: Paladar certeiro, tendência japonesa',
  ],
];

/** Linha `n` (1..11) da §3.6. */
function row(n: number) {
  const r = ROWS[n - 1];
  if (!r) throw new Error(`linha ${n} ausente`);
  return r;
}

const candidate = (
  f: ProfileFood | null | undefined,
  over: Partial<Candidate> = {},
): Candidate => ({
  profile_id: 'p-sintetico',
  display_name: 'Pessoa Teste',
  age: 29,
  bio: null,
  distance_km: 4,
  score: 70,
  reasons: ['Vocês dois curtem Japonesa', 'Ambos livres sexta à noite'],
  has_common_slot: true,
  photo_paths: [],
  food: f,
  ...over,
});

const flat = (s: unknown) => StyleSheet.flatten(s as never) as Record<string, unknown>;

describe('formatFoodIdentity — §3.6 (M13-01b)', () => {
  it.each(ROWS)('linha %i', (_n, c, s, visual, a11y) => {
    const r = foodIdentity(food(c, s));
    expect(formatFoodIdentity(r, 'visual')).toBe(visual);
    expect(formatFoodIdentity(r, 'a11y')).toBe(a11y);
  });

  it('o separador visual é espaço, U+00B7, espaço; o a11y não tem "·" (M13-A1)', () => {
    const r = foodIdentity(food(row(1)[1], row(1)[2]));
    expect(formatFoodIdentity(r, 'visual')).toContain(' \u00B7 tendência ');
    expect(formatFoodIdentity(r, 'a11y')).not.toContain('\u00B7');
  });

  it('null → null', () => {
    expect(formatFoodIdentity(null, 'visual')).toBeNull();
    expect(formatFoodIdentity(null, 'a11y')).toBeNull();
  });
});

describe('Textos — Records exaustivos e listas fechadas (M13-03, M13-04, M13-18)', () => {
  it('um texto por chave das tabelas da versão 1', () => {
    expect(Object.keys(ARCHETYPE_TEXT).sort()).toEqual([...FOOD_IDENTITY_ARCHETYPES].sort());
    expect(Object.keys(FAMILY_TEXT).sort()).toEqual(
      FOOD_IDENTITY_FAMILIES.map((f) => f.key).sort(),
    );
    expect(Object.keys(CUISINE_TEXT).sort()).toEqual([...FOOD_IDENTITY_CUISINES].sort());
    expect(Object.keys(EXPLANATION_ARCHETYPE).sort()).toEqual([...FOOD_IDENTITY_ARCHETYPES].sort());
    expect(Object.keys(EXPLANATION_BASIS).sort()).toEqual([...FOOD_IDENTITY_BASES].sort());
  });

  it('textos do rótulo CONFIRMADOS na D38-01 (§3.3–3.5)', () => {
    expect(ARCHETYPE_TEXT).toEqual({
      A1: 'Paladar explorador',
      A2: 'Paladar boêmio',
      A3: 'Paladar apreciador',
      A4: 'Paladar romântico',
      A5: 'Paladar diurno',
      A6: 'Paladar certeiro',
      A7: 'Paladar versátil',
    });
    expect(REGIONAL_SUFFIX).toBe(' nordestino');
    expect(FAMILY_TEXT).toEqual({
      asiatica: 'asiática',
      latina: 'latina',
      mediterranea: 'mediterrânea',
      mar: 'do mar',
      verde: 'verde',
      brasa_petisco: 'de brasa e petisco',
      doce: 'doce',
    });
    expect(CUISINE_TEXT).toEqual({
      japonesa: 'japonesa',
      chinesa: 'chinesa',
      mexicana: 'mexicana',
      peruana: 'peruana',
      italiana: 'italiana',
      pizza: 'de pizzaria',
      portuguesa: 'portuguesa',
      arabe: 'árabe',
      frutos_do_mar: 'do mar',
      vegetariana: 'vegetariana',
      vegana: 'vegana',
      churrasco: 'de churrascaria',
      hamburguer: 'de hamburgueria',
      petiscos: 'de petisco',
      cafe_doces: 'doce',
    });
  });

  it('nenhum texto flexiona por gênero: tudo concorda com "paladar" (M13-04, OQ-06)', () => {
    for (const t of Object.values(ARCHETYPE_TEXT)) expect(t.startsWith('Paladar ')).toBe(true);
    const all = [
      ...Object.values(ARCHETYPE_TEXT),
      REGIONAL_SUFFIX,
      ...Object.values(FAMILY_TEXT),
      ...Object.values(CUISINE_TEXT),
    ].join('|');
    expect(all).not.toMatch(/exploradora|boêmia|apreciadora|nordestina\b|\(a\)|\/a\b/);
    // a função só aceita o bloco food: um parâmetro, sem gênero nem "quero conhecer"
    expect(foodIdentity.length).toBe(1);
  });

  /** Todos os textos visuais possíveis, montados só a partir das listas fechadas. */
  const allowedVisual = new Set<string>();
  for (const a of Object.values(ARCHETYPE_TEXT)) {
    for (const reg of ['', REGIONAL_SUFFIX]) {
      allowedVisual.add(`${a}${reg}`);
      for (const t of [...Object.values(FAMILY_TEXT), ...Object.values(CUISINE_TEXT)]) {
        allowedVisual.add(`${a}${reg} · tendência ${t}`);
      }
    }
  }
  const allowedExplanation = new Set<string>();
  for (const who of Object.values(WHO_TEXT)) {
    const f = (s: string, t = '') => s.replace('{quem}', who).replace('{texto}', t);
    Object.values(EXPLANATION_ARCHETYPE).forEach((s) => allowedExplanation.add(f(s)));
    allowedExplanation.add(f(EXPLANATION_REGIONAL));
    Object.values(EXPLANATION_BASIS).forEach((s) => allowedExplanation.add(f(s)));
    for (const tpl of Object.values(EXPLANATION_TENDENCY)) {
      for (const t of [...Object.values(FAMILY_TEXT), ...Object.values(CUISINE_TEXT)]) {
        allowedExplanation.add(f(tpl, t));
      }
    }
  }

  function subsets<T>(list: readonly T[]): T[][] {
    const out: T[][] = [];
    for (let m = 0; m < 1 << list.length; m++) out.push(list.filter((_, i) => m & (1 << i)));
    return out;
  }

  it('todo rótulo e toda linha de explicação pertencem às listas fechadas (M13-03)', () => {
    const cuisineSets = [
      [],
      ['japonesa', 'italiana', 'vegana'],
      ['nordestina', 'japonesa', 'chinesa', 'italiana', 'pizza', 'petiscos', 'churrasco'],
      ['cozinha_nova_1'],
      ['pizza', 'hamburguer'],
      ['frutos_do_mar', 'cafe_doces', 'nordestina'],
    ];
    let count = 0;
    for (const c of cuisineSets) {
      for (const s of subsets(FOOD_IDENTITY_STYLES)) {
        for (const extra of [[], ['estilo_novo']]) {
          const r = foodIdentity(food(c, [...s, ...extra]));
          const v = formatFoodIdentity(r, 'visual');
          if (r === null) {
            expect(v).toBeNull();
            continue;
          }
          count++;
          expect(allowedVisual.has(v ?? '')).toBe(true);
          expect(formatFoodIdentity(r, 'a11y')).toBe(
            `Identidade gastronômica: ${(v ?? '').replace(' · ', ', ')}`,
          );
          for (const who of ['self', 'other'] as const) {
            for (const line of explainFoodIdentity(r, who)) {
              expect(allowedExplanation.has(line)).toBe(true);
              expect(line).not.toMatch(/curte|\{quem\}|\{texto\}/);
            }
          }
        }
      }
    }
    expect(count).toBeGreaterThan(1000);
  });
});

describe('Explicação "Por que este rótulo?" (§3.8)', () => {
  it('exemplo do perfil próprio da §3.8 (linha 1)', () => {
    const r = foodIdentity(food(row(1)[1], row(1)[2])) as FoodIdentity;
    expect(explainFoodIdentity(r, 'self').join(' ')).toBe(
      'Paladar boêmio: você mostra boteco descontraído ou happy hour entre os estilos de saída. Nordestino: você mostra a cozinha nordestina. Tendência japonesa: nenhum grupo tem mais de uma cozinha na lista, sem contar a nordestina; esta veio primeiro numa ordem fixa. Calculado a partir das cozinhas e do estilo de saída que você mostra no perfil.',
    );
  });

  it('variantes da tendência, com e sem empate, e as três fontes', () => {
    const line = (c: string[] | null, s: string[] | null, who: 'self' | 'other' = 'other') =>
      explainFoodIdentity(foodIdentity(food(c, s)) as FoodIdentity, who);
    expect(line(['italiana', 'pizza', 'mexicana'], null)).toEqual([
      'Paladar certeiro: esta pessoa mostra até 4 cozinhas.',
      'Tendência mediterrânea: é o grupo com mais cozinhas na lista, sem contar a nordestina.',
      'Calculado a partir das cozinhas que esta pessoa mostra no perfil.',
    ]);
    expect(line(['japonesa', 'chinesa', 'italiana', 'pizza'], null)[1]).toBe(
      'Tendência asiática: empatou com outro grupo em número de cozinhas, sem contar a nordestina, e veio primeiro numa ordem fixa.',
    );
    expect(line(['japonesa', 'n1', 'n2'], null)[1]).toBe(
      'Tendência japonesa: é a única cozinha da lista, sem contar a nordestina, que entra num grupo.',
    );
    expect(line(null, ['experiencia_gastronomica'])).toEqual([
      'Paladar apreciador: esta pessoa mostra experiência gastronômica entre os estilos de saída.',
      'Calculado a partir do estilo de saída que esta pessoa mostra no perfil.',
    ]);
    expect(line(null, ['brunch', 'cafe'], 'self')[0]).toBe(
      'Paladar diurno: entre os estilos de saída que contam para o rótulo, você mostra só brunch, café ou almoço.',
    );
  });
});

describe('Cartão do Descobrir (§3.7 item 1, M13-A1/A2/A6)', () => {
  it('linha 1: o summary tem a linha de cozinhas, o rótulo a11y e o primeiro motivo, nessa ordem', async () => {
    await render(<CandidateCard candidate={candidate(food(row(1)[1], row(1)[2]))} />);
    const summary = screen.getByTestId('candidate-card').props.accessibilityLabel as string;
    expect(summary).toContain(
      'Cozinhas favoritas: Nordestina; Frutos do mar; Japonesa; Café e doces. Identidade gastronômica: Paladar boêmio nordestino, tendência japonesa. Vocês dois curtem Japonesa',
    );
    expect(screen.getByText('Paladar boêmio nordestino · tendência japonesa')).toBeTruthy();
    // sem botão no cartão (M13-22) e sem foco próprio no texto
    expect(screen.queryByText(WHY_BUTTON_LABEL)).toBeNull();
    expect(screen.queryByTestId('food-identity-why')).toBeNull();
    const text = screen.getByText('Paladar boêmio nordestino · tendência japonesa');
    expect(text.props.accessible).not.toBe(true);
    expect(text.props.numberOfLines).toBeUndefined();
    expect(text.props.ellipsizeMode).toBeUndefined();
    const style = flat(text.props.style);
    expect(style.fontSize as number).toBeGreaterThanOrEqual(14);
    expect(style.color).toBe(palette.tinta);
  });

  it('sem linha de cozinhas: o rótulo vem depois da compatibilidade e antes dos motivos', async () => {
    await render(<CandidateCard candidate={candidate(food(null, ['experiencia_gastronomica']))} />);
    const summary = screen.getByTestId('candidate-card').props.accessibilityLabel as string;
    expect(summary).toContain(
      'compatibilidade 70 por cento. Identidade gastronômica: Paladar apreciador. Vocês dois curtem Japonesa',
    );
  });

  it.each([
    ['tudo oculto', food(null, null)],
    ['só estilo desconhecido', food(null, ['estilo_novo'])],
    ['sem bloco food', null],
  ])('%s: nada desenhado, nenhum texto de lugar (M13-07)', async (_n, f) => {
    await render(<CandidateCard candidate={candidate(f)} />);
    expect(screen.queryByTestId('card-food-identity')).toBeNull();
    expect(screen.queryByText(/Paladar|identidade/i)).toBeNull();
    expect(screen.getByTestId('candidate-card').props.accessibilityLabel).not.toMatch(
      /Identidade gastronômica|Paladar/,
    );
  });

  it('dois visualizadores com flags common diferentes leem o mesmo rótulo (M13-09)', async () => {
    await render(
      <View>
        <CandidateCard candidate={candidate(food(row(1)[1], row(1)[2], true))} />
        <CandidateCard candidate={candidate(food(row(1)[1], row(1)[2], false))} />
      </View>,
    );
    const cards = screen.getAllByTestId('candidate-card');
    expect(cards).toHaveLength(2);
    expect(screen.getAllByText(row(1)[3] as string)).toHaveLength(2);
    // o rótulo é igual nos dois; só a linha de cozinhas muda (", em comum")
    for (const c of cards) expect(c.props.accessibilityLabel).toContain(row(1)[4]);
  });
});

describe('Perfil aberto e pré-visualização (§3.7 itens 2 e 3, §3.8, M13-A1/A4)', () => {
  it('linha 1: elemento próprio com a string a11y exata, antes das cozinhas', async () => {
    await render(
      <ProfileDetail candidate={candidate(food(row(1)[1], row(1)[2]))} onClose={jest.fn()} />,
    );
    const label = screen.getByLabelText(
      'Identidade gastronômica: Paladar boêmio nordestino, tendência japonesa',
    );
    expect(label.props.accessible).toBe(true);
    const text = screen.getByText('Paladar boêmio nordestino · tendência japonesa');
    expect(text.props.numberOfLines).toBeUndefined();
    expect(flat(text.props.style).fontSize as number).toBeGreaterThanOrEqual(16);
    expect(flat(foodIdentityStyles.label).color).toBe(colors.text);
    // ordem: identidade antes do bloco de cozinhas
    const json = JSON.stringify(screen.toJSON());
    expect(json.indexOf('food-identity-label')).toBeGreaterThan(-1);
    expect(json.indexOf('food-identity-label')).toBeLessThan(json.indexOf('food-cuisines'));
  });

  it('"Por que este rótulo?" expande em linha, com expanded, e o botão fica montado', async () => {
    await render(
      <ProfileDetail candidate={candidate(food(row(1)[1], row(1)[2]))} onClose={jest.fn()} />,
    );
    const btn = screen.getByRole('button', { name: WHY_BUTTON_LABEL });
    expect(btn.props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }));
    const style = flat(
      typeof btn.props.style === 'function' ? btn.props.style({ pressed: false }) : btn.props.style,
    );
    expect(style.minHeight as number).toBeGreaterThanOrEqual(48);
    expect(style.minWidth as number).toBeGreaterThanOrEqual(48);
    expect(screen.queryByTestId('food-identity-explanation')).toBeNull();

    await fireEvent.press(btn);
    const after = screen.getByTestId('food-identity-why');
    expect(after.props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }));
    expect(screen.getByText(/^Paladar boêmio: esta pessoa mostra boteco/)).toBeTruthy();
    expect(
      screen.getByText(
        'Calculado a partir das cozinhas e do estilo de saída que esta pessoa mostra no perfil.',
      ),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('food-identity-explanation')).queryByText(/você mostra|curte/),
    ).toBeNull();
    // a explicação é o irmão seguinte do botão
    const json = JSON.stringify(screen.toJSON());
    expect(json.indexOf('food-identity-why')).toBeLessThan(
      json.indexOf('food-identity-explanation'),
    );

    await fireEvent.press(screen.getByTestId('food-identity-why'));
    expect(screen.getByTestId('food-identity-why').props.accessibilityState).toEqual(
      expect.objectContaining({ expanded: false }),
    );
    expect(screen.queryByTestId('food-identity-explanation')).toBeNull();
  });

  it('pré-visualização: o mesmo rótulo, com "você mostra"', async () => {
    await render(
      <ProfileDetail
        candidate={candidate(food(row(6)[1], row(6)[2]))}
        preview
        onClose={jest.fn()}
      />,
    );
    expect(
      screen.getByLabelText('Identidade gastronômica: Paladar certeiro, tendência mediterrânea'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: WHY_BUTTON_LABEL }));
    expect(
      screen.getByText('Calculado a partir das cozinhas que você mostra no perfil.'),
    ).toBeTruthy();
    expect(screen.queryByText(/esta pessoa mostra/)).toBeNull();
  });

  it.each([
    ['tudo oculto', food(null, null)],
    ['só estilo desconhecido', food(null, ['estilo_novo'])],
    ['bloco vazio ([])', { cuisines: [], outing_styles: [] } satisfies ProfileFood],
  ])('%s: sem rótulo, sem botão, nenhum texto de lugar (M13-07)', async (_n, f) => {
    await render(<ProfileDetail candidate={candidate(f)} onClose={jest.fn()} />);
    expect(screen.queryByTestId('food-identity')).toBeNull();
    expect(screen.queryByText(/Paladar|identidade gastronômica/i)).toBeNull();
    expect(screen.queryByText(WHY_BUTTON_LABEL)).toBeNull();
  });

  it('M13-09: outro visualizador (flags common invertidas) recebe o mesmo rótulo', async () => {
    for (const common of [true, false]) {
      await render(
        <ProfileDetail
          candidate={candidate(food(row(2)[1], row(2)[2], common))}
          onClose={jest.fn()}
        />,
      );
      expect(screen.getByLabelText(row(2)[4] as string)).toBeTruthy();
    }
  });

  it('M13-08/M13-10: favoritos, preço e horários no bloco não mudam o rótulo', async () => {
    const f: ProfileFood = {
      ...food(row(1)[1], row(1)[2]),
      price_ranges: [4],
      common_slots: [{ weekday: 5, period: 'noite' }],
      common_favorites: [
        { restaurant_id: 'r-1', name: 'Cozinha Fictícia', neighborhood: 'Bairro Teste' },
      ],
    };
    await render(<ProfileDetail candidate={candidate(f)} onClose={jest.fn()} />);
    expect(screen.getByLabelText(row(1)[4] as string)).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------------------------
// §6 M13-A3 — contraste (lê docs/BRAND/tokens.json) e o pior caso do cartão (GK62-14)
// ---------------------------------------------------------------------------------------------
const REPO = resolve(__dirname, '../../../..');
const tokens = JSON.parse(readFileSync(resolve(REPO, 'docs/BRAND/tokens.json'), 'utf8')) as {
  color: { tokens: { name: string; value: { dark: string; light: string } }[] };
};
const tok = (name: string, theme: 'dark' | 'light') => {
  const t = tokens.color.tokens.find((x) => x.name === name);
  if (!t) throw new Error(`token ${name} ausente`);
  return t.value[theme];
};
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe('Contraste do rótulo (M13-A3)', () => {
  it.each([
    ['dark', 'superficie'],
    ['dark', 'superficie-2'],
    ['light', 'superficie'],
    ['light', 'superficie-2'],
  ] as const)('perfil: tinta sobre %s/%s ≥ 4,5:1', (theme, bg) => {
    expect(ratio(tok('tinta', theme), tok(bg, theme))).toBeGreaterThanOrEqual(4.5);
  });

  it('cartão, pior caso: tinta sobre carvão a 0,72 aplicado sobre foto branca (#51504F, ≈ 7,05:1)', () => {
    const worst = mix(tok('carvao', 'dark'), '#FFFFFF', 0.72);
    const r = ratio(tok('tinta', 'dark'), worst);
    expect(r).toBeGreaterThanOrEqual(4.5);
    expect(worst).toBe('#51504F');
    expect(r).toBeCloseTo(7.05, 2); // QA63-3: tolerância ±0,005
    // o cartão usa a paleta fixa Noite e o token do app é colors.text (= palette.tinta)
    expect(palette.tinta).toBe(tok('tinta', 'dark'));
    expect(colors.text).toBe(palette.tinta);
  });
});

// ---------------------------------------------------------------------------------------------
// M13-15, M13-A4/A5 e P-6 — verificações no código-fonte
// ---------------------------------------------------------------------------------------------
const SRC = resolve(__dirname, '..');
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === '__tests__' ? [] : walk(p);
    return /\.tsx?$/.test(n) ? [p] : [];
  });
}

describe('Onde o rótulo aparece (M13-15) e componentes sem animação (M13-A5)', () => {
  it('só CandidateCard, ProfileDetail e o perfil próprio usam a identidade', () => {
    const users = walk(SRC)
      .filter((f) =>
        /foodIdentity\(|FoodIdentitySection|formatFoodIdentity|food-identity-text/.test(
          readFileSync(f, 'utf8'),
        ),
      )
      .map((f) => relative(SRC, f).split('\\').join('/'))
      .sort();
    expect(users).toEqual([
      'app/(tabs)/profile.tsx',
      'lib/food-identity-text.ts',
      'ui/CandidateCard.tsx',
      'ui/FoodIdentity.tsx',
      'ui/ProfileDetail.tsx',
    ]);
  });

  it('Matches, tela do match e chat não usam ProfileDetail nem CandidateCard', () => {
    for (const f of ['app/(tabs)/matches.tsx', 'app/match/[id].tsx', 'app/chat/[id].tsx']) {
      const src = readFileSync(join(SRC, f), 'utf8');
      expect(src).not.toMatch(/ProfileDetail|CandidateCard|FoodIdentity|food-identity|Paladar/);
    }
  });

  it('componente novo sem Animated, LayoutAnimation, Reanimated, Modal ou foco forçado', () => {
    const src = readFileSync(join(SRC, 'ui/FoodIdentity.tsx'), 'utf8');
    expect(src).not.toMatch(
      /Animated|LayoutAnimation|reanimated|Modal|setAccessibilityFocus|numberOfLines|ellipsizeMode|hitSlop/,
    );
  });

  it('nada lê food_profiles nem grava o rótulo (§3.7.1, P-6)', () => {
    for (const f of [
      'app/(tabs)/profile.tsx',
      'ui/FoodIdentity.tsx',
      'lib/food-identity-text.ts',
    ]) {
      expect(readFileSync(join(SRC, f), 'utf8')).not.toMatch(/food_profiles|supabase|rpc\(/);
    }
  });
});
