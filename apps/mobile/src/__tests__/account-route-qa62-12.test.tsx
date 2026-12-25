import { fireEvent, render, screen } from '@testing-library/react-native';
import { accountRoute, blockedText } from '@/lib/account-route';
import type { ProfileStatus } from '@/lib/auth';

// QA62-12: conta banida (e qualquer status fora da lista positiva) vai para "blocked", nunca às tabs.

type Protected = { guard: boolean; screens: string[] };
const mockSession: { session: unknown; account: { status: string; hasBirthDate: boolean } | null } =
  {
    session: null,
    account: null,
  };
const mockGroups: Protected[] = [];

jest.mock('@/providers/session', () => ({
  SessionProvider: ({ children }: { children: unknown }) => children,
  useSession: () => ({ ...mockSession, loading: false, error: null, refreshAccount: jest.fn() }),
}));
jest.mock('expo-router', () => {
  const React = jest.requireActual('react');
  const Screen = () => null;
  const Protected = ({ guard, children }: { guard: boolean; children: React.ReactNode }) => {
    const screens: string[] = [];
    React.Children.forEach(children, (c: { props: { name: string } }) =>
      screens.push(c.props.name),
    );
    mockGroups.push({ guard, screens });
    return null;
  };
  const Stack = ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children);
  Stack.Screen = Screen;
  Stack.Protected = Protected;
  return { Stack };
});
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn().mockResolvedValue(undefined),
  hideAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: unknown }) => children,
  SafeAreaView: ({ children }: { children: unknown }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockSignOut = jest.fn().mockResolvedValue(undefined);
jest.mock('@/lib/auth', () => ({ signOut: () => mockSignOut() }));
jest.mock('@/lib/chat', () => ({ deleteAccount: jest.fn() }));

// eslint-disable-next-line import/first
import RootLayout from '@/app/_layout';
// eslint-disable-next-line import/first
import BlockedScreen from '@/app/blocked';

const KNOWN: ProfileStatus[] = [
  'pending_onboarding',
  'active',
  'suspended',
  'banned',
  'underage',
  'deleted',
];

async function openGroups(status: string): Promise<string[]> {
  mockGroups.length = 0;
  mockSession.session = { user: { id: 'u-sintetico' } };
  mockSession.account = { status, hasBirthDate: true };
  await render(<RootLayout />);
  return mockGroups.filter((g) => g.guard).flatMap((g) => g.screens);
}

describe('accountRoute (QA62-12)', () => {
  it('sem sessão: só o login', () => {
    for (const s of [...KNOWN, 'qualquer', undefined]) expect(accountRoute(false, s)).toBe('auth');
  });

  it('lista positiva: active → tabs, pending_onboarding → onboarding', () => {
    expect(accountRoute(true, 'active')).toBe('ready');
    expect(accountRoute(true, 'pending_onboarding')).toBe('onboarding');
  });

  it('banida, suspensa, menor e excluída → blocked', () => {
    for (const s of ['banned', 'suspended', 'underage', 'deleted'] as const) {
      expect(accountRoute(true, s)).toBe('blocked');
    }
  });

  it('status desconhecido, vazio ou ausente → blocked (fallback seguro, nunca sem rota)', () => {
    for (const s of ['archived', 'ACTIVE', ' active', '', null, undefined]) {
      expect(accountRoute(true, s)).toBe('blocked');
    }
  });
});

describe('Layout raiz com conta banida ou desconhecida', () => {
  it('banida: libera só a tela blocked, sem tabs, match, chat ou edição', async () => {
    const open = await openGroups('banned');
    expect(open).toEqual(['blocked']);
  });

  it('status desconhecido: também só blocked', async () => {
    expect(await openGroups('status_futuro')).toEqual(['blocked']);
  });

  it('todo status conhecido abre exatamente um grupo de telas (QA65-2)', async () => {
    const ACTIVE_SCREENS = [
      '(tabs)',
      'match/[id]',
      'chat/[id]',
      'plan/[matchId]',
      'menu/[restaurantId]',
      'surprise/[reservationId]',
      'surprise/plan',
      'surprise/accept',
      'report',
      'privacy',
      'licenses',
      'edit/photos',
      'edit/about',
      'edit/food',
      'edit/dietary',
      'edit/favorites',
      'edit/availability',
      'edit/prompts',
      'edit/details',
      'edit/food-visibility',
      'edit/children',
    ];
    const expected: Record<ProfileStatus, string[]> = {
      active: ACTIVE_SCREENS,
      pending_onboarding: ['(onboarding)'],
      suspended: ['blocked'],
      banned: ['blocked'],
      underage: ['blocked'],
      deleted: ['blocked'],
    };
    for (const s of KNOWN) {
      expect(await openGroups(s)).toEqual(expected[s]);
      // exatamente um Stack.Protected com guard verdadeiro
      expect(mockGroups.filter((g) => g.guard)).toHaveLength(1);
    }
  });

  it('sem sessão: só o grupo (auth)', async () => {
    mockGroups.length = 0;
    mockSession.session = null;
    mockSession.account = null;
    await render(<RootLayout />);
    const open = mockGroups.filter((g) => g.guard);
    expect(open).toHaveLength(1);
    expect(open[0]?.screens).toEqual(['(auth)']);
  });
});

describe('Tela blocked', () => {
  async function renderBlocked(status: string) {
    mockSession.session = { user: { id: 'u-sintetico' } };
    mockSession.account = { status, hasBirthDate: true };
    await render(<BlockedScreen />);
  }

  it('banida: texto neutro, sem "Concluir exclusão", com "Sair"', async () => {
    await renderBlocked('banned');
    expect(screen.getByText('Conta desativada')).toBeTruthy();
    expect(screen.getByText(/Fale com o suporte para saber mais\./)).toBeTruthy();
    expect(screen.queryByText('Concluir exclusão')).toBeNull();
    fireEvent.press(screen.getByText('Sair'));
    expect(mockSignOut).toHaveBeenCalled();
  });

  it('status desconhecido: texto genérico, não diz "suspensa"', async () => {
    await renderBlocked('status_futuro');
    expect(screen.getByText('Conta não disponível')).toBeTruthy();
    expect(screen.queryByText(/suspensa/)).toBeNull();
    expect(screen.getByText('Sair')).toBeTruthy();
  });

  it('suspensa mantém o texto atual', () => {
    expect(blockedText('suspended').title).toBe('Conta suspensa');
  });

  it('textos de banida e suspensa seguem o mesmo fecho e não citam motivo do banimento', () => {
    const banned = blockedText('banned').body;
    expect(banned.endsWith('Fale com o suporte para saber mais.')).toBe(true);
    expect(blockedText('suspended').body.endsWith('Fale com o suporte para saber mais.')).toBe(
      true,
    );
    expect(banned).not.toMatch(/denúncia|banid/i);
  });
});
