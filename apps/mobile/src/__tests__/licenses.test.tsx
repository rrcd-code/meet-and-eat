import { fireEvent, render, screen } from '@testing-library/react-native';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';
import LicensesScreen from '@/app/licenses';
import {
  FONT_LICENSE_TEXT,
  IONICONS_LICENSE_TEXT,
  LICENSES,
  VECTOR_ICONS_LICENSE_TEXT,
} from '@/lib/licenses';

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

  it('ícones (GK60-4, QA61-1/2): os textos MIT do app são cópias exatas dos LICENSE versionados', () => {
    const ionicons = readFileSync(
      resolve(REPO, 'apps/mobile/assets/fonts/IONICONS-LICENSE.txt'),
      'utf8',
    );
    const vectorIcons = readFileSync(
      resolve(REPO, 'apps/mobile/assets/fonts/EXPO-VECTOR-ICONS-LICENSE.txt'),
      'utf8',
    );
    expect(IONICONS_LICENSE_TEXT).toBe(ionicons);
    expect(IONICONS_LICENSE_TEXT).toContain('Copyright (c) 2015-present Ionic (http://ionic.io/)');
    expect(VECTOR_ICONS_LICENSE_TEXT).toBe(vectorIcons);
    // a cópia versionada do @expo/vector-icons continua igual à do pacote instalado
    expect(vectorIcons).toBe(readFileSync(require.resolve('@expo/vector-icons/LICENSE'), 'utf8'));
  });

  it('THIRD-PARTY-NOTICES.md traz o texto integral das duas licenças de ícones', () => {
    const notices = readFileSync(resolve(REPO, 'THIRD-PARTY-NOTICES.md'), 'utf8');
    expect(notices).toContain('```text\n' + IONICONS_LICENSE_TEXT + '```');
    expect(notices).toContain('```text\n' + VECTOR_ICONS_LICENSE_TEXT + '```');
  });

  it('GK60-1/GK60-4, QA61-4: fontes e ícones entram só por subcaminho (o export leva só o que o app usa)', () => {
    // pega `from '…'`, `import '…'`, `require('…')` e `import('…')`, com aspas simples, duplas ou crase
    const rootSpecifier = String.raw`(?:@expo\/vector-icons|@expo-google-fonts\/[a-z-]+)`;
    const rootImport = new RegExp(
      String.raw`(?:\bfrom\s*|\bimport\s*|\brequire\s*\(\s*|\bimport\s*\(\s*)(['"\x60])` +
        rootSpecifier +
        String.raw`\1`,
    );
    for (const bad of [
      `import { Ionicons } from '@expo/vector-icons';`,
      `import { Ionicons } from "@expo/vector-icons";`,
      `import '@expo/vector-icons';`,
      `const { Ionicons } = require('@expo/vector-icons');`,
      `const m = require( "@expo-google-fonts/plus-jakarta-sans" );`,
      `const m = await import('@expo-google-fonts/bricolage-grotesque');`,
    ])
      expect(rootImport.test(bad)).toBe(true);
    for (const ok of [
      `import Ionicons from '@expo/vector-icons/Ionicons';`,
      `import { X } from "@expo-google-fonts/plus-jakarta-sans/400Regular";`,
      `require('@expo/vector-icons/Ionicons');`,
    ])
      expect(rootImport.test(ok)).toBe(false);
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
      IONICONS_LICENSE_TEXT,
      VECTOR_ICONS_LICENSE_TEXT,
    ]);
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(mockBack).toHaveBeenCalled();
  });
});
