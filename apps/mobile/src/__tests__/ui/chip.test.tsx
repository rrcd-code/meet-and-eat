import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, resolve } from 'path';
import { StyleSheet, Text } from 'react-native';
import { Chip } from '@/ui/Chip';
import { Field, Section } from '@/ui/components';
import { colors } from '@/ui/theme';

const flat = (s: unknown) => (StyleSheet.flatten(s as never) ?? {}) as Record<string, unknown>;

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

  // M14-A2 (D-45): M14-29 e M14-30 — os pares de cor estão medidos em ui/contrast.test.ts
  it('não selecionado: fundo superficie-controle, borda contorno visível, texto tinta, sem check', async () => {
    await render(<Chip label="Brunch" selected={false} onPress={jest.fn()} />);
    const chip = screen.getByRole('checkbox', { name: 'Brunch' });
    const s = flat(chip.props.style);
    expect(s.backgroundColor).toBe(colors.chipBg);
    expect(s.borderColor).toBe(colors.controlBorder);
    expect(s.borderWidth).toBeGreaterThanOrEqual(1);
    expect(flat(screen.getByText('Brunch').props.style).color).toBe(colors.text);
    expect(within(chip).queryByTestId('chip-check')).toBeNull();
  });

  it('selecionado: laranja sólido, texto e check sobre-selecionado (estado não depende só da cor)', async () => {
    await render(<Chip label="Brunch" selected onPress={jest.fn()} />);
    const chip = screen.getByRole('checkbox', { name: 'Brunch' });
    const s = flat(chip.props.style);
    expect(s.backgroundColor).toBe(colors.chipSelectedBg);
    expect(s.borderColor).toBe(colors.chipSelectedBg);
    expect(flat(screen.getByText('Brunch').props.style).color).toBe(colors.chipSelectedText);
    expect(within(chip).getByTestId('chip-check')).toBeTruthy();
  });
});

describe('Section e campo (M14-A2, M14-31)', () => {
  it('a área tem fundo superficie-controle, diferente do fundo da tela', async () => {
    await render(
      <Section label="Área sintética">
        <Text>conteúdo</Text>
      </Section>,
    );
    // a raiz renderizada é a própria View da área
    const root = screen.toJSON();
    const s = flat(root && !Array.isArray(root) ? root.props.style : null);
    expect(s.backgroundColor).toBe(colors.areaBg);
    expect(s.backgroundColor).not.toBe(colors.background);
  });

  it('o campo usa o fundo de controle (superficie-controle) com borda contorno', async () => {
    await render(<Field label="Nome" value="" onChangeText={jest.fn()} />);
    const input = flat(screen.getByLabelText('Nome').props.style);
    expect(input.backgroundColor).toBe(colors.chipBg);
    expect(input.borderColor).toBe(colors.controlBorder);
  });
});

describe('M14-31 — nenhuma área de controles (Section) dentro de cartão (Card)', () => {
  /** Varre os .tsx de src/app e src/ui e acompanha a profundidade de <Card>…</Card>. */
  it('nenhum <Section> aparece entre <Card …> e </Card>', () => {
    const root = resolve(__dirname, '../..');
    const files = ['app', 'ui'].flatMap((d) => walk(resolve(root, d)));
    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      let depth = 0;
      for (const m of src.matchAll(/<Card\b[^>]*?(\/?)>|<\/Card>|<Section\b/g)) {
        if (m[0].startsWith('</Card')) depth -= 1;
        else if (m[0].startsWith('<Card')) depth += m[1] === '/' ? 0 : 1;
        else if (depth > 0) offenders.push(relative(root, f));
      }
    }
    expect(files.length).toBeGreaterThan(20);
    expect(offenders).toEqual([]);
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.tsx') ? [p] : [];
  });
}
