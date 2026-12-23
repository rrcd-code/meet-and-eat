import { act, fireEvent, render, screen } from '@testing-library/react-native';
import {
  COVER_SIGN_RETRY_MS,
  COVER_URL_TTL_S,
  coverRefreshDelay,
  loadRestaurantCovers,
  loadRestaurantHeader,
} from '@/lib/covers';
import { RestaurantCard } from '@/ui/RestaurantCard';
import { RestaurantCover } from '@/ui/RestaurantCover';

// M10-B: capa do restaurante no bucket PRIVADO, só por link assinado curto. Storage e RPC falsos;
// caminhos e links fictícios, nenhuma foto real (regra 9).
const mockSign = jest.fn();
const mockRpc = jest.fn();
const mockFrom = jest.fn();
const mockPublic = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: {
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: (...a: unknown[]) => mockSign(bucket, ...a),
        getPublicUrl: (...a: unknown[]) => mockPublic(bucket, ...a),
      }),
    },
    rpc: (...a: unknown[]) => mockRpc(...a),
    from: (...a: unknown[]) => mockFrom(...a),
  },
}));

const H = { includeHiddenElements: true };
const PATH = 'r1/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg';
const signed = (n: number) => ({ data: { signedUrl: `https://signed.invalid/${n}` }, error: null });
const photo = () => screen.queryByTestId('c-photo', H);

beforeEach(() => {
  jest.useRealTimers();
  mockSign.mockReset();
  mockRpc.mockReset();
  mockFrom.mockReset();
  mockPublic.mockReset();
});

describe('link assinado curto (M10A-03: ≤ 60 s)', () => {
  it('TTL ≤ 60 s (M10A-03) e renovação antes de vencer', () => {
    expect(COVER_URL_TTL_S).toBe(60);
    expect(COVER_URL_TTL_S).toBeLessThanOrEqual(60);
    expect(coverRefreshDelay(1_060_000, 1_000_000)).toBe(55_000);
    expect(coverRefreshDelay(1_000_000, 1_000_000)).toBe(0);
    expect(coverRefreshDelay(COVER_URL_TTL_S * 1000, 0)).toBeLessThan(COVER_URL_TTL_S * 1000);
  });

  it('cada link pedido vale ≤ 60 s; a renovação acontece antes de vencer; oculta some em ≤ 60 s', async () => {
    jest.useFakeTimers();
    mockSign
      .mockResolvedValueOnce(signed(1))
      .mockResolvedValueOnce({ data: null, error: new Error('Object not found') })
      .mockResolvedValue({ data: null, error: new Error('Object not found') });
    await render(<RestaurantCover id="r1" coverPath={PATH} testID="c" />);
    await act(async () => {});
    expect(photo()).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(COVER_URL_TTL_S * 1000 - 1); // ainda dentro da validade
    });
    // renovou antes de o 1º link vencer; recusada (oculta): a foto saiu da tela dentro dos 60 s
    expect(mockSign).toHaveBeenCalledTimes(2);
    expect(photo()).toBeNull();
    for (const call of mockSign.mock.calls) expect(call[2]).toBeLessThanOrEqual(60);
  });

  it('assina no bucket privado restaurant-covers; nunca usa URL pública', async () => {
    mockSign.mockResolvedValue(signed(1));
    await render(<RestaurantCover id="r1" coverPath={PATH} testID="c" />);
    expect(await screen.findByTestId('c-photo', H)).toBeTruthy();
    expect(mockSign).toHaveBeenCalledWith('restaurant-covers', PATH, 60);
    expect(mockPublic).not.toHaveBeenCalled();
    // QA #49 P3-3: só cache em memória (capa ocultada não fica gravada em disco)
    expect(photo()?.props.cachePolicy).toBe('memory');
  });

  it('QA #49 P3-2: 1ª assinatura falha (rede): tenta de novo uma vez e mostra a foto', async () => {
    jest.useFakeTimers();
    mockSign.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce(signed(1));
    await render(<RestaurantCover id="r1" coverPath={PATH} testID="c" />);
    await act(async () => {});
    expect(photo()).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(COVER_SIGN_RETRY_MS);
    });
    expect(mockSign).toHaveBeenCalledTimes(2);
    expect(photo()?.props.source[0].uri).toBe('https://signed.invalid/1');
  });

  it('capa oculta (sempre recusada): uma nova tentativa só, sem laço', async () => {
    jest.useFakeTimers();
    mockSign.mockResolvedValue({ data: null, error: new Error('Object not found') });
    await render(<RestaurantCover id="r1" coverPath={PATH} testID="c" />);
    // GK49-1 / QA #49 P3-R1: avança em passos, deixando cada assinatura recusada terminar (o
    // próximo timer só é agendado depois que a promessa resolve). Sem a guarda `failures++ === 0`
    // haveria uma chamada a cada passo e este teste falha.
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        jest.advanceTimersByTime(COVER_SIGN_RETRY_MS);
      });
      await act(async () => {});
    }
    expect(mockSign).toHaveBeenCalledTimes(2);
    expect(photo()).toBeNull();
  });

  it('renova o link antes de vencer enquanto montado; oculta no meio → volta à ilustrada', async () => {
    jest.useFakeTimers();
    mockSign.mockResolvedValueOnce(signed(1)).mockResolvedValueOnce(signed(2));
    await render(<RestaurantCover id="r1" coverPath={PATH} testID="c" />);
    await act(async () => {});
    expect(photo()?.props.source[0].uri).toBe('https://signed.invalid/1');
    await act(async () => {
      jest.advanceTimersByTime(55_000);
    });
    expect(mockSign).toHaveBeenCalledTimes(2);
    expect(photo()?.props.source[0].uri).toBe('https://signed.invalid/2');
    // o admin ocultou: a próxima assinatura é recusada pela RLS do Storage
    mockSign.mockResolvedValueOnce({ data: null, error: new Error('Object not found') });
    await act(async () => {
      jest.advanceTimersByTime(55_000);
    });
    expect(photo()).toBeNull();
    expect(screen.getByTestId('c', H)).toBeTruthy(); // a ilustrada continua
  });

  it('desmontar para a renovação (sem timer solto)', async () => {
    jest.useFakeTimers();
    mockSign.mockResolvedValue(signed(1));
    const r = await render(<RestaurantCover id="r1" coverPath={PATH} testID="c" />);
    await act(async () => {});
    await r.unmount();
    await act(async () => {
      jest.advanceTimersByTime(120_000);
    });
    expect(mockSign).toHaveBeenCalledTimes(1);
  });

  it('erro ao carregar a imagem: assina de novo UMA vez; se falhar de novo, ilustrada', async () => {
    mockSign.mockResolvedValueOnce(signed(1)).mockResolvedValueOnce(signed(2));
    await render(<RestaurantCover id="r1" coverPath={PATH} testID="c" />);
    await fireEvent(await screen.findByTestId('c-photo', H), 'error', {
      nativeEvent: { error: 'falha' },
    });
    await act(async () => {});
    expect(mockSign).toHaveBeenCalledTimes(2);
    expect(photo()?.props.source[0].uri).toBe('https://signed.invalid/2');
    await fireEvent(photo()!, 'error', { nativeEvent: { error: 'falha' } });
    expect(photo()).toBeNull();
    expect(mockSign).toHaveBeenCalledTimes(2);
  });

  it('sem caminho ou com rede fora: nada assinado/mostrado, sem quebrar', async () => {
    await render(<RestaurantCover id="r1" coverPath={null} testID="c" />);
    expect(mockSign).not.toHaveBeenCalled();
    mockSign.mockRejectedValue(new Error('rede'));
    await render(<RestaurantCover id="r1" coverPath={PATH} testID="c" />);
    await act(async () => {});
    expect(photo()).toBeNull();
  });
});

describe('cartão do planejamento (radio) com capa', () => {
  it('foto por cima, inicial some, rótulo e estado do rádio continuam', async () => {
    mockSign.mockResolvedValue(signed(1));
    await render(
      <RestaurantCard
        id="r1"
        name="Cozinha Teste"
        neighborhood="Boa Viagem"
        coverPath={PATH}
        selected
        onPress={jest.fn()}
      />,
    );
    expect(await screen.findByTestId('cover-r1-photo', H)).toBeTruthy();
    expect(screen.queryByText('C', H)).toBeNull();
    const radio = screen.getByRole('radio', { name: 'Cozinha Teste · Boa Viagem' });
    expect(radio.props.accessibilityState).toMatchObject({ selected: true, checked: true });
  });

  it('sem capa: a ilustrada com a inicial (UX-4)', async () => {
    await render(
      <RestaurantCard
        id="r1"
        name="Cozinha Teste"
        neighborhood="Boa Viagem"
        selected={false}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('C', H)).toBeTruthy();
    expect(screen.queryByTestId('cover-r1-photo', H)).toBeNull();
  });
});

describe('leituras do servidor', () => {
  it('get_restaurant_covers devolve só quem tem capa (máx. 100 ids)', async () => {
    mockRpc.mockResolvedValue({
      data: [
        { restaurant_id: 'r1', cover_path: PATH },
        { restaurant_id: 'r2', cover_path: null },
      ],
      error: null,
    });
    const ids = Array.from({ length: 120 }, (_, i) => `r${i}`);
    const map = await loadRestaurantCovers(ids);
    expect(mockRpc).toHaveBeenCalledWith('get_restaurant_covers', {
      p_restaurant_ids: ids.slice(0, 100),
    });
    expect([...map.entries()]).toEqual([['r1', PATH]]);
    expect(await loadRestaurantCovers([])).toEqual(new Map());
  });

  it('cabeçalho do cardápio: nome do servidor + capa; capa falhando não derruba o nome', async () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: async () => ({
        data: { id: 'r1', name: 'Cozinha do Servidor', neighborhood: 'Recife Antigo' },
        error: null,
      }),
    };
    mockFrom.mockReturnValue(chain);
    mockRpc.mockResolvedValue({ data: null, error: new Error('rede') });
    expect(await loadRestaurantHeader('r1')).toEqual({
      name: 'Cozinha do Servidor',
      neighborhood: 'Recife Antigo',
      coverPath: null,
    });
    expect(mockFrom).toHaveBeenCalledWith('restaurants');
  });
});
