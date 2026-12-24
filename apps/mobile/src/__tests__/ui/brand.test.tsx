import { render, screen, waitFor } from '@testing-library/react-native';
import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { Avatar } from '@/ui/Avatar';
import { BRAND_SYMBOL_ASPECT, BRAND_SYMBOL_XML } from '@/ui/brand-symbol.generated';
import { Card } from '@/ui/Card';
import { EmptyState } from '@/ui/EmptyState';
import { foodBlocks } from '@/ui/FoodProfileBlocks';
import { BrandLoading, PlatePlaceholder, PlateScene, type PlateVariant } from '@/ui/Illustrations';
import { BrandSymbol, Logo } from '@/ui/Logo';
import { PhotoCarousel } from '@/ui/PhotoCarousel';
import { ScoreBadge } from '@/ui/ScoreBadge';
import {
  colors,
  espaco,
  fonts,
  marcaType,
  palette,
  raio,
  shadows,
  themes,
  type,
  type BrandColors,
} from '@/ui/theme';

// M12-A (D-35, marca PROPOSTA): tokens aplicados, palavra-marca, ilustrações e substituto da foto.
const REPO = resolve(__dirname, '../../../../..');
const SCRIPT = resolve(REPO, 'scripts/brand-assets.mjs');
const tokens = JSON.parse(readFileSync(resolve(REPO, 'docs/BRAND/tokens.json'), 'utf8')) as {
  color: { tokens: { name: string; value: { dark: string; light: string } }[] };
  type: {
    groups: { styles: { name: string; fontSize: string; lineHeight: string }[] }[];
  };
  spacing: { tokens: { name: string; value: string }[] };
  radius: { tokens: { name: string; value: string }[] };
};

const camel = (s: string) => s.replace(/-(\w)/g, (_m, c: string) => c.toUpperCase());
const px = (v: string) => Number(v.replace('px', ''));
const flat = (s: unknown) => StyleSheet.flatten(s as never) as Record<string, unknown>;

describe('Tokens do app = docs/BRAND/tokens.json', () => {
  it.each(tokens.color.tokens.map((t) => [t.name, t.value] as const))(
    'cor %s igual nos temas Noite e Dia',
    (name, value) => {
      const key = camel(name) as keyof BrandColors;
      expect(themes.noite[key]).toBe(value.dark);
      expect(themes.dia[key]).toBe(value.light);
    },
  );

  it('o app usa o tema Noite (escuro) por padrão', () => {
    expect(palette).toBe(themes.noite);
    expect(colors.background).toBe('#0E0C0B');
    expect(colors.surface).toBe(themes.noite.superficie);
    expect(colors.surface2).toBe(themes.noite.superficie2);
    expect(colors.text).toBe(themes.noite.tinta);
    expect(colors.muted).toBe(themes.noite.tintaSuave);
    expect(colors.primary).toBe(themes.noite.brasa);
    expect(colors.primaryText).toBe(themes.noite.sobreBrasa);
    expect(colors.success).toBe(themes.noite.mare);
  });

  it('espaçamentos e raios da marca', () => {
    for (const t of tokens.spacing.tokens) {
      const n = Number(t.name.replace('espaco-', '')) as keyof typeof espaco;
      expect(espaco[n]).toBe(px(t.value));
    }
    for (const t of tokens.radius.tokens) {
      const k = t.name.replace('raio-', '') as keyof typeof raio;
      expect(raio[k]).toBe(px(t.value));
    }
  });

  it('estilos tipográficos da marca (tamanho e entrelinha)', () => {
    for (const g of tokens.type.groups) {
      for (const st of g.styles) {
        const k = camel(st.name) as keyof typeof marcaType;
        expect(marcaType[k].fontSize).toBe(px(st.fontSize));
        expect(marcaType[k].lineHeight).toBe(px(st.lineHeight));
      }
    }
  });

  it('fontes: Bricolage Grotesque no display, Plus Jakarta Sans no texto', () => {
    expect(fonts.display).toMatch(/^BricolageGrotesque_/);
    for (const f of [fonts.regular, fonts.medium, fonts.semibold, fonts.bold]) {
      expect(f).toMatch(/^PlusJakartaSans_/);
    }
    expect(marcaType.marca.fontFamily).toBe(fonts.display);
    expect(marcaType.corpo.fontFamily).toBe(fonts.regular);
  });

  it('corpo nunca abaixo de 16 e legendas/metadados em 14 (exceto o selo de 13)', () => {
    expect(type.body.fontSize).toBeGreaterThanOrEqual(16);
    expect(type.bodyStrong.fontSize).toBeGreaterThanOrEqual(16);
    expect(type.caption.fontSize).toBe(14);
    expect(type.small.fontSize).toBe(14);
    for (const [name, st] of Object.entries(type)) {
      if (name === 'selo') continue;
      expect(st.fontSize).toBeGreaterThanOrEqual(14);
    }
  });

  it('sem sombras: profundidade só pela troca de superfícies', () => {
    for (const s of Object.values(shadows)) expect(s).toEqual({});
  });
});

describe('Marca no app', () => {
  it('palavra-marca "Meet & Eat." em display 800 com o ponto em brasa', async () => {
    await render(<Logo size={32} />);
    expect(screen.getByRole('image', { name: 'Meet & Eat' })).toBeTruthy();
    const word = screen.getByTestId('wordmark');
    expect(flat(word.props.style).fontFamily).toBe('BricolageGrotesque_800ExtraBold');
    expect(flat(screen.getByTestId('wordmark-dot').props.style).color).toBe(palette.brasa);
    expect(screen.queryByTestId('brand-symbol')).toBeNull(); // cabeçalho: só a palavra
  });

  it('o símbolo vem de um único SVG (docs/BRAND) gerado por scripts/brand-assets.mjs', async () => {
    const svg = readFileSync(resolve(REPO, 'docs/BRAND/meet-and-eat-simbolo.svg'), 'utf8');
    const norm = (s: string) =>
      s
        .replace(/\s(width|height)="[^"]*"/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    expect(BRAND_SYMBOL_XML).toBe(norm(svg));
    expect(BRAND_SYMBOL_ASPECT).toBe(1.5);
    await render(<Logo showSymbol />);
    expect(screen.getByTestId('brand-symbol', { includeHiddenElements: true })).toBeTruthy();
  });

  // QA60-1: todo ativo da marca sai do SVG do símbolo — trocar o símbolo troca tudo
  it('ícones, splash, favicon e variantes estão em dia com o SVG do símbolo (--check)', () => {
    expect(() =>
      execFileSync(process.execPath, [SCRIPT, '--check'], { cwd: REPO, stdio: 'pipe' }),
    ).not.toThrow();
  }, 60000);

  it('com outro símbolo, todo ativo derivado muda (nenhum é desenhado à parte)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'simbolo-'));
    try {
      const original = readFileSync(resolve(REPO, 'docs/BRAND/meet-and-eat-simbolo.svg'), 'utf8');
      const alt = join(dir, 'alt.svg');
      writeFileSync(alt, original.replace(/#F26B4B/gi, '#00FF00').replace(/#F6EFE6/gi, '#0000FF'));
      const out = join(dir, 'out');
      execFileSync(process.execPath, [SCRIPT, '--symbol', alt, '--out', out], {
        cwd: REPO,
        stdio: 'pipe',
      });
      const derived = [
        'apps/mobile/assets/icon.png',
        'apps/mobile/assets/favicon.png',
        'apps/mobile/assets/android-icon-foreground.png',
        'apps/mobile/assets/splash-icon.png',
        'apps/mobile/src/ui/brand-symbol.generated.ts',
        'docs/BRAND/meet-and-eat-icone-app.svg',
        'docs/BRAND/meet-and-eat-simbolo-claro.svg',
      ];
      for (const rel of derived) {
        const same = readFileSync(join(out, rel)).equals(readFileSync(resolve(REPO, rel)));
        expect([rel, same]).toEqual([rel, false]);
      }
      // o monocromático só tem forma (tudo branco): muda quando a forma muda, não com a cor
      expect(existsSync(join(out, 'apps/mobile/assets/android-icon-monochrome.png'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);

  it('os outros SVGs de docs/BRAND são gerados (só o símbolo é desenhado à mão)', () => {
    const svgs = readdirSync(resolve(REPO, 'docs/BRAND')).filter(
      (f) => f.endsWith('.svg') && f !== 'meet-and-eat-simbolo.svg',
    );
    expect(svgs.length).toBeGreaterThan(0);
    for (const f of svgs) {
      expect(readFileSync(resolve(REPO, 'docs/BRAND', f), 'utf8')).toMatch(
        /^<!-- GERADO por scripts\/brand-assets\.mjs/,
      );
    }
  });

  it('o símbolo é decorativo (o nome acessível fica na palavra-marca)', async () => {
    await render(<BrandSymbol size={24} />);
    expect(screen.getByTestId('brand-symbol', { includeHiddenElements: true }).props).toMatchObject(
      { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' },
    );
  });

  it('app.json: ícone, adaptive icon e splash da marca sobre carvão', () => {
    const app = JSON.parse(readFileSync(resolve(REPO, 'apps/mobile/app.json'), 'utf8')).expo;
    expect(app.userInterfaceStyle).toBe('dark');
    expect(app.android.adaptiveIcon.backgroundColor).toBe('#0E0C0B');
    const splash = app.plugins.find(
      (p: unknown) => Array.isArray(p) && p[0] === 'expo-splash-screen',
    );
    expect(splash[1]).toMatchObject({
      image: './assets/splash-icon.png',
      backgroundColor: '#0E0C0B',
    });
  });
});

describe('Ilustrações de prato (estados vazios e espera)', () => {
  it.each<PlateVariant>(['descobrir', 'matches', 'conversa', 'erro'])(
    'cena "%s" renderiza e é escondida do leitor de tela',
    async (variant) => {
      await render(<PlateScene variant={variant} />);
      const el = screen.getByTestId(`plate-scene-${variant}`, { includeHiddenElements: true });
      expect(el.props.accessibilityElementsHidden).toBe(true);
    },
  );

  it('EmptyState com ilustração mostra a cena, título como cabeçalho e uma ação', async () => {
    await render(
      <EmptyState
        icon="restaurant-outline"
        illustration="descobrir"
        title="Ninguém por perto agora"
        text="Volte mais tarde."
        action={{ label: 'Atualizar', onPress: jest.fn() }}
      />,
    );
    expect(
      screen.getByTestId('plate-scene-descobrir', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Ninguém por perto agora' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeTruthy();
  });

  it('espera da marca: anunciada como "Carregando" e parada com "Remover animações"', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(<BrandLoading />);
    const el = screen.getByRole('progressbar', { name: 'Carregando' });
    expect(el.props.accessibilityState).toMatchObject({ busy: true });
    expect(screen.getByText('Arrumando a mesa…')).toBeTruthy();
    await waitFor(() => expect(AccessibilityInfo.isReduceMotionEnabled).toHaveBeenCalled());
  });
});

describe('Substituto ilustrado da foto (sem "bloco de letra")', () => {
  function initialsStyle(testID = 'plate-placeholder') {
    return flat(
      screen.getByTestId(`${testID}-initials`, { includeHiddenElements: true }).props.style,
    );
  }

  it('prato com iniciais em display e tamanho moderado', async () => {
    await render(
      <View style={{ width: 360, height: 450 }}>
        <PlatePlaceholder name="Marina Calado" size={360} />
      </View>,
    );
    const st = initialsStyle();
    expect(st.fontFamily).toBe(fonts.display);
    expect(st.fontSize).toBeLessThanOrEqual(56); // antes: letra de 96–112 sobre um bloco liso
    expect(screen.getByText('MC', { includeHiddenElements: true })).toBeTruthy();
  });

  it('perfil sem fotos: carrossel mostra o prato, não a letra gigante', async () => {
    await render(<PhotoCarousel photos={[]} name="Marina Calado" />);
    expect(screen.getByLabelText('Marina Calado, sem fotos')).toBeTruthy();
    expect(screen.getByTestId('plate-placeholder', { includeHiddenElements: true })).toBeTruthy();
    expect(initialsStyle().fontSize).toBeLessThanOrEqual(56);
  });

  it('avatar sem foto usa o prato (iniciais decorativas, nome acessível no avatar)', async () => {
    await render(<Avatar name="Rafa Moura" size={96} />);
    expect(screen.getByRole('image', { name: 'Foto de Rafa Moura' })).toBeTruthy();
    expect(initialsStyle().fontSize).toBe(25);
  });
});

describe('Hierarquia visual', () => {
  it('cartão em superficie; aninhado em superficie-2', async () => {
    await render(
      <Card testID="c1">
        <Card testID="c2" tone="nested">
          <View />
        </Card>
      </Card>,
    );
    expect(flat(screen.getByTestId('c1').props.style).backgroundColor).toBe(colors.surface);
    expect(flat(screen.getByTestId('c2').props.style).backgroundColor).toBe(colors.surface2);
  });

  it('chip "em comum" com borda brasa e texto tinta', async () => {
    await render(
      <View>
        {foodBlocks(
          {
            cuisines: [
              { key: 'japonesa', label: 'Japonesa', common: true },
              { key: 'nordestina', label: 'Nordestina', common: false },
            ],
          },
          false,
        )}
      </View>,
    );
    const chip = flat(screen.getAllByTestId('food-item-common')[0]!.props.style);
    expect(chip.borderColor).toBe(palette.brasa);
  });

  it('selo de afinidade em maré (fundo maré 20%, texto maré)', async () => {
    await render(<ScoreBadge score={82} />);
    const badge = flat(screen.getByLabelText('Compatibilidade de 82 por cento').props.style);
    expect(badge.backgroundColor).toBe(colors.successSoft);
    expect(flat(screen.getByText('82%').props.style).color).toBe(palette.mare);
  });
});
