/**
 * M14-A2 (QA69-7) — auditoria de contraste por render. Em vez de uma lista fixa de pares, cada tela
 * ou composição é renderizada e a árvore é percorrida: todo texto visível é medido contra o fundo
 * sólido mais próximo (≥4,5:1; ≥3:1 para texto grande e ícones), todo controle com borda é medido
 * contra o fundo onde está (≥3:1) e nenhuma área de controles (`Section`) pode estar dentro de um
 * fundo `superficie` (cartão). Elementos desativados (opacidade < 1) ficam fora (WCAG 1.4.3).
 * Fixtures sintéticas (regra 9).
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text, View } from 'react-native';
import AvailabilityScreen from '@/app/(onboarding)/availability';
import EditAvailabilityScreen from '@/app/edit/availability';
import PlanScreen from '@/app/plan/[matchId]';
import { loadRestaurantMenu } from '@/lib/menu';
import * as onboarding from '@/lib/onboarding';
import {
  loadMatches,
  loadMatchPlans,
  loadMatchRestaurants,
  loadRestaurantSlots,
} from '@/lib/plans';
import { formatTime, nextDays } from '@/lib/plans-rules';
import { Button } from '@/ui/Button';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  Field,
  Notice,
  SecondaryButton,
  Section,
} from '@/ui/components';
import { contrastRatio } from '@/ui/contrast';
import { RestaurantCard } from '@/ui/RestaurantCard';
import { ProfileDetail } from '@/ui/ProfileDetail';
import { StatusTimeline } from '@/ui/StatusTimeline';
import { SurpriseMenuPicker } from '@/ui/SurpriseMenuPicker';
import { colors } from '@/ui/theme';

jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn().mockResolvedValue(undefined) }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), back: jest.fn() },
    useLocalSearchParams: () => ({ matchId: 'm1', name: 'Bia', other: 'u2' }),
    useFocusEffect: (cb: () => void) => useEffect(() => cb(), [cb]),
    usePreventRemove: () => undefined,
  };
});
jest.mock('@/lib/onboarding', () => ({
  saveAvailability: jest.fn(),
  completeOnboarding: jest.fn(),
  loadSavedAvailability: jest.fn(),
}));
jest.mock('@/lib/plans', () => {
  const actual = jest.requireActual('@/lib/plans');
  return {
    PLAN_ERROR_MESSAGES: actual.PLAN_ERROR_MESSAGES,
    planErrorMessage: actual.planErrorMessage,
    loadMatches: jest.fn(),
    loadMatchRestaurants: jest.fn(),
    loadMatchPlans: jest.fn(),
    loadRestaurantSlots: jest.fn(),
    proposeDate: jest.fn(),
    respondDateProposal: jest.fn(),
    withdrawDateProposal: jest.fn(),
    cancelReservation: jest.fn(),
  };
});
jest.mock('@/lib/surprise', () => ({
  loadReservationSurprise: jest.fn().mockResolvedValue(null),
  respondSurprise: jest.fn(),
}));
jest.mock('@/lib/menu', () => ({ loadRestaurantMenu: jest.fn() }));
jest.mock('@/lib/discovery', () => ({ photoUrl: jest.fn().mockResolvedValue(null) }));
jest.mock('@/providers/session', () => ({ useSession: () => ({ refreshAccount: jest.fn() }) }));
jest.mock('@/lib/profile-food', () => ({
  loadFoodVisibility: jest.fn().mockResolvedValue({ fields: [], configured: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

type Node = { type: string; props: Record<string, unknown>; children: (Node | string)[] | null };
const HEX = /^#[0-9A-Fa-f]{6}$/;
const flat = (s: unknown) => (StyleSheet.flatten(s as never) ?? {}) as Record<string, unknown>;

/** Percorre a árvore e devolve as violações encontradas (lista vazia = tudo ok). */
function audit(root: Node | Node[] | null, screenBg = colors.background): string[] {
  const out: string[] = [];
  let texts = 0;
  const walk = (
    n: Node | string,
    bg: string,
    color: string | null,
    inCard: boolean,
    faded: boolean,
  ) => {
    if (typeof n === 'string') {
      if (!n.trim() || faded || !color) return;
      texts += 1;
      const r = contrastRatio(color, bg);
      if (r < 4.5) out.push(`texto "${n.slice(0, 30)}" ${color} sobre ${bg} = ${r.toFixed(2)}`);
      return;
    }
    const s = flat(n.props.style);
    const isFaded = faded || (typeof s.opacity === 'number' && s.opacity < 1);
    const ownBg =
      typeof s.backgroundColor === 'string' && HEX.test(s.backgroundColor)
        ? s.backgroundColor
        : null;
    if (n.props.testID === 'section-area' && inCard)
      out.push('área de controles (Section) dentro de um cartão superficie');
    // controle com borda: borda contra o fundo onde está e contra o próprio fundo
    const role = n.props.accessibilityRole;
    const bw = typeof s.borderWidth === 'number' ? s.borderWidth : 0;
    if (
      !isFaded &&
      (role === 'checkbox' || role === 'radio') &&
      bw > 0 &&
      typeof s.borderColor === 'string' &&
      HEX.test(s.borderColor)
    ) {
      const inner = ownBg ?? bg;
      const sameAsFill = s.borderColor === inner;
      const vsOuter = contrastRatio(sameAsFill ? inner : (s.borderColor as string), bg);
      if (vsOuter < 3)
        out.push(
          `controle "${String(n.props.accessibilityLabel)}" borda/fundo ${s.borderColor} sobre ${bg} = ${vsOuter.toFixed(2)}`,
        );
    }
    const nextBg = ownBg ?? bg;
    const nextInCard = ownBg ? ownBg === colors.surface : inCard;
    if (n.type === 'Text') {
      const c = typeof s.color === 'string' && HEX.test(s.color) ? s.color : color;
      const icon = s.fontFamily === 'ionicons';
      const large = typeof s.fontSize === 'number' && s.fontSize >= 24;
      if ((icon || large) && c && !isFaded) {
        const label = (n.children ?? []).join('');
        if (label.trim()) {
          texts += 1;
          const r = contrastRatio(c, nextBg);
          if (r < 3)
            out.push(`${icon ? 'ícone' : 'texto grande'} ${c} sobre ${nextBg} = ${r.toFixed(2)}`);
        }
        return;
      }
      for (const k of n.children ?? []) walk(k, nextBg, c, nextInCard, isFaded);
      return;
    }
    for (const k of n.children ?? []) walk(k, nextBg, color, nextInCard, isFaded);
  };
  const roots = Array.isArray(root) ? root : root ? [root] : [];
  for (const r of roots) walk(r, screenBg, null, false, false);
  if (texts === 0) out.push('nenhum texto auditado (árvore vazia?)');
  return out;
}

const tree = () => screen.toJSON() as Node | Node[] | null;

describe('auditoria por render — o próprio auditor pega os casos do QA69', () => {
  it('pega brasa como texto sobre superficie-controle (4,22:1, QA69-1)', async () => {
    await render(
      <View style={{ backgroundColor: colors.areaBg }}>
        <Text style={{ color: colors.primary, fontSize: 16 }}>Ver cardápio</Text>
      </View>,
    );
    expect(audit(tree())).toEqual([expect.stringContaining('Ver cardápio')]);
  });

  it('pega uma área de controles dentro de um cartão superficie', async () => {
    await render(
      <View style={{ backgroundColor: colors.surface }}>
        <Section label="Área">
          <Body>texto</Body>
        </Section>
      </View>,
    );
    expect(audit(tree())).toContain('área de controles (Section) dentro de um cartão superficie');
  });

  it('pega uma opção cuja borda some na área (linha sobre superficie-controle, QA69-4)', async () => {
    await render(
      <View style={{ backgroundColor: colors.areaBg }}>
        <View
          accessibilityRole="radio"
          accessibilityLabel="Prato"
          style={{ borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.areaBg }}
        >
          <Text style={{ color: colors.text }}>Prato</Text>
        </View>
      </View>,
    );
    expect(audit(tree())).toEqual([expect.stringContaining('controle "Prato"')]);
  });
});

describe('auditoria por render — componentes que vão dentro de uma Section', () => {
  it('Chip (marcado, desmarcado, único), campo, aviso, erro, texto e botões', async () => {
    await render(
      <Section label="Área sintética" hint="Dica da área">
        <ChipGroup>
          <Chip label="Japonesa" emoji="🍣" selected={false} onPress={jest.fn()} />
          <Chip label="Nordestina" selected onPress={jest.fn()} />
          <Chip label="10 km" single selected onPress={jest.fn()} />
          <Chip label="Italiana" selected={false} disabled onPress={jest.fn()} />
          <Chip label="Café" icon="cafe-outline" selected={false} onPress={jest.fn()} />
        </ChipGroup>
        <Field label="Nome" value="Pessoa Teste" onChangeText={jest.fn()} />
        <Notice>Aviso sintético dentro da área.</Notice>
        <ErrorText>Erro sintético dentro da área.</ErrorText>
        <Body>Texto comum dentro da área.</Body>
        <Button title="Ver cardápio" variant="ghost" icon="book-outline" onPress={jest.fn()} />
        <SecondaryButton title="Secundário" onPress={jest.fn()} />
        <Button title="Principal" onPress={jest.fn()} />
      </Section>,
    );
    expect(audit(tree())).toEqual([]);
  });

  it('RestaurantCard + "Ver cardápio" (como no plano) dentro da área', async () => {
    await render(
      <Section label="1. Restaurante" hint="Sugestões pelo gosto e pelo bolso de vocês dois.">
        <RestaurantCard
          id="r1"
          name="Cozinha Teste"
          neighborhood="Boa Viagem"
          reason="Vocês dois curtem Nordestina"
          coverPath={null}
          selected
          onPress={jest.fn()}
        />
        <Button title="Ver cardápio" variant="ghost" icon="book-outline" onPress={jest.fn()} />
      </Section>,
    );
    expect(audit(tree())).toEqual([]);
  });

  it('SurpriseMenuPicker (opção marcada e desmarcada) dentro da área', async () => {
    const row = (id: string, name: string) => ({
      category_id: 'c1',
      category_name: 'Pratos',
      category_position: 0,
      item_id: id,
      item_name: name,
      description: '',
      price_cents: 3000,
      tags: [],
      photo_path: null,
      item_position: 0,
      updated_at: '2026-12-20T15:00:00Z',
    });
    jest.mocked(loadRestaurantMenu).mockResolvedValue([row('i1', 'Prato A'), row('i2', 'Prato B')]);
    await render(
      <Section label="Escolher um prato do cardápio (opcional)">
        <SurpriseMenuPicker
          restaurantId="r1"
          selected={{ id: 'i1', name: 'Prato A' }}
          onSelect={jest.fn()}
        />
      </Section>,
    );
    await screen.findByText('Prato B');
    expect(audit(tree())).toEqual([]);
  });
});

describe('auditoria por render — telas', () => {
  it.each([
    ['cadastro', AvailabilityScreen],
    ['edição', EditAvailabilityScreen],
  ])('disponibilidade (%s)', async (_n, Screen) => {
    jest.mocked(onboarding.loadSavedAvailability).mockResolvedValue({
      slots: [
        { weekday: 1, period: 'manha' },
        { weekday: 5, period: 'noite' },
      ],
      radiusKm: 10,
    });
    await render(<Screen />);
    await screen.findByTestId('availability-grid');
    expect(audit(tree())).toEqual([]);
  });

  it('plano do encontro com restaurante, dia e horário escolhidos (QA69-1, QA69-3)', async () => {
    const future = new Date(Date.now() + 3 * 24 * 3600_000);
    future.setUTCMinutes(30, 0, 0);
    const SLOT = future.toISOString();
    jest
      .mocked(loadMatches)
      .mockResolvedValue([
        { match_id: 'm1', other_id: 'u9', display_name: 'Bia', photo_path: null, created_at: '' },
      ] as never);
    jest.mocked(loadMatchRestaurants).mockResolvedValue([
      {
        restaurant_id: 'r1',
        name: 'Cozinha Teste',
        neighborhood: 'Boa Viagem',
        address: 'Rua Fictícia, 1',
        reason: 'Vocês dois curtem Nordestina',
      },
    ] as never);
    jest.mocked(loadMatchPlans).mockResolvedValue([]);
    jest.mocked(loadRestaurantSlots).mockResolvedValue([SLOT]);
    await render(<PlanScreen />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Cozinha Teste · Boa Viagem' }));
    await fireEvent.press(screen.getByRole('radio', { name: nextDays(new Date())[1]!.label }));
    await fireEvent.press(await screen.findByRole('radio', { name: formatTime(SLOT) }));
    expect(screen.getByRole('button', { name: 'Ver cardápio de Cozinha Teste' })).toBeTruthy();
    expect(audit(tree())).toEqual([]);
  });

  it('perfil aberto com tags "em comum" (selecionado sólido, QA69-6) e ícone da identidade', async () => {
    const item = (key: string, label: string, common: boolean) => ({ key, label, common });
    await render(
      <ProfileDetail
        candidate={{
          profile_id: 'p-sintetico',
          display_name: 'Pessoa Teste',
          age: 29,
          bio: 'Bio fictícia.',
          distance_km: 4,
          score: 70,
          reasons: ['Vocês dois curtem Japonesa'],
          has_common_slot: true,
          photo_paths: [],
          food: {
            cuisines: [item('japonesa', 'Japonesa', true), item('italiana', 'Italiana', false)],
            outing_styles: [item('boteco', 'Boteco descontraído', true)],
          },
        }}
        onClose={jest.fn()}
      />,
    );
    const common = screen.getAllByTestId('food-item-common');
    expect(common.length).toBeGreaterThan(0);
    for (const tag of common)
      expect(flat(tag.props.style).backgroundColor).toBe(colors.chipSelectedBg);
    expect(audit(tree())).toEqual([]);
  });

  it('linha do tempo do encontro: atual (brasa sólido) × pendente (divisor-controle), QA69-6', async () => {
    await render(
      <View style={{ backgroundColor: colors.surface }}>
        <StatusTimeline
          steps={
            [
              { key: 'proposed', label: 'Proposta enviada', status: 'done' },
              { key: 'accepted', label: 'Aceita', status: 'current' },
              { key: 'confirmed', label: 'Reserva confirmada', status: 'todo' },
            ] as never
          }
        />
      </View>,
    );
    expect(audit(tree(), colors.surface)).toEqual([]);
  });
});
