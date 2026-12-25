import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import DetailsStep from '@/app/(onboarding)/details';
import EditAboutScreen from '@/app/edit/about';
import EditDetailsRedirect from '@/app/edit/details';
import type { Candidate } from '@/lib/discovery';
import * as onboarding from '@/lib/onboarding';
import * as profile from '@/lib/profile';
import { previewCandidate } from '@/lib/profile';
import * as extras from '@/lib/profile-extras';
import type { MyProfileExtras } from '@/lib/profile-extras';
import { IN_REVIEW_TEXT } from '@/ui/InReviewBadge';
import { pageScroll, PhotoCarousel } from '@/ui/PhotoCarousel';
import { ProfileDetail } from '@/ui/ProfileDetail';

// M11-U1 (D-34) — ajustes do perfil. Fixtures sintéticas (regra 9): nomes e textos fictícios.
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockRedirect = jest.fn();
jest.mock('expo-router', () => ({
  router: {
    push: (...a: unknown[]) => mockPush(...a),
    back: (...a: unknown[]) => mockBack(...a),
    canGoBack: () => false,
  },
  usePreventRemove: () => jest.fn(),
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
}));
jest.mock('@/lib/profile', () => ({
  ...jest.requireActual('@/lib/profile'),
  loadMyBio: jest.fn(),
  saveBio: jest.fn(),
  saveAbout: jest.fn(),
}));
jest.mock('@/lib/profile-extras', () => ({
  loadMyExtras: jest.fn(),
  saveDetails: jest.fn(),
}));
jest.mock('@/lib/onboarding', () => ({
  loadSavedBasics: jest.fn(),
  activeConsents: jest.fn(),
  grantConsents: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/discovery', () => ({ photoUrl: jest.fn().mockResolvedValue(null) }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const pr = jest.mocked(profile);
const ex = jest.mocked(extras);
const ob = jest.mocked(onboarding);
const biz = (message: string) => Object.assign(new Error(message), { code: 'P0001' });

const myExtras = (over: Partial<MyProfileExtras> = {}): MyProfileExtras => ({
  intent: 'namoro_serio',
  intent_confirm_needed: false,
  details: {},
  children_review: null,
  hidden_fields: [],
  profession_hidden_by_moderation: false,
  bio_hidden_by_moderation: false,
  prompts: [],
  intent_filter: [],
  like_quota: { limit: 25, used: 0, remaining: 25, resets_at: '' },
  ...over,
});

const candidate: Candidate = {
  profile_id: 'p-sintetico',
  display_name: 'Pessoa Teste',
  age: 29,
  bio: 'Gosto de   cozinhar aos domingos.',
  distance_km: 4,
  score: 70,
  reasons: ['Ambos livres sexta à noite'],
  has_common_slot: true,
  photo_paths: ['p/1.jpg', 'p/2.jpg', 'p/3.jpg'],
  photos: [
    { id: 'ph1', path: 'p/1.jpg', position: 0 },
    { id: 'ph2', path: 'p/2.jpg', position: 1 },
    { id: 'ph3', path: 'p/3.jpg', position: 2 },
  ],
  intent: 'casual',
  details: { exercise: 'frequente' },
  prompts: [
    {
      id: 'a1',
      prompt_key: 'comida_rua',
      prompt: 'Comida de rua que eu defendo:',
      position: 1,
      kind: 'texto',
      answer: 'Tapioca de queijo coalho.',
    },
  ],
  food: {
    cuisines: [{ key: 'japonesa', label: 'Japonesa', common: true }],
  },
};

/** Todo o texto da árvore, na ordem em que aparece (a ordem do leitor de tela segue a visual). */
function treeText(): string {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (n === null || n === undefined) return;
    if (typeof n === 'string') {
      out.push(n);
      return;
    }
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    const node = n as { children?: unknown[] | null };
    node.children?.forEach(walk);
  };
  walk(screen.toJSON());
  return out.join(' | ');
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  pr.loadMyBio.mockResolvedValue('');
  pr.saveBio.mockResolvedValue();
  pr.saveAbout.mockResolvedValue();
  ex.loadMyExtras.mockResolvedValue(myExtras());
  ex.saveDetails.mockResolvedValue();
  ob.loadSavedBasics.mockResolvedValue({
    displayName: 'Pessoa Teste',
    gender: 'mulher',
    seeking: ['homem'],
    neighborhood: 'Bairro Teste',
  });
  ob.activeConsents.mockResolvedValue(['genero_preferencia']);
});

describe('D-34 — ordem fixa do perfil detalhado', () => {
  it('nome e idade → "Intenção e estilo de vida" → "Sobre mim" → por que combinam → food → respostas', async () => {
    await render(<ProfileDetail candidate={candidate} onClose={jest.fn()} />);
    const text = treeText();
    const pos = [
      'Pessoa Teste, 29',
      'Intenção e estilo de vida',
      'Sobre mim',
      'Por que combinam',
      'Cozinhas favoritas',
      'Comida de rua que eu defendo:',
    ].map((t) => text.indexOf(t));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    // espaços seguidos viram um, como o servidor guarda
    expect(screen.getByText('Gosto de cozinhar aos domingos.')).toBeTruthy();
    // a intenção não se repete como linha solta debaixo do nome
    expect(screen.getAllByText(/casual/i)).toHaveLength(1);
  });

  it('o mesmo na pré-visualização do próprio perfil', async () => {
    await render(<ProfileDetail candidate={candidate} preview onClose={jest.fn()} />);
    const text = treeText();
    const a = text.indexOf('Pessoa Teste, 29');
    const b = text.indexOf('Intenção e estilo de vida');
    const c = text.indexOf('Sobre mim');
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a < b && b < c).toBe(true);
  });

  it.each([null, '', '   \n  '])('sem descrição (%p): o bloco "Sobre mim" some', async (bio) => {
    await render(<ProfileDetail candidate={{ ...candidate, bio }} onClose={jest.fn()} />);
    expect(screen.queryByText('Sobre mim')).toBeNull();
    expect(screen.queryByTestId('profile-bio')).toBeNull();
    expect(screen.getByText('Intenção e estilo de vida')).toBeTruthy();
  });

  it('bio em análise ou oculta não entra na pré-visualização (previewCandidate)', () => {
    const summary = {
      profileId: 'u-sintetico',
      displayName: 'Pessoa Teste',
      bio: 'Bio sintética em análise',
      age: 29,
      photoPaths: [],
      radiusKm: 10,
    };
    expect(previewCandidate(summary, null, true).bio).toBeNull();
    expect(previewCandidate(summary, null, false).bio).toBe('Bio sintética em análise');
    expect(previewCandidate({ ...summary, bio: '   ' }, null, false).bio).toBeNull();
  });
});

describe('D-34 — carrossel de fotos', () => {
  const photos = [{ uri: null }, { uri: null }, { uri: null }];

  it('fotos lado a lado (horizontal, por página) com "Foto N de T" e pontos', async () => {
    await render(<PhotoCarousel photos={photos} name="Pessoa Teste" />);
    const scroll = screen.getByTestId('photo-carousel-scroll');
    expect(scroll.props.horizontal).toBe(true);
    expect(scroll.props.pagingEnabled).toBe(true);
    expect(screen.getAllByRole('image').map((n) => n.props.accessibilityLabel as string)).toEqual([
      'Foto 1 de 3',
      'Foto 2 de 3',
      'Foto 3 de 3',
    ]);
    const dots = screen.getAllByRole('button', { name: /^Mostrar foto \d de 3$/ });
    expect(dots).toHaveLength(3);
    expect(dots.map((d) => d.props.accessibilityState.selected)).toEqual([true, false, false]);
  });

  it('deslizar troca a página, atualiza os pontos e anuncia a foto', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await render(<PhotoCarousel photos={photos} name="Pessoa Teste" />);
    await fireEvent(screen.getByTestId('photo-carousel'), 'layout', {
      nativeEvent: { layout: { width: 300, height: 375, x: 0, y: 0 } },
    });
    await fireEvent(screen.getByTestId('photo-carousel-scroll'), 'momentumScrollEnd', {
      nativeEvent: { contentOffset: { x: 600, y: 0 } },
    });
    expect(
      screen.getByRole('button', { name: 'Mostrar foto 3 de 3' }).props.accessibilityState.selected,
    ).toBe(true);
    expect(announce).toHaveBeenLastCalledWith('Foto 3 de 3');
  });

  it('tocar num ponto vai direto para a foto (caminho do TalkBack)', async () => {
    await render(<PhotoCarousel photos={photos} name="Pessoa Teste" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Mostrar foto 2 de 3' }));
    expect(
      screen.getByRole('button', { name: 'Mostrar foto 2 de 3' }).props.accessibilityState.selected,
    ).toBe(true);
  });

  it('com "Remover animações", a troca pelos pontos não anima', async () => {
    expect(pageScroll(2, 300, true)).toEqual({ x: 600, y: 0, animated: false });
    expect(pageScroll(1, 300, false)).toEqual({ x: 300, y: 0, animated: true });
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(<PhotoCarousel photos={photos} name="Pessoa Teste" />);
    await act(async () => {});
    await fireEvent.press(screen.getByRole('button', { name: 'Mostrar foto 3 de 3' }));
    expect(
      screen.getByRole('button', { name: 'Mostrar foto 3 de 3' }).props.accessibilityState.selected,
    ).toBe(true);
  });

  it('uma foto só: sem pontos; nenhuma foto: iniciais com rótulo', async () => {
    const { rerender } = await render(
      <PhotoCarousel photos={[{ uri: null }]} name="Pessoa Teste" />,
    );
    expect(screen.getByLabelText('Foto 1 de 1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Mostrar foto/ })).toBeNull();
    await rerender(<PhotoCarousel photos={[]} name="Pessoa Teste" />);
    expect(screen.getByLabelText('Pessoa Teste, sem fotos')).toBeTruthy();
  });

  it('no perfil detalhado, "Curtir a foto N" fica em cada página do carrossel', async () => {
    const onLikeTarget = jest.fn().mockResolvedValue({ status: 'ok' });
    await render(
      <ProfileDetail candidate={candidate} onClose={jest.fn()} onLikeTarget={onLikeTarget} />,
    );
    expect(screen.getByTestId('photo-carousel')).toBeTruthy();
    for (const n of [1, 2, 3]) {
      expect(screen.getByRole('button', { name: `Curtir a foto ${n}` })).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir a foto 3' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar curtida' }));
    await waitFor(() =>
      expect(onLikeTarget).toHaveBeenCalledWith({ kind: 'foto', ref: 'ph3', comment: null }),
    );
  });
});

describe('D-34 — tela única "Sobre você" (antes "Sobre você" + "Mais sobre você")', () => {
  it('tem todos os campos das duas telas e a descrição com contador', async () => {
    await render(<EditAboutScreen />);
    expect(await screen.findByLabelText('Como quer ser chamado(a)')).toBeTruthy();
    expect(screen.getByLabelText('Sobre mim (opcional)')).toBeTruthy();
    expect(screen.getByText('Seu gênero')).toBeTruthy();
    expect(screen.getByText('Quero conhecer')).toBeTruthy();
    expect(screen.getByLabelText('Bairro (opcional)')).toBeTruthy();
    expect(screen.getByText('Estilo de vida')).toBeTruthy();
    expect(screen.getByLabelText('Altura (cm)')).toBeTruthy();
    expect(screen.getByLabelText('Profissão')).toBeTruthy();
    expect(screen.getByText('Trabalho e estudo')).toBeTruthy();
    expect(screen.getByTestId('bio-counter')).toHaveTextContent('0/500');
    // QA58 P3-1: digitação com folga; quem limita é o texto normalizado (contador e Salvar)
    expect(screen.getByLabelText('Sobre mim (opcional)').props.maxLength).toBe(1000);
  });

  it('QA58 P3-1: espaços e quebras repetidos não travam a digitação antes de 500 no contador', async () => {
    await render(<EditAboutScreen />);
    const bio = await screen.findByLabelText('Sobre mim (opcional)');
    await fireEvent.changeText(bio, 'a\n\n\n\n'.repeat(120)); // 600 cru, 239 normalizado
    expect(screen.getByTestId('bio-counter')).toHaveTextContent('239/500');
    expect(screen.queryByText(/passou de 500/)).toBeNull();
    await fireEvent.changeText(bio, 'ab '.repeat(200)); // 599 normalizado
    expect(
      screen.getByText('A descrição passou de 500 caracteres. Encurte para salvar.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });

  it('GK58-1: se só os detalhes falham, nome, bio e bairro seguem editáveis e salvos', async () => {
    ex.loadMyExtras.mockRejectedValueOnce(new Error('falha sintética'));
    pr.loadMyBio.mockResolvedValue('Bio antiga');
    await render(<EditAboutScreen />);
    expect(
      await screen.findByText(
        'Não foi possível carregar os detalhes. O resto pode ser editado e salvo.',
      ),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Profissão')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Como quer ser chamado(a)'), 'Outro Nome');
    await fireEvent.changeText(screen.getByLabelText('Sobre mim (opcional)'), 'Bio nova');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(pr.saveAbout).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'Outro Nome' }),
    );
    expect(pr.saveBio).toHaveBeenCalledWith('Bio nova');
    expect(ex.saveDetails).not.toHaveBeenCalled(); // nunca grava detalhes que não foram carregados
  });

  it('GK58-1: "Tentar novamente" recarrega só os detalhes, sem perder o que foi digitado', async () => {
    ex.loadMyExtras
      .mockRejectedValueOnce(new Error('falha sintética'))
      .mockResolvedValueOnce(myExtras({ details: { profession: 'Chef' } }));
    await render(<EditAboutScreen />);
    await fireEvent.changeText(
      await screen.findByLabelText('Como quer ser chamado(a)'),
      'Nome Digitado',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect((await screen.findByLabelText('Profissão')).props.value).toBe('Chef');
    expect(screen.getByLabelText('Como quer ser chamado(a)').props.value).toBe('Nome Digitado');
    expect(ob.loadSavedBasics).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(ex.saveDetails).not.toHaveBeenCalled(); // detalhes recarregados e não mudados
    expect(pr.saveAbout).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'Nome Digitado' }),
    );
  });

  it('salva nome, bio e detalhes; a bio e os detalhes só são gravados quando mudam', async () => {
    ex.loadMyExtras.mockResolvedValue(myExtras({ details: { profession: 'Chef' } }));
    pr.loadMyBio.mockResolvedValue('Bio antiga');
    await render(<EditAboutScreen />);
    const bio = await screen.findByLabelText('Sobre mim (opcional)');
    expect(bio.props.value).toBe('Bio antiga');
    await fireEvent.changeText(bio, 'Bio nova, sintética.');
    expect(screen.getByTestId('bio-counter')).toHaveTextContent('20/500');
    expect(screen.getByTestId('bio-counter').props.accessibilityLabel).toBe('20 de 500 caracteres');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(pr.saveAbout).toHaveBeenCalledWith({
      displayName: 'Pessoa Teste',
      neighborhood: 'Bairro Teste',
      gender: { gender: 'mulher', seeking: ['homem'] },
    });
    expect(pr.saveBio).toHaveBeenCalledWith('Bio nova, sintética.');
    expect(ex.saveDetails).not.toHaveBeenCalled(); // nada mudou nos detalhes
  });

  it('mudar só um detalhe não regrava a bio (sem nova revisão à toa)', async () => {
    pr.loadMyBio.mockResolvedValue('Bio antiga');
    await render(<EditAboutScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Profissão'), 'Confeiteira');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ex.saveDetails).toHaveBeenCalled());
    expect(pr.saveBio).not.toHaveBeenCalled();
  });

  it('bio em análise: só o autor vê "Em análise"; contato é recusado em pt-BR', async () => {
    ex.loadMyExtras.mockResolvedValue(myExtras({ bio_hidden_by_moderation: true }));
    pr.loadMyBio.mockResolvedValue('Bio sintética');
    pr.saveBio.mockRejectedValue(biz('answer_not_allowed'));
    await render(<EditAboutScreen />);
    expect(await screen.findByLabelText(IN_REVIEW_TEXT)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Sobre mim (opcional)'), 'me chama no @x');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(/Não use contatos, links/)).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('a rota antiga /edit/details leva para a tela única', async () => {
    await render(<EditDetailsRedirect />);
    expect(mockRedirect).toHaveBeenCalledWith('/edit/about');
  });
});

describe('D-34 — descrição no cadastro (passo opcional)', () => {
  it('grava a bio quando preenchida e segue', async () => {
    await render(<DetailsStep />);
    await fireEvent.changeText(
      await screen.findByLabelText('Sobre mim (opcional)'),
      'Bio sintética do cadastro.',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/availability'));
    expect(pr.saveBio).toHaveBeenCalledWith('Bio sintética do cadastro.');
  });

  it('sem bio, não grava a bio (continua opcional)', async () => {
    await render(<DetailsStep />);
    await screen.findByLabelText('Sobre mim (opcional)');
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/availability'));
    expect(pr.saveBio).not.toHaveBeenCalled();
  });
});
