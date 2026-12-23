import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import MenuScreen from '@/app/menu/[restaurantId]';
import { loadMenuTags, loadMyDietaryFilter, loadRestaurantMenu } from '@/lib/menu';
import type { MenuRow, MenuTag } from '@/lib/menu-rules';
import { loadRestaurantHeader } from '@/lib/covers';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: () => mockBack() },
  useLocalSearchParams: () => ({ restaurantId: 'r1', name: 'Cozinha Teste' }),
}));
jest.mock('@/lib/menu', () => ({
  loadRestaurantMenu: jest.fn(),
  loadMenuTags: jest.fn(),
  loadMyDietaryFilter: jest.fn(),
  menuPhotoUrl: (p: string | null) => (p ? `https://example.invalid/${p}` : null),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
// GK33-1/M10-B: nome e capa vêm do servidor (o `name` da rota acima é ignorado)
jest.mock('@/lib/covers', () => ({
  ...jest.requireActual('@/lib/covers'),
  loadRestaurantHeader: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

// foto/marcador são decorativos (fora da árvore de acessibilidade)
const H = { includeHiddenElements: true };

const m = {
  menu: loadRestaurantMenu as jest.Mock,
  tags: loadMenuTags as jest.Mock,
  mine: loadMyDietaryFilter as jest.Mock,
};

// Fixtures sintéticas
const TAGS: MenuTag[] = [
  { key: 'vegano', label: 'Vegano', dietary_restriction_key: 'vegano' },
  { key: 'sem_gluten', label: 'Sem glúten', dietary_restriction_key: 'sem_gluten' },
  { key: 'apimentado', label: 'Apimentado', dietary_restriction_key: null },
];
const row = (over: Partial<MenuRow>): MenuRow => ({
  category_id: 'c1',
  category_name: 'Entradas',
  category_position: 0,
  item_id: 'i1',
  item_name: 'Item',
  description: '',
  price_cents: 1000,
  tags: [],
  photo_path: null,
  item_position: 0,
  updated_at: '2026-12-20T15:00:00Z',
  ...over,
});
const ROWS: MenuRow[] = [
  row({
    item_id: 'i1',
    item_name: 'Salada Fictícia',
    description: 'Folhas e grãos',
    price_cents: 2490,
    tags: ['vegano', 'sem_gluten'],
    photo_path: 'r1/i1/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg',
  }),
  row({ item_id: 'i2', item_name: 'Pastel Teste', price_cents: 1290, tags: ['apimentado'] }),
  row({
    category_id: 'c2',
    category_name: 'Pratos',
    item_id: 'i3',
    item_name: 'Moqueca Fictícia',
    price_cents: 899900,
    tags: ['vegano'],
  }),
];

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  mockBack.mockReset();
  m.menu.mockResolvedValue(ROWS);
  m.tags.mockResolvedValue(TAGS);
  m.mine.mockResolvedValue([]);
  jest.mocked(loadRestaurantHeader).mockResolvedValue({
    name: 'Cozinha do Servidor',
    neighborhood: 'Recife Antigo',
    coverPath: null,
  });
});

describe('Cardápio (US-35)', () => {
  it('mostra carregando e depois categorias, itens, preço em R$, tags e foto/marcador', async () => {
    let resolve: (r: MenuRow[]) => void = () => {};
    m.menu.mockReturnValue(new Promise((r) => (resolve = r)));
    await render(<MenuScreen />);
    expect(screen.getByLabelText('Carregando cardápio')).toBeTruthy();
    resolve(ROWS);

    expect(await screen.findByRole('header', { name: 'Entradas' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Pratos' })).toBeTruthy();
    expect(screen.getByText('R$ 24,90')).toBeTruthy();
    expect(screen.getByText('R$ 8.999,00')).toBeTruthy();
    expect(screen.getByText('Folhas e grãos')).toBeTruthy();
    expect(within(screen.getByTestId('menu-item-i1')).getByText('Sem glúten')).toBeTruthy();
    expect(
      within(screen.getByTestId('menu-item-i1')).getByTestId('menu-item-photo', H),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('menu-item-i2')).getByTestId('menu-item-placeholder', H),
    ).toBeTruthy();
    expect(
      screen.getByLabelText('Pastel Teste, 12 reais e 90 centavos. Etiquetas: Apimentado'),
    ).toBeTruthy();
    expect(
      screen.getByText('Informações do restaurante. Confirme alergias com a equipe.'),
    ).toBeTruthy();
    expect(screen.getByText('Atualizado em 20/12')).toBeTruthy();
    expect(await screen.findByText('Cozinha do Servidor')).toBeTruthy();
    expect(screen.queryByText('Cozinha Teste')).toBeNull();
    expect(m.menu).toHaveBeenCalledWith('r1');
  });

  it('cardápio vazio: "Cardápio ainda não disponível" e volta ao planejamento', async () => {
    m.menu.mockResolvedValue([]);
    await render(<MenuScreen />);
    expect(await screen.findByText('Cardápio ainda não disponível')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Compatível comigo' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar ao planejamento' }));
    expect(mockBack).toHaveBeenCalled();
  });

  it('erro na carga: mensagem + "Tentar novamente" recarrega', async () => {
    m.menu.mockRejectedValueOnce(new Error('rede'));
    await render(<MenuScreen />);
    expect(await screen.findByText('Não foi possível carregar o cardápio.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Salada Fictícia')).toBeTruthy();
    expect(m.menu).toHaveBeenCalledTimes(2);
  });

  it('puxar para atualizar recarrega; falha mantém os itens e avisa', async () => {
    await render(<MenuScreen />);
    await screen.findByText('Salada Fictícia');
    m.menu.mockRejectedValueOnce(new Error('rede'));
    const list = screen.getByTestId('menu-list');
    await act(async () => {
      await list.props.refreshControl.props.onRefresh();
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Salada Fictícia')).toBeTruthy();
    expect(m.menu).toHaveBeenCalledTimes(2);
  });

  it('item que a RPC não devolve (indisponível/oculto) não aparece', async () => {
    m.menu.mockResolvedValue([ROWS[0]!]);
    await render(<MenuScreen />);
    await screen.findByText('Salada Fictícia');
    expect(screen.queryByText('Pastel Teste')).toBeNull();
    expect(screen.queryByRole('header', { name: 'Pratos' })).toBeNull();
  });

  it('foto com erro cai no marcador ilustrado', async () => {
    await render(<MenuScreen />);
    const photo = await screen.findByTestId('menu-item-photo', H);
    await fireEvent(photo, 'error', { nativeEvent: { error: 'falha' } });
    expect(
      within(screen.getByTestId('menu-item-i1')).getByTestId('menu-item-placeholder', H),
    ).toBeTruthy();
  });
});

describe('Filtro "Compatível comigo" (US-36, C-8)', () => {
  it('sem consentimento/restrições (lista vazia) o filtro não aparece', async () => {
    m.mine.mockResolvedValue([]);
    await render(<MenuScreen />);
    await screen.findByText('Salada Fictícia');
    expect(screen.queryByRole('checkbox', { name: 'Compatível comigo' })).toBeNull();
    expect(screen.queryByText('Combina com suas restrições')).toBeNull();
  });

  it('falha ao ler as minhas restrições → sem filtro, cardápio continua', async () => {
    m.mine.mockRejectedValue(new Error('rede'));
    await render(<MenuScreen />);
    await screen.findByText('Salada Fictícia');
    expect(screen.queryByRole('checkbox', { name: 'Compatível comigo' })).toBeNull();
  });

  it('restrição sem tag no catálogo → sem filtro', async () => {
    m.mine.mockResolvedValue(['kosher']);
    await render(<MenuScreen />);
    await screen.findByText('Salada Fictícia');
    expect(screen.queryByRole('checkbox', { name: 'Compatível comigo' })).toBeNull();
  });

  it('liga/desliga: filtra pelos itens com TODAS as minhas tags, destaca e anuncia', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    m.mine.mockResolvedValue(['vegano', 'sem_gluten']);
    await render(<MenuScreen />);
    const chip = await screen.findByRole('checkbox', { name: 'Compatível comigo' });
    expect(chip).not.toBeChecked();
    expect(screen.queryByText('Combina com suas restrições')).toBeNull();

    await fireEvent.press(chip);
    expect(screen.getByRole('checkbox', { name: 'Compatível comigo' })).toBeChecked();
    expect(screen.getByText('Salada Fictícia')).toBeTruthy();
    expect(screen.queryByText('Pastel Teste')).toBeNull();
    // Moqueca só tem "vegano" (falta "sem glúten") → fora; categoria Pratos some
    expect(screen.queryByText('Moqueca Fictícia')).toBeNull();
    expect(screen.queryByRole('header', { name: 'Pratos' })).toBeNull();
    expect(screen.getByText('Combina com suas restrições')).toBeTruthy();
    expect(announce).toHaveBeenLastCalledWith('1 item combina com suas restrições');

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Compatível comigo' }));
    expect(screen.getByText('Pastel Teste')).toBeTruthy();
    expect(announce).toHaveBeenLastCalledWith('Mostrando o cardápio completo');
    announce.mockRestore();
  });

  it('nenhum item compatível: estado vazio com "Mostrar tudo"', async () => {
    m.mine.mockResolvedValue(['sem_gluten']);
    m.menu.mockResolvedValue([ROWS[1]!, ROWS[2]!]);
    await render(<MenuScreen />);
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Compatível comigo' }));
    expect(screen.getByText('Nenhum item com essas etiquetas')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Mostrar tudo' }));
    expect(screen.getByText('Pastel Teste')).toBeTruthy();
  });

  it('a tela só pede as MINHAS restrições: nenhum id de match/outra pessoa', async () => {
    m.mine.mockResolvedValue(['vegano']);
    await render(<MenuScreen />);
    await screen.findByRole('checkbox', { name: 'Compatível comigo' });
    expect(m.mine).toHaveBeenCalledWith();
    expect(screen.queryByText(/bom para os dois/i)).toBeNull();
  });
});

describe('GK33-1 e capa no cardápio (M10-B)', () => {
  it('deep link com nome falso: o cabeçalho mostra o nome do servidor', async () => {
    await render(<MenuScreen />);
    expect(await screen.findByText('Cozinha do Servidor')).toBeTruthy();
    expect(screen.queryByText('Cozinha Teste')).toBeNull();
    expect(loadRestaurantHeader).toHaveBeenCalledWith('r1');
  });

  it('sem restaurante no servidor (inativo/inexistente): só "Cardápio", sem nome da rota', async () => {
    jest.mocked(loadRestaurantHeader).mockResolvedValue(null);
    await render(<MenuScreen />);
    await screen.findByText('Salada Fictícia');
    expect(screen.queryByText('Cozinha Teste')).toBeNull();
  });

  it('capa ilustrada no topo quando não há foto', async () => {
    await render(<MenuScreen />);
    expect(await screen.findByTestId('menu-cover', H)).toBeTruthy();
    expect(screen.queryByTestId('menu-cover-photo', H)).toBeNull();
  });
});
