import {
  countItems,
  filterCompatible,
  formatPrice,
  groupMenu,
  isCompatible,
  itemAccessibilityLabel,
  lastUpdatedLabel,
  requiredTags,
  spokenPrice,
  tagLabels,
  type MenuRow,
  type MenuTag,
} from '@/lib/menu-rules';

// Fixtures sintéticas (nomes fictícios; nada de cardápio real)
const row = (over: Partial<MenuRow> = {}): MenuRow => ({
  category_id: 'c1',
  category_name: 'Entradas',
  category_position: 0,
  item_id: 'i1',
  item_name: 'Bolinho Teste',
  description: 'Descrição fictícia',
  price_cents: 1290,
  tags: [],
  photo_path: null,
  item_position: 0,
  updated_at: '2026-12-20T15:00:00Z',
  ...over,
});

const TAGS: MenuTag[] = [
  { key: 'vegano', label: 'Vegano', dietary_restriction_key: 'vegano' },
  { key: 'vegetariano', label: 'Vegetariano', dietary_restriction_key: 'vegetariano' },
  { key: 'sem_gluten', label: 'Sem glúten', dietary_restriction_key: 'sem_gluten' },
  { key: 'sem_amendoim', label: 'Sem amendoim', dietary_restriction_key: 'alergia_amendoim' },
  { key: 'apimentado', label: 'Apimentado', dietary_restriction_key: null },
];

describe('formatPrice (centavos → R$)', () => {
  it.each([
    [1, 'R$ 0,01'],
    [100, 'R$ 1,00'],
    [1290, 'R$ 12,90'],
    [100000, 'R$ 1.000,00'],
    [999999, 'R$ 9.999,99'],
  ])('%i → %s', (cents, txt) => expect(formatPrice(cents)).toBe(txt));

  it('usa espaço comum (não NBSP) e valor inválido vira vazio', () => {
    expect(formatPrice(500)).not.toContain('\u00a0');
    expect(formatPrice(Number.NaN)).toBe('');
  });

  it('preço por extenso para o leitor de tela', () => {
    expect(spokenPrice(1290)).toBe('12 reais e 90 centavos');
    expect(spokenPrice(100)).toBe('1 real');
    expect(spokenPrice(1)).toBe('1 centavo');
    expect(spokenPrice(999999)).toBe('9.999 reais e 99 centavos');
  });
});

describe('groupMenu', () => {
  it('agrupa por categoria mantendo a ordem do servidor', () => {
    const s = groupMenu([
      row({ category_id: 'c2', category_name: 'Pratos', item_id: 'a' }),
      row({ category_id: 'c2', category_name: 'Pratos', item_id: 'b' }),
      row({ category_id: 'c1', category_name: 'Entradas', item_id: 'c' }),
    ]);
    expect(s.map((x) => x.title)).toEqual(['Pratos', 'Entradas']);
    expect(s[0]!.data.map((i) => i.id)).toEqual(['a', 'b']);
    expect(countItems(s)).toBe(3);
  });

  it('cardápio vazio → nenhuma seção', () => {
    expect(groupMenu([])).toEqual([]);
  });
});

describe('lastUpdatedLabel', () => {
  it('usa a alteração mais recente, no fuso de Recife', () => {
    expect(
      lastUpdatedLabel([
        row({ updated_at: '2026-12-01T10:00:00Z' }),
        row({ updated_at: '2026-12-21T02:00:00Z' }), // 20/12 23h em Recife
      ]),
    ).toBe('Atualizado em 20/12');
    expect(lastUpdatedLabel([])).toBeNull();
  });
});

describe('filtro pessoal (US-36)', () => {
  it('mapeia as minhas restrições para as tags do catálogo', () => {
    expect(requiredTags(['vegano', 'alergia_amendoim'], TAGS)).toEqual({
      tags: ['vegano', 'sem_amendoim'],
      unmatched: [],
    });
    expect(requiredTags(['kosher'], TAGS)).toEqual({ tags: [], unmatched: ['kosher'] });
    expect(requiredTags([], TAGS)).toEqual({ tags: [], unmatched: [] });
  });

  it('combina só com TODAS as tags, sem inferência (vegano ≠ vegetariano)', () => {
    expect(isCompatible({ tags: ['vegano', 'sem_amendoim'] }, ['vegano', 'sem_amendoim'])).toBe(
      true,
    );
    expect(isCompatible({ tags: ['vegano'] }, ['vegano', 'sem_amendoim'])).toBe(false);
    expect(isCompatible({ tags: ['vegano'] }, ['vegetariano'])).toBe(false);
    expect(isCompatible({ tags: ['vegano'] }, [])).toBe(false);
  });

  it('filtra seções e remove categorias vazias', () => {
    const s = groupMenu([
      row({ category_id: 'c1', item_id: 'a', tags: ['vegano'] }),
      row({ category_id: 'c2', category_name: 'Pratos', item_id: 'b', tags: [] }),
    ]);
    const f = filterCompatible(s, ['vegano']);
    expect(f.map((x) => x.id)).toEqual(['c1']);
    expect(countItems(f)).toBe(1);
  });
});

describe('rótulos', () => {
  it('etiquetas na ordem do catálogo, ignorando desconhecidas', () => {
    expect(tagLabels(['apimentado', 'vegano', 'xyz'], TAGS)).toEqual(['Vegano', 'Apimentado']);
  });

  it('nome acessível do item', () => {
    const [item] = groupMenu([row()])[0]!.data;
    expect(itemAccessibilityLabel(item!, ['Vegano'], true)).toBe(
      'Bolinho Teste, 12 reais e 90 centavos. Descrição fictícia. Etiquetas: Vegano. Combina com suas restrições',
    );
    expect(itemAccessibilityLabel({ ...item!, description: '' }, [], false)).toBe(
      'Bolinho Teste, 12 reais e 90 centavos',
    );
  });
});
