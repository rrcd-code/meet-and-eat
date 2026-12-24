import { fireEvent, render, screen } from '@testing-library/react-native';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';
import LicensesScreen from '@/app/licenses';
import { FONT_LICENSE_TEXT, ICON_LICENSE_TEXT, LICENSES } from '@/lib/licenses';

// QA60-2: as fontes OFL vão dentro do app; aviso de copyright e texto da licença precisam ir junto.
const mockBack = jest.fn();
jest.mock('expo-router', () => ({ router: { back: () => mockBack() } }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const REPO = resolve(__dirname, '../../../..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === '__tests__' ? [] : sourceFiles(full);
    return /\.tsx?$/.test(name) ? [full] : [];
  });
}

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

  it('ícones (GK60-4): o texto MIT inclui o LICENSE de @expo/vector-icons e o aviso da Ionicons', () => {
    const pkgLicense = readFileSync(require.resolve('@expo/vector-icons/LICENSE'), 'utf8');
    expect(ICON_LICENSE_TEXT).toContain(pkgLicense);
    expect(ICON_LICENSE_TEXT).toContain('Copyright (c) 2015-present Ionic');
    const notices = readFileSync(resolve(REPO, 'THIRD-PARTY-NOTICES.md'), 'utf8');
    expect(notices).toMatch(/Ionicons/);
    expect(notices).toMatch(/Joel Arvidsson/);
  });

  it('GK60-1/GK60-4: fontes e ícones entram só por subcaminho (o export leva só o que o app usa)', () => {
    const rootImport = /from '(@expo\/vector-icons|@expo-google-fonts\/[a-z-]+)'/;
    const offenders = sourceFiles(resolve(REPO, 'apps/mobile/src')).filter((f) =>
      rootImport.test(readFileSync(f, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it('a tela "Licenças" mostra cada licença com título, texto integral e Voltar', async () => {
    await render(<LicensesScreen />);
    expect(screen.getByRole('header', { name: 'Licenças' })).toBeTruthy();
    for (const l of LICENSES) expect(screen.getByRole('header', { name: l.title })).toBeTruthy();
    expect(screen.getAllByTestId('license-text').map((t) => t.props.children)).toEqual([
      FONT_LICENSE_TEXT,
      ICON_LICENSE_TEXT,
    ]);
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(mockBack).toHaveBeenCalled();
  });
});
