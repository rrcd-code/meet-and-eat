import { createScrollRetry } from '@/lib/scroll-retry';

// QA #54 P3-1: nova tentativa do scrollToIndex uma vez por índice, sem laço, com timer cancelável.
describe('createScrollRetry', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const setup = () => {
    const t = { scrollToOffset: jest.fn(), scrollToIndex: jest.fn() };
    return { t, r: createScrollRetry(() => t, 120) };
  };

  it('chega perto pelo tamanho médio e tenta de novo depois do atraso', () => {
    const { t, r } = setup();
    r.onFailed({ index: 5, averageItemLength: 40 });
    expect(t.scrollToOffset).toHaveBeenCalledWith(200);
    expect(t.scrollToIndex).not.toHaveBeenCalled();
    jest.advanceTimersByTime(120);
    expect(t.scrollToIndex).toHaveBeenCalledWith(5);
  });

  it('se a segunda tentativa também falhar, não agenda outra (sem laço)', () => {
    const { t, r } = setup();
    r.onFailed({ index: 5, averageItemLength: 40 });
    jest.advanceTimersByTime(120);
    r.onFailed({ index: 5, averageItemLength: 40 }); // a tentativa falhou de novo
    jest.advanceTimersByTime(1000);
    expect(t.scrollToIndex).toHaveBeenCalledTimes(1);
    expect(t.scrollToOffset).toHaveBeenCalledTimes(2);
  });

  it('um pedido novo (reset) pode tentar de novo', () => {
    const { t, r } = setup();
    r.onFailed({ index: 5, averageItemLength: 40 });
    jest.advanceTimersByTime(120);
    r.reset();
    r.onFailed({ index: 5, averageItemLength: 40 });
    jest.advanceTimersByTime(120);
    expect(t.scrollToIndex).toHaveBeenCalledTimes(2);
  });

  it('cancel (sair da tela) limpa o timer pendente', () => {
    const { t, r } = setup();
    r.onFailed({ index: 3, averageItemLength: 40 });
    r.cancel();
    jest.advanceTimersByTime(1000);
    expect(t.scrollToIndex).not.toHaveBeenCalled();
  });

  it('sem lista (desmontada), não quebra', () => {
    const r = createScrollRetry(() => null, 120);
    r.onFailed({ index: 1, averageItemLength: 10 });
    expect(() => jest.advanceTimersByTime(200)).not.toThrow();
  });
});
