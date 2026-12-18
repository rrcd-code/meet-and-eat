import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated, Text } from 'react-native';
import { EmptyState } from '@/ui/EmptyState';
import { Header } from '@/ui/Header';
import { Sheet } from '@/ui/Sheet';
import { Skeleton, SkeletonGroup } from '@/ui/Skeleton';
import { ErrorText, Toast } from '@/ui/Toast';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: {},
}));

describe('EmptyState', () => {
  it('mostra título, texto e ação', async () => {
    const onPress = jest.fn();
    await render(
      <EmptyState
        icon="restaurant-outline"
        title="Por enquanto é só"
        text="Volte mais tarde."
        action={{ label: 'Atualizar', onPress }}
      />,
    );
    expect(screen.getByRole('header', { name: 'Por enquanto é só' })).toBeTruthy();
    expect(screen.getByText('Volte mais tarde.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Atualizar' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('sem ação não mostra botão', async () => {
    await render(<EmptyState icon="chatbubbles-outline" title="Vazio" text="Nada aqui." />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Header', () => {
  it('título é cabeçalho e "Voltar" aparece com onBack', async () => {
    const onBack = jest.fn();
    await render(<Header title="Planejar encontro" subtitle="com Bia" onBack={onBack} />);
    expect(screen.getByRole('header', { name: 'Planejar encontro' })).toBeTruthy();
    expect(screen.getByText('com Bia')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('sem onBack não há botão de voltar', async () => {
    await render(<Header title="Matches" />);
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });
});

describe('Skeleton', () => {
  it('grupo é anunciado uma vez como "Carregando" e os blocos ficam ocultos', async () => {
    await render(<SkeletonGroup variant="list" />);
    expect(screen.getByRole('progressbar', { name: 'Carregando' })).toBeTruthy();
    expect(screen.queryAllByTestId('skeleton')).toHaveLength(0);
    expect(
      screen.getAllByTestId('skeleton', { includeHiddenElements: true }).length,
    ).toBeGreaterThan(0);
  });

  it('respeita "reduzir movimento": o pulso para quando a preferência está ativa', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const anims: { start: jest.Mock; stop: jest.Mock }[] = [];
    const loop = jest.spyOn(Animated, 'loop').mockImplementation(() => {
      const a = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
      anims.push(a);
      return a as unknown as Animated.CompositeAnimation;
    });
    await render(<Skeleton />);
    await act(async () => {});
    // todo loop iniciado (antes da leitura da preferência) foi parado; nenhum novo começou depois
    expect(anims.every((a) => a.stop.mock.calls.length > 0)).toBe(true);
    loop.mockRestore();
  });

  it('sem "reduzir movimento" o pulso fica ativo', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    const anims: { start: jest.Mock; stop: jest.Mock }[] = [];
    const loop = jest.spyOn(Animated, 'loop').mockImplementation(() => {
      const a = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
      anims.push(a);
      return a as unknown as Animated.CompositeAnimation;
    });
    await render(<Skeleton />);
    await act(async () => {});
    expect(anims.length).toBeGreaterThan(0);
    expect(anims.at(-1)?.start).toHaveBeenCalled();
    expect(anims.at(-1)?.stop).not.toHaveBeenCalled();
    loop.mockRestore();
  });
});

describe('Sheet', () => {
  it('mostra título e fecha pelo botão', async () => {
    const onClose = jest.fn();
    await render(
      <Sheet visible title="Filtros" onClose={onClose}>
        <Text>Raio</Text>
      </Sheet>,
    );
    expect(screen.getByRole('header', { name: 'Filtros' })).toBeTruthy();
    expect(screen.getByText('Raio')).toBeTruthy();
    const closeButtons = screen.getAllByRole('button', { name: 'Fechar' });
    await fireEvent.press(closeButtons[closeButtons.length - 1]!);
    expect(onClose).toHaveBeenCalled();
  });

  it('oculto não renderiza o conteúdo', async () => {
    await render(
      <Sheet visible={false} title="Filtros" onClose={jest.fn()}>
        <Text>Raio</Text>
      </Sheet>,
    );
    expect(screen.queryByText('Raio')).toBeNull();
  });
});

describe('Toast e ErrorText', () => {
  afterEach(() => jest.useRealTimers());

  it('erro é alerta e some após o tempo', async () => {
    jest.useFakeTimers();
    const onHide = jest.fn();
    await render(
      <Toast message="Não foi possível enviar." tone="error" onHide={onHide} duration={1000} />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Não foi possível enviar/);
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(onHide).toHaveBeenCalled();
  });

  it('sucesso não é alerta e sem mensagem não renderiza', async () => {
    const { rerender } = await render(<Toast message="Proposta enviada" tone="success" />);
    expect(screen.getByText('Proposta enviada')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    await rerender(<Toast message={null} />);
    expect(screen.queryByText('Proposta enviada')).toBeNull();
  });

  it('ErrorText é alerta com o texto', async () => {
    await render(<ErrorText>Confira o e-mail.</ErrorText>);
    expect(screen.getByRole('alert')).toHaveTextContent(/Confira o e-mail/);
  });
});
