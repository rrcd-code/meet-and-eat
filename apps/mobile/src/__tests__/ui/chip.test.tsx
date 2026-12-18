import { fireEvent, render, screen } from '@testing-library/react-native';
import { Chip } from '@/ui/Chip';

jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn().mockResolvedValue(undefined) }));

describe('Chip', () => {
  it('múltipla escolha usa checkbox com estado marcado', async () => {
    const onPress = jest.fn();
    await render(<Chip label="Japonesa" emoji="🍣" selected onPress={onPress} />);
    const chip = screen.getByRole('checkbox', { name: 'Japonesa' });
    expect(chip).toBeChecked();
    await fireEvent.press(chip);
    expect(onPress).toHaveBeenCalled();
  });

  it('escolha única usa radio; o emoji não entra no nome acessível', async () => {
    await render(<Chip label="Moderado" emoji="💰" single selected={false} onPress={jest.fn()} />);
    const chip = screen.getByRole('radio', { name: 'Moderado' });
    expect(chip).not.toBeSelected();
  });

  it('desabilitado não dispara', async () => {
    const onPress = jest.fn();
    await render(<Chip label="Italiana" selected={false} disabled onPress={onPress} />);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Italiana' }));
    expect(onPress).not.toHaveBeenCalled();
  });
});
