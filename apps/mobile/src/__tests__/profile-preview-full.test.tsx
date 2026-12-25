/**
 * "Ver como os outros me veem" (pedido do dono, 25/12/2026): a pré-visualização abre o perfil
 * completo (ProfileDetail) a partir do card público do servidor — bio, detalhes de "Sobre você",
 * respostas, identidade gastronômica, cozinhas e estilo —, sem "em comum", score, distância nem
 * curtir/passar/denunciar/bloquear. Fixtures sintéticas (regra 9).
 */
import type { ProfileFood } from '@meet-and-eat/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import ProfileScreen from '@/app/(tabs)/profile';
import * as profile from '@/lib/profile';
import {
  loadMyExtras,
  loadProfileCard,
  type MyProfileExtras,
  type PublicCard,
} from '@/lib/profile-extras';
import { PREVIEW_TITLE } from '@/ui/ProfileDetail';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), back: jest.fn() },
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock('@/lib/profile', () => ({
  ...jest.requireActual('@/lib/profile'),
  loadOwnSummary: jest.fn(),
}));
jest.mock('@/lib/profile-extras', () => ({
  loadMyExtras: jest.fn(),
  loadProfileCard: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/auth', () => ({ signOut: jest.fn() }));
jest.mock('@/lib/discovery', () => ({ photoUrl: jest.fn().mockResolvedValue(null) }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const FOOD: ProfileFood = {
  cuisines: [
    { key: 'nordestina', label: 'Nordestina', common: false },
    { key: 'japonesa', label: 'Japonesa', common: false },
  ],
  outing_styles: [{ key: 'boteco', label: 'Boteco', common: false }],
};

const FULL_CARD: PublicCard = {
  profile_id: 'u-sintetico',
  display_name: 'Pessoa Teste',
  intent: 'namoro_serio',
  // o servidor já tirou os campos ocultos e a profissão em análise (profile_public_card)
  details: { height_cm: 172, education: 'superior', drinking: 'as_vezes' },
  prompts: [
    {
      id: 'p-1',
      prompt_key: 'comida_rua',
      prompt: 'Comida de rua que eu defendo:',
      position: 1,
      kind: 'texto',
      answer: 'Tapioca de queijo coalho',
    },
    {
      id: 'p-2',
      prompt_key: 'domingo',
      prompt: 'Domingo ideal:',
      position: 2,
      kind: 'texto',
      answer: 'Feira e almoço longo',
    },
  ],
  photos: [],
  food: FOOD,
  bio: 'Bio sintética liberada',
};

function extras(over: Partial<MyProfileExtras> = {}): MyProfileExtras {
  return {
    intent: 'namoro_serio',
    intent_confirm_needed: false,
    details: { height_cm: 172, education: 'superior', drinking: 'as_vezes' },
    hidden_fields: [],
    profession_hidden_by_moderation: false,
    bio_hidden_by_moderation: false,
    prompts: [],
    intent_filter: [],
    like_quota: { limit: 25, used: 0, remaining: 25, resets_at: '' },
    ...over,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(profile.loadOwnSummary).mockResolvedValue({
    profileId: 'u-sintetico',
    displayName: 'Pessoa Teste',
    bio: 'Bio sintética liberada',
    age: 29,
    photoPaths: [],
    radiusKm: 10,
  });
  jest.mocked(loadMyExtras).mockResolvedValue(extras());
  jest.mocked(loadProfileCard).mockResolvedValue(FULL_CARD);
});

async function openPreview() {
  await render(<ProfileScreen />);
  await screen.findByText('Pessoa Teste, 29');
  await fireEvent.press(screen.getByRole('button', { name: 'Ver como os outros me veem' }));
  return screen.findByTestId('preview-note');
}

describe('pré-visualização = perfil completo do servidor', () => {
  it('mostra bio, detalhes de "Sobre você", respostas, identidade e bloco food', async () => {
    await openPreview();
    // bio ("Sobre mim")
    expect(screen.getByText('Sobre mim')).toBeTruthy();
    expect(screen.getByText('Bio sintética liberada')).toBeTruthy();
    // detalhes: intenção, altura, escolaridade e bebida
    expect(screen.getByText('Intenção e estilo de vida')).toBeTruthy();
    expect(screen.getByLabelText(/^Procura: namoro sério/)).toBeTruthy();
    expect(screen.getByLabelText(/1,72 m/)).toBeTruthy();
    expect(screen.getByLabelText(/Bebida: às vezes/)).toBeTruthy();
    expect(screen.getAllByLabelText(/superior/i).length).toBeGreaterThan(0);
    // respostas, na ordem
    const prompts = screen.getAllByTestId('public-prompt');
    expect(prompts).toHaveLength(2);
    expect(within(prompts[0]!).getByText('Tapioca de queijo coalho')).toBeTruthy();
    expect(within(prompts[1]!).getByText('Feira e almoço longo')).toBeTruthy();
    // cozinhas e estilo do card
    expect(screen.getByLabelText(/Nordestina/)).toBeTruthy();
    expect(screen.getByLabelText(/Boteco/)).toBeTruthy();
    // o card foi pedido para o próprio perfil
    expect(loadProfileCard).toHaveBeenCalledWith('u-sintetico');
  });

  it('aviso claro e acessível, sem score, distância, "em comum" nem ações', async () => {
    const note = await openPreview();
    expect(screen.getByText(PREVIEW_TITLE)).toBeTruthy();
    expect(PREVIEW_TITLE).toBe('É assim que os outros veem seu perfil.');
    expect(note.props.accessible).toBe(true);
    expect(note.props.accessibilityLabel).toMatch(/^É assim que os outros veem seu perfil\. /);
    for (const name of [/^Curtir/, /^Passar$/, /Denunciar/, /Bloquear/]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByText('Por que combinam')).toBeNull();
    for (const t of ['Cozinhas em comum', 'Disponibilidade em comum', 'Horários em comum']) {
      expect(screen.queryByText(t)).toBeNull();
    }
    expect(screen.queryByText(/^até \d+ km$/)).toBeNull();
    expect(screen.queryByLabelText(/^Compatibilidade de \d+ por cento$/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Fechar perfil' })).toBeTruthy();
  });

  it('campo oculto não aparece: vale o card do servidor, não os dados próprios', async () => {
    // o dono preencheu profissão e signo, mas ocultou os dois; o servidor não os manda
    jest.mocked(loadMyExtras).mockResolvedValue(
      extras({
        details: { ...FULL_CARD.details, profession: 'Chef sintética', sign: 'leao' },
        hidden_fields: ['profession', 'sign'],
      }),
    );
    await openPreview();
    expect(screen.getByLabelText(/1,72 m/)).toBeTruthy();
    expect(screen.queryByText(/Chef sintética/)).toBeNull();
    expect(screen.queryByLabelText(/Leão/)).toBeNull();
  });

  it('bio em moderação não aparece (servidor manda null) e o aviso de análise aparece', async () => {
    jest.mocked(loadProfileCard).mockResolvedValue({ ...FULL_CARD, bio: null });
    jest.mocked(loadMyExtras).mockResolvedValue(extras({ bio_hidden_by_moderation: true }));
    const note = await openPreview();
    expect(screen.queryByText('Bio sintética liberada')).toBeNull();
    expect(screen.queryByText('Sobre mim')).toBeNull();
    expect(note.props.accessibilityLabel).toMatch(/em análise só aparece para os outros/);
    // o resto do perfil continua
    expect(screen.getAllByTestId('public-prompt')).toHaveLength(2);
  });

  it('bio em moderação não aparece nem com servidor antigo (card sem a chave bio)', async () => {
    const { bio: _bio, ...old } = FULL_CARD;
    jest.mocked(loadProfileCard).mockResolvedValue(old);
    jest.mocked(loadMyExtras).mockResolvedValue(extras({ bio_hidden_by_moderation: true }));
    await openPreview();
    expect(screen.queryByText('Bio sintética liberada')).toBeNull();
    expect(screen.queryByText('Sobre mim')).toBeNull();
  });

  it('a bio exibida é a do card do servidor, não a gravada localmente', async () => {
    jest.mocked(loadProfileCard).mockResolvedValue({ ...FULL_CARD, bio: null });
    await openPreview();
    expect(screen.queryByText('Bio sintética liberada')).toBeNull();
  });

  it('o status de análise é relido ao abrir (aviso não fica velho)', async () => {
    jest.mocked(loadMyExtras).mockResolvedValueOnce(extras());
    jest.mocked(loadMyExtras).mockResolvedValueOnce(extras({ bio_hidden_by_moderation: true }));
    jest.mocked(loadProfileCard).mockResolvedValue({ ...FULL_CARD, bio: null });
    const note = await openPreview();
    await waitFor(() => expect(loadMyExtras).toHaveBeenCalledTimes(2));
    expect(note.props.accessibilityLabel).toMatch(/em análise/);
  });

  it('falha ao carregar o card: mensagem, sem abrir', async () => {
    jest.mocked(loadProfileCard).mockRejectedValue(new Error('rede'));
    await render(<ProfileScreen />);
    await screen.findByText('Pessoa Teste, 29');
    await fireEvent.press(screen.getByRole('button', { name: 'Ver como os outros me veem' }));
    expect(
      await screen.findByText('Não foi possível abrir a pré-visualização. Tente novamente.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('preview-note')).toBeNull();
  });

  it('botão da pré-visualização tem dica para o leitor de tela', async () => {
    await render(<ProfileScreen />);
    await screen.findByText('Pessoa Teste, 29');
    const btn = screen.getByRole('button', { name: 'Ver como os outros me veem' });
    expect(btn.props.accessibilityHint).toMatch(/perfil completo/);
  });
});
