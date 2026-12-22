import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { pressedStyle } from '@/ui/Button';
import { cardRotation, SWIPE, SwipeDeck, swipeDecision } from '@/ui/SwipeDeck';

describe('SwipeDeck — regras do gesto', () => {
  const W = 400;

  it('abaixo do limiar e sem velocidade volta ao centro (null)', () => {
    expect(swipeDecision(W * SWIPE.distance - 1, 100, W)).toBeNull();
    expect(swipeDecision(-60, -200, W)).toBeNull();
  });

  it('além do limiar decide pela direção: direita curte, esquerda passa', () => {
    expect(swipeDecision(W * 0.4, 0, W)).toBe('like');
    expect(swipeDecision(-W * 0.4, 0, W)).toBe('pass');
  });

  it('arremesso rápido conta mesmo com pouco deslocamento, mas não ao contrário', () => {
    expect(swipeDecision(60, 1500, W)).toBe('like');
    expect(swipeDecision(-60, -1500, W)).toBe('pass');
    expect(swipeDecision(60, -1500, W)).toBeNull();
    expect(swipeDecision(10, 2000, W)).toBeNull();
  });

  it('rotação limitada a ±12° e zerada com "reduzir movimento"', () => {
    expect(cardRotation(W, W, false)).toBe(12);
    expect(cardRotation(-2 * W, W, false)).toBe(-12);
    expect(cardRotation(W / 2, W, false)).toBe(6);
    expect(cardRotation(W, W, true)).toBe(0);
  });

  it('renderiza o cartão do topo e o de trás oculto do leitor de tela', async () => {
    await render(
      <GestureHandlerRootView>
        <SwipeDeck
          topKey="a"
          top={<Text>Topo</Text>}
          behind={<Text>Atrás</Text>}
          onSwipe={jest.fn()}
          reducedMotion={false}
        />
      </GestureHandlerRootView>,
    );
    expect(screen.getByText('Topo')).toBeTruthy();
    expect(screen.queryByText('Atrás')).toBeNull();
    expect(screen.getByText('Atrás', { includeHiddenElements: true })).toBeTruthy();
    // carimbos são decorativos
    expect(screen.queryByText('QUERO')).toBeNull();
  });
});

describe('Button — pressionar com "reduzir movimento" (GK #25 P3)', () => {
  it('sem redução: opacidade + escala; com redução: só opacidade', () => {
    expect(pressedStyle(false)).toMatchObject({ transform: [{ scale: 0.98 }] });
    expect(pressedStyle(true)).not.toHaveProperty('transform');
    expect(pressedStyle(true)).toMatchObject({ opacity: 0.85 });
  });
});
