import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { Button, IconButton } from '@/ui/Button';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  selectionAsync: jest.fn().mockResolvedValue(undefined),
  notificationAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));

const impact = Haptics.impactAsync as jest.Mock;

describe('Button', () => {
  beforeEach(() => impact.mockClear());

  it('primário chama onPress e não vibra por padrão (háptico é opt-in, GK #25 P3)', async () => {
    const onPress = jest.fn();
    await render(<Button title="Continuar" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(impact).not.toHaveBeenCalled();
  });

  it('háptico pedido explicitamente é disparado', async () => {
    await render(<Button title="Curtir" onPress={jest.fn()} haptics="light" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    expect(impact).toHaveBeenCalledWith('light');
  });

  it('ghost não vibra por padrão', async () => {
    const onPress = jest.fn();
    await render(<Button title="Pular" variant="ghost" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Pular' }));
    expect(onPress).toHaveBeenCalled();
    expect(impact).not.toHaveBeenCalled();
  });

  it('desabilitado expõe o estado e não dispara', async () => {
    const onPress = jest.fn();
    await render(<Button title="Salvar" onPress={onPress} disabled />);
    const btn = screen.getByRole('button', { name: 'Salvar' });
    expect(btn).toBeDisabled();
    await fireEvent.press(btn);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('carregando mantém o nome acessível, fica ocupado e não dispara', async () => {
    const onPress = jest.fn();
    await render(<Button title="Enviar" onPress={onPress} loading />);
    const btn = screen.getByRole('button', { name: 'Enviar' });
    expect(btn).toBeBusy();
    expect(btn).toBeDisabled();
    expect(screen.queryByText('Enviar')).toBeNull();
    await fireEvent.press(btn);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('falha do háptico não impede a ação', async () => {
    impact.mockImplementationOnce(() => {
      throw new Error('sem motor');
    });
    const onPress = jest.fn();
    await render(<Button title="Curtir" onPress={onPress} haptics="medium" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('o ícone não entra no nome acessível', async () => {
    await render(<Button title="Curtir" icon="heart" onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Curtir' })).toBeTruthy();
  });
});

describe('IconButton', () => {
  it('é encontrado pelo nome acessível e dispara', async () => {
    const onPress = jest.fn();
    await render(<IconButton icon="close" accessibilityLabel="Fechar" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Fechar' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('desabilitado não dispara', async () => {
    const onPress = jest.fn();
    await render(
      <IconButton icon="heart" accessibilityLabel="Curtir" onPress={onPress} disabled />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    expect(onPress).not.toHaveBeenCalled();
  });
});
