import { fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import LicensesScreen from '@/app/licenses';
import { FONT_LICENSE_TEXT, LICENSES } from '@/lib/licenses';

// QA60-2: as fontes OFL vão dentro do app; aviso de copyright e texto da licença precisam ir junto.
const mockBack = jest.fn();
jest.mock('expo-router', () => ({ router: { back: () => mockBack() } }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const REPO = resolve(__dirname, '../../../..');

describe('Licenças de terceiros', () => {
  it('o texto do app é cópia exata de assets/fonts/OFL.txt', () => {
    const file = readFileSync(resolve(REPO, 'apps/mobile/assets/fonts/OFL.txt'), 'utf8');
    expect(FONT_LICENSE_TEXT).toBe(file);
  });

  it('tem os dois avisos de copyright e a OFL-1.1', () => {
    expect(FONT_LICENSE_TEXT).toContain('Copyright 2022 The Bricolage Grotesque Project Authors');
    expect(FONT_LICENSE_TEXT).toContain('Copyright 2020 The Plus Jakarta Sans Project Authors');
    expect(FONT_LICENSE_TEXT).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });

  it('THIRD-PARTY-NOTICES.md cita as duas fontes', () => {
    const notices = readFileSync(resolve(REPO, 'THIRD-PARTY-NOTICES.md'), 'utf8');
    expect(notices).toMatch(/Bricolage Grotesque Project Authors/);
    expect(notices).toMatch(/Plus Jakarta Sans Project Authors/);
  });

  it('a tela "Licenças" mostra cada licença com título, texto integral e Voltar', async () => {
    await render(<LicensesScreen />);
    expect(screen.getByRole('header', { name: 'Licenças' })).toBeTruthy();
    expect(screen.getByRole('header', { name: LICENSES[0]!.title })).toBeTruthy();
    expect(screen.getByTestId('license-text').props.children).toBe(FONT_LICENSE_TEXT);
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(mockBack).toHaveBeenCalled();
  });
});
