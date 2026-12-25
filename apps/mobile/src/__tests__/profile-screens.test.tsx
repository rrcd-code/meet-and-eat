import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import ProfileScreen from '@/app/(tabs)/profile';
import EditAboutScreen from '@/app/edit/about';
import EditAvailabilityScreen from '@/app/edit/availability';
import EditDietaryScreen from '@/app/edit/dietary';
import EditFavoritesScreen from '@/app/edit/favorites';
import EditFoodScreen from '@/app/edit/food';
import EditPhotosScreen from '@/app/edit/photos';
import PrivacyScreen from '@/app/privacy';
import { deleteAccount } from '@/lib/chat';
import * as onboarding from '@/lib/onboarding';
import * as profile from '@/lib/profile';
import { loadMyExtras, loadProfileCard } from '@/lib/profile-extras';
import { PhotoUnreadableError } from '@/lib/photo-bytes';
import { pickProfilePhoto } from '@/lib/photos';

// Fixtures sintéticas: nomes, caminhos e datas fictícios.
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockDisable = jest.fn();
type PreventCb = (o: { repeat: () => void }) => void;
const mockPrevent: { active: boolean; cb?: PreventCb } = { active: false };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: {
      push: (...a: unknown[]) => mockPush(...a),
      back: (...a: unknown[]) => mockBack(...a),
    },
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
    usePreventRemove: (active: boolean, cb: PreventCb) => {
      mockPrevent.active = active;
      mockPrevent.cb = cb;
      return mockDisable;
    },
  };
});
jest.mock('@/lib/onboarding', () => ({
  activeConsents: jest.fn(),
  grantConsents: jest.fn(),
  revokeConsent: jest.fn(),
  loadSavedBasics: jest.fn(),
  loadCatalog: jest.fn(),
  loadSavedFood: jest.fn(),
  saveFood: jest.fn(),
  loadSavedDietary: jest.fn(),
  saveDietary: jest.fn(),
  loadSavedAvailability: jest.fn(),
  saveAvailability: jest.fn(),
  listPhotos: jest.fn(),
  removePhoto: jest.fn(),
  signedPhotoUrl: jest.fn().mockResolvedValue('file:///sintetico.jpg'),
  uploadPhoto: jest.fn(),
  loadRestaurants: jest.fn(),
  loadSavedFavorites: jest.fn(),
  saveFavorites: jest.fn(),
}));
jest.mock('@/lib/profile', () => ({
  ...jest.requireActual('@/lib/profile'),
  loadOwnSummary: jest.fn(),
  loadActiveConsentRecords: jest.fn(),
  countBlocked: jest.fn(),
  saveAbout: jest.fn(),
  loadMyBio: jest.fn(),
  saveBio: jest.fn(),
}));
jest.mock('@/lib/profile-extras', () => ({
  loadMyExtras: jest.fn(),
  loadProfileCard: jest.fn(),
  saveDetails: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/auth', () => ({ signOut: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/chat', () => ({ deleteAccount: jest.fn() }));
jest.mock('@/lib/photos', () => ({
  PhotoTooLargeError: class extends Error {},
  pickProfilePhoto: jest.fn(),
}));
jest.mock('@/lib/discovery', () => ({ photoUrl: jest.fn().mockResolvedValue(null) }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const ob = jest.mocked(onboarding);
const pr = jest.mocked(profile);

/** Extras vazios do servidor (tela única "Sobre você", D-34). */
function emptyExtras() {
  jest.mocked(loadMyExtras).mockResolvedValue({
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
  });
  pr.loadMyBio.mockResolvedValue('');
}

/** Confirma o botão destrutivo do próximo Alert. */
function confirmNextAlert(label: string) {
  jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
    buttons?.find((b) => b.text === label)?.onPress?.();
  });
}

beforeEach(() => {
  // reset (não só clear): implementações de um teste não vazam para o próximo
  jest.clearAllMocks();
  for (const fn of [...Object.values(ob), ...Object.values(pr)]) {
    if (jest.isMockFunction(fn)) fn.mockReset();
  }
  jest.mocked(deleteAccount).mockReset();
  jest.mocked(pickProfilePhoto).mockReset();
  ob.signedPhotoUrl.mockResolvedValue('file:///sintetico.jpg');
  mockPrevent.active = false;
  mockPrevent.cb = undefined;
  jest.mocked(loadMyExtras).mockRejectedValue(new Error('sem rede'));
  jest.mocked(loadProfileCard).mockImplementation(async (id: string) => ({
    profile_id: id,
    display_name: 'Pessoa Teste',
    intent: null,
    details: {},
    prompts: [],
    photos: [],
  }));
});

describe('Perfil próprio (UX-3)', () => {
  beforeEach(() => {
    pr.loadOwnSummary.mockResolvedValue({
      profileId: 'u-sintetico',
      displayName: 'Pessoa Teste',
      bio: null,
      age: 29,
      photoPaths: ['u-sintetico/1.jpg', 'u-sintetico/2.jpg'],
      radiusKm: 10,
    });
  });

  it('mostra nome, idade, atalhos de edição e abre a pré-visualização sem curtir/denunciar', async () => {
    await render(<ProfileScreen />);
    expect(await screen.findByText('Pessoa Teste, 29')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fotos. 2 de 6' })).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Disponibilidade e distância. Raio de 10 km' }),
    );
    expect(mockPush).toHaveBeenCalledWith('/edit/availability');
    // M11-C2: atalho para o "Mostrar no perfil" do bloco gastronômico
    await fireEvent.press(screen.getByRole('button', { name: /^O que aparece no perfil\./ }));
    expect(mockPush).toHaveBeenCalledWith('/edit/food-visibility');
    await fireEvent.press(screen.getByRole('button', { name: 'Ver como os outros me veem' }));
    expect(await screen.findByText(/Assim as pessoas veem seu perfil/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Curtir' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Denunciar/ })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Fechar perfil' }));
    expect(screen.queryByText(/Assim as pessoas veem/)).toBeNull();
  });

  it('D-34: "Sobre você" e "Mais sobre você" viram um atalho só, para a tela única', async () => {
    await render(<ProfileScreen />);
    await screen.findByText('Pessoa Teste, 29');
    expect(screen.queryByRole('button', { name: /^Mais sobre você/ })).toBeNull();
    const rows = screen.getAllByRole('button', { name: /^Sobre você\./ });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.props.accessibilityLabel).toMatch(/descrição.*estilo de vida.*profissão/);
    await fireEvent.press(rows[0]!);
    expect(mockPush).toHaveBeenCalledWith('/edit/about');
    expect(mockPush).not.toHaveBeenCalledWith('/edit/details');
  });

  it('D-34: bio em análise não aparece na pré-visualização ("Sobre mim" some)', async () => {
    pr.loadOwnSummary.mockResolvedValue({
      profileId: 'u-sintetico',
      displayName: 'Pessoa Teste',
      bio: 'Bio sintética em análise',
      age: 29,
      photoPaths: [],
      radiusKm: 10,
    });
    emptyExtras();
    const extras = await jest.mocked(loadMyExtras)();
    jest.mocked(loadMyExtras).mockResolvedValue({ ...extras, bio_hidden_by_moderation: true });
    await render(<ProfileScreen />);
    await screen.findByText('Pessoa Teste, 29');
    await waitFor(() => expect(loadMyExtras).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole('button', { name: 'Ver como os outros me veem' }));
    expect(await screen.findByText(/Assim as pessoas veem seu perfil/)).toBeTruthy();
    expect(screen.queryByText('Bio sintética em análise')).toBeNull();
    expect(screen.queryByText('Sobre mim')).toBeNull();
  });

  it('erro ao carregar vira mensagem, sem quebrar a tela', async () => {
    pr.loadOwnSummary.mockRejectedValue(new Error('rede'));
    await render(<ProfileScreen />);
    expect(await screen.findByText('Não foi possível carregar seu perfil.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Privacidade e dados/ })).toBeTruthy();
  });

  it('QA60-2: "Licenças" abre a tela com as licenças de terceiros', async () => {
    pr.loadOwnSummary.mockRejectedValue(new Error('rede'));
    await render(<ProfileScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: /^Licenças/ }));
    expect(mockPush).toHaveBeenCalledWith('/licenses');
  });
});

describe('Privacidade e dados (UX-3)', () => {
  beforeEach(() => {
    pr.loadActiveConsentRecords.mockResolvedValue([
      { type: 'termos', version: 'v0-rascunho', grantedAt: '2026-12-01T12:00:00Z' },
      { type: 'privacidade', version: 'v0-rascunho', grantedAt: '2026-12-01T12:00:00Z' },
      { type: 'genero_preferencia', version: 'v0-rascunho', grantedAt: '2026-12-01T12:00:00Z' },
    ]);
    pr.countBlocked.mockResolvedValue(2);
    ob.revokeConsent.mockResolvedValue(1);
  });

  it('lista autorizações, aceites e bloqueios', async () => {
    await render(<PrivacyScreen />);
    expect(await screen.findByText('Autorizado em 01/12/2026')).toBeTruthy();
    expect(screen.getAllByText('Aceito em 01/12/2026 · versão v0-rascunho')).toHaveLength(2);
    expect(screen.getByText('Não autorizado')).toBeTruthy(); // restrições
    expect(screen.getByText('Você bloqueou 2 pessoas.')).toBeTruthy();
    // termos/política não têm botão de revogar (encerrar = excluir conta)
    expect(screen.getAllByRole('button', { name: 'Revogar' })).toHaveLength(1);
  });

  it('revoga gênero após confirmar e atualiza o estado', async () => {
    await render(<PrivacyScreen />);
    await screen.findByText('Autorizado em 01/12/2026');
    confirmNextAlert('Revogar');
    await fireEvent.press(screen.getByRole('button', { name: 'Revogar' }));
    await waitFor(() => expect(ob.revokeConsent).toHaveBeenCalledWith('genero_preferencia'));
    expect(await screen.findAllByText('Não autorizado')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Revogar' })).toBeNull();
  });

  it('cancelar a confirmação não revoga', async () => {
    await render(<PrivacyScreen />);
    await screen.findByText('Autorizado em 01/12/2026');
    confirmNextAlert('Cancelar');
    await fireEvent.press(screen.getByRole('button', { name: 'Revogar' }));
    expect(ob.revokeConsent).not.toHaveBeenCalled();
  });

  it('falha na revogação mantém a autorização e mostra erro', async () => {
    ob.revokeConsent.mockRejectedValue(new Error('rede'));
    await render(<PrivacyScreen />);
    await screen.findByText('Autorizado em 01/12/2026');
    confirmNextAlert('Revogar');
    await fireEvent.press(screen.getByRole('button', { name: 'Revogar' }));
    expect(
      await screen.findByText('Não foi possível revogar agora. Tente novamente.'),
    ).toBeTruthy();
    expect(screen.getByText('Autorizado em 01/12/2026')).toBeTruthy();
  });

  it('"Autorizar" leva à tela de edição correspondente', async () => {
    await render(<PrivacyScreen />);
    await screen.findByText('Não autorizado');
    await fireEvent.press(screen.getByRole('button', { name: 'Autorizar' }));
    expect(mockPush).toHaveBeenCalledWith('/edit/dietary');
  });

  it('M11-C2: "Escolher o que aparece" leva ao "Mostrar no perfil" dos gostos', async () => {
    await render(<PrivacyScreen />);
    await screen.findByText('Não autorizado');
    await fireEvent.press(screen.getByRole('button', { name: 'Escolher o que aparece' }));
    expect(mockPush).toHaveBeenCalledWith('/edit/food-visibility');
  });

  it('erro ao carregar não mostra autorizações falsas', async () => {
    pr.loadActiveConsentRecords.mockRejectedValue(new Error('rede'));
    await render(<PrivacyScreen />);
    expect(await screen.findByText('Não foi possível carregar suas autorizações.')).toBeTruthy();
    expect(screen.queryByText('Não autorizado')).toBeNull();
    expect(screen.getByRole('button', { name: 'Excluir minha conta' })).toBeTruthy();
  });

  it('excluir conta usa o fluxo existente após confirmar', async () => {
    jest.mocked(deleteAccount).mockResolvedValue();
    await render(<PrivacyScreen />);
    await screen.findByText('Você bloqueou 2 pessoas.');
    confirmNextAlert('Excluir');
    await fireEvent.press(screen.getByRole('button', { name: 'Excluir minha conta' }));
    await waitFor(() => expect(deleteAccount).toHaveBeenCalled());
  });
});

describe('Edição: gostos gastronômicos', () => {
  beforeEach(() => {
    ob.loadCatalog.mockImplementation(async (table) =>
      table === 'catalog_cuisines'
        ? [
            { key: 'japonesa', label: 'Japonesa' },
            { key: 'nordestina', label: 'Nordestina' },
            { key: 'italiana', label: 'Italiana' },
            { key: 'pizza', label: 'Pizza' },
          ]
        : [{ key: 'boteco', label: 'Boteco descontraído' }],
    );
    ob.loadSavedFood.mockResolvedValue({
      cuisines: ['japonesa', 'nordestina', 'italiana'],
      outingStyles: ['boteco'],
      priceRanges: [2],
      intent: 'casual',
    });
  });

  it('carrega o salvo, edita e salva', async () => {
    ob.saveFood.mockResolvedValue();
    await render(<EditFoodScreen />);
    await fireEvent.press(await screen.findByLabelText('Pizza'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(ob.saveFood).toHaveBeenCalledWith({
        cuisines: ['japonesa', 'nordestina', 'italiana', 'pizza'],
        outingStyles: ['boteco'],
        priceRanges: [2],
        intent: 'casual',
      }),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it('abaixo de 3 culinárias não deixa salvar', async () => {
    await render(<EditFoodScreen />);
    await fireEvent.press(await screen.findByLabelText('Japonesa'));
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });

  it('erro ao salvar fica na tela', async () => {
    ob.saveFood.mockRejectedValue(new Error('rede'));
    await render(<EditFoodScreen />);
    await screen.findByLabelText('Japonesa');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Não foi possível salvar. Tente novamente.')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });
});

describe('Edição: restrições alimentares (consentimento)', () => {
  beforeEach(() => {
    ob.loadCatalog.mockResolvedValue([
      { key: 'vegetariano', label: 'Vegetariano' },
      { key: 'sem_lactose', label: 'Sem lactose' },
    ]);
    ob.saveDietary.mockResolvedValue();
  });

  it('sem autorização, escolher exige marcar o consentimento antes de salvar', async () => {
    ob.loadSavedDietary.mockResolvedValue({ restrictions: [], authorized: false });
    await render(<EditDietaryScreen />);
    await fireEvent.press(await screen.findByLabelText('Vegetariano'));
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    await fireEvent.press(
      screen.getByLabelText('Autorizo o uso das minhas restrições só para filtrar restaurantes'),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ob.saveDietary).toHaveBeenCalledWith(['vegetariano']));
  });

  it('desmarcar tudo avisa que revoga e salva lista vazia (I-06)', async () => {
    ob.loadSavedDietary.mockResolvedValue({ restrictions: ['vegetariano'], authorized: true });
    await render(<EditDietaryScreen />);
    await fireEvent.press(await screen.findByLabelText('Vegetariano'));
    expect(
      screen.getByText('Ao salvar sem nenhuma restrição, a autorização será revogada.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ob.saveDietary).toHaveBeenCalledWith([]));
  });
});

describe('Edição: sobre você (gênero exige consentimento)', () => {
  beforeEach(() => {
    pr.saveAbout.mockResolvedValue();
    ob.grantConsents.mockResolvedValue();
    emptyExtras();
  });

  it('consentimento revogado: salva só nome e bairro', async () => {
    ob.loadSavedBasics.mockResolvedValue({
      displayName: 'Pessoa Teste',
      gender: null,
      seeking: [],
      neighborhood: '',
    });
    ob.activeConsents.mockResolvedValue(['termos', 'privacidade']);
    await render(<EditAboutScreen />);
    expect(await screen.findByText(/a descoberta não mostra pessoas/)).toBeTruthy();
    expect(screen.queryByText('Seu gênero')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(pr.saveAbout).toHaveBeenCalledWith({
        displayName: 'Pessoa Teste',
        neighborhood: '',
        gender: null,
      }),
    );
    expect(ob.grantConsents).not.toHaveBeenCalled();
  });

  it('autorizar de novo registra o consentimento antes de gravar o gênero', async () => {
    ob.loadSavedBasics.mockResolvedValue({
      displayName: 'Pessoa Teste',
      gender: null,
      seeking: [],
      neighborhood: '',
    });
    ob.activeConsents.mockResolvedValue(['termos', 'privacidade']);
    await render(<EditAboutScreen />);
    await fireEvent.press(
      await screen.findByLabelText('Autorizo o uso do meu gênero e preferência'),
    );
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    await fireEvent.press(screen.getByLabelText('Mulher'));
    await fireEvent.press(screen.getByLabelText('Homens'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ob.grantConsents).toHaveBeenCalledWith(['genero_preferencia']));
    expect(pr.saveAbout).toHaveBeenCalledWith({
      displayName: 'Pessoa Teste',
      neighborhood: '',
      gender: { gender: 'mulher', seeking: ['homem'] },
    });
  });

  it('nome vazio não salva', async () => {
    ob.loadSavedBasics.mockResolvedValue({
      displayName: 'Pessoa Teste',
      gender: 'homem',
      seeking: ['mulher'],
      neighborhood: '',
    });
    ob.activeConsents.mockResolvedValue(['genero_preferencia']);
    await render(<EditAboutScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Como quer ser chamado(a)'), '   ');
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });
});

describe('Edição: fotos', () => {
  it('com uma foto só, remover fica desabilitado e há aviso', async () => {
    ob.listPhotos.mockResolvedValue([{ id: 'p1', path: 'u-sintetico/1.jpg', position: 0 }]);
    await render(<EditPhotosScreen />);
    expect(await screen.findByRole('button', { name: 'Remover foto principal' })).toBeDisabled();
    expect(screen.getByText(/precisa de pelo menos uma foto/)).toBeTruthy();
  });

  it('remove após confirmar e adiciona na primeira posição livre', async () => {
    ob.listPhotos.mockResolvedValue([
      { id: 'p1', path: 'u-sintetico/1.jpg', position: 0 },
      { id: 'p2', path: 'u-sintetico/2.jpg', position: 1 },
    ]);
    ob.removePhoto.mockResolvedValue();
    ob.uploadPhoto.mockResolvedValue({ id: 'p3', path: 'u-sintetico/3.jpg', position: 0 });
    jest.mocked(pickProfilePhoto).mockResolvedValue('file:///nova.jpg');
    await render(<EditPhotosScreen />);
    confirmNextAlert('Remover');
    await fireEvent.press(await screen.findByRole('button', { name: 'Remover foto principal' }));
    await waitFor(() =>
      expect(ob.removePhoto).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' })),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Adicionar foto' }));
    await waitFor(() => expect(ob.uploadPhoto).toHaveBeenCalledWith('file:///nova.jpg'));
  });

  it('falha no envio mostra erro', async () => {
    ob.listPhotos.mockResolvedValue([{ id: 'p1', path: 'u-sintetico/1.jpg', position: 0 }]);
    ob.uploadPhoto.mockRejectedValue(new Error('rede'));
    jest.mocked(pickProfilePhoto).mockResolvedValue('file:///nova.jpg');
    await render(<EditPhotosScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Adicionar foto' }));
    expect(
      await screen.findByText('Não foi possível enviar a foto. Tente novamente.'),
    ).toBeTruthy();
  });

  it('foto ilegível/minúscula mostra a mensagem específica em pt-BR', async () => {
    ob.listPhotos.mockResolvedValue([{ id: 'p1', path: 'u-sintetico/1.jpg', position: 0 }]);
    ob.uploadPhoto.mockRejectedValue(new PhotoUnreadableError());
    jest.mocked(pickProfilePhoto).mockResolvedValue('file:///nova.jpg');
    await render(<EditPhotosScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Adicionar foto' }));
    expect(
      await screen.findByText('Não foi possível ler a foto escolhida. Tente outra imagem.'),
    ).toBeTruthy();
  });
});

describe('Edição: disponibilidade e raio (destino do "Ampliar raio")', () => {
  it('muda o raio e salva com os horários', async () => {
    ob.loadSavedAvailability.mockResolvedValue({
      slots: [{ weekday: 5, period: 'noite' }],
      radiusKm: 10,
    });
    ob.saveAvailability.mockResolvedValue();
    await render(<EditAvailabilityScreen />);
    await fireEvent.press(await screen.findByLabelText('20 km'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(ob.saveAvailability).toHaveBeenCalledWith([{ weekday: 5, period: 'noite' }], 20),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it('sem nenhum horário não deixa salvar', async () => {
    ob.loadSavedAvailability.mockResolvedValue({
      slots: [{ weekday: 5, period: 'noite' }],
      radiusKm: 10,
    });
    await render(<EditAvailabilityScreen />);
    await screen.findByLabelText('20 km');
    // sexta (índice 5) à noite; M14-A2 (M14-26): nome da célula da grade "Sexta, noite"
    await act(async () => {
      fireEvent.press(screen.getByRole('checkbox', { name: 'Sexta, noite' }));
    });
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(screen.getByText('Marque pelo menos um horário para salvar.')).toBeTruthy();
  });
});

describe('QA #27 P2-1: falha ao carregar nunca libera salvar', () => {
  /** Cada tela: força a falha da carga, confere erro + "Tentar novamente", Salvar desativado e nenhuma gravação. */
  it('favoritos: não chama set_favorites e "Tentar novamente" recarrega', async () => {
    ob.loadRestaurants.mockResolvedValue([
      { id: 'r1', name: 'Restaurante Fictício', neighborhood: 'Centro' },
    ]);
    ob.loadSavedFavorites.mockRejectedValueOnce(new Error('rede')).mockResolvedValue(['r1']);
    await render(<EditFavoritesScreen />);
    expect(await screen.findByText('Não foi possível carregar os restaurantes.')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Salvar' });
    expect(save).toBeDisabled();
    await fireEvent.press(save);
    expect(ob.saveFavorites).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByLabelText('Restaurante Fictício · Centro')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled();
  });

  it('sobre você: não grava nome/bairro nem consentimento', async () => {
    ob.loadSavedBasics.mockRejectedValue(new Error('rede'));
    ob.activeConsents.mockResolvedValue(['genero_preferencia']);
    await render(<EditAboutScreen />);
    expect(await screen.findByText('Não foi possível carregar seus dados.')).toBeTruthy();
    expect(screen.queryByLabelText('Como quer ser chamado(a)')).toBeNull();
    expect(screen.queryByText(/você não autorizou/i)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(pr.saveAbout).not.toHaveBeenCalled();
    expect(ob.grantConsents).not.toHaveBeenCalled();
  });

  it('disponibilidade: não sobrescreve horários nem raio', async () => {
    ob.loadSavedAvailability.mockRejectedValue(new Error('rede'));
    await render(<EditAvailabilityScreen />);
    expect(await screen.findByText('Não foi possível carregar sua disponibilidade.')).toBeTruthy();
    expect(screen.queryByLabelText('20 km')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(ob.saveAvailability).not.toHaveBeenCalled();
  });

  it('gostos: não grava', async () => {
    ob.loadCatalog.mockResolvedValue([]);
    ob.loadSavedFood.mockRejectedValue(new Error('rede'));
    await render(<EditFoodScreen />);
    expect(await screen.findByText('Não foi possível carregar seus gostos.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(ob.saveFood).not.toHaveBeenCalled();
  });

  it('restrições: não apaga nem revoga', async () => {
    ob.loadCatalog.mockResolvedValue([{ key: 'vegetariano', label: 'Vegetariano' }]);
    ob.loadSavedDietary.mockRejectedValue(new Error('rede'));
    await render(<EditDietaryScreen />);
    expect(await screen.findByText('Não foi possível carregar suas restrições.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(ob.saveDietary).not.toHaveBeenCalled();
  });

  it('enquanto carrega, Salvar fica desativado', async () => {
    ob.loadSavedAvailability.mockReturnValue(new Promise(() => undefined));
    await render(<EditAvailabilityScreen />);
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(screen.getByLabelText('Carregando sua disponibilidade')).toBeTruthy();
  });

  it('fotos: falha na carga mostra "Tentar novamente" e não oferece adicionar', async () => {
    ob.listPhotos
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValue([{ id: 'p1', path: 'u-sintetico/1.jpg', position: 0 }]);
    await render(<EditPhotosScreen />);
    expect(await screen.findByText('Não foi possível carregar suas fotos.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Adicionar foto' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('button', { name: 'Remover foto principal' })).toBeTruthy();
  });
});

describe('QA #27 P3', () => {
  beforeEach(() => {
    ob.loadSavedAvailability.mockResolvedValue({
      slots: [{ weekday: 5, period: 'noite' }],
      radiusKm: 10,
    });
  });

  it('P3-1: só pede confirmação ao sair quando há alteração; "Descartar" continua a navegação', async () => {
    await render(<EditAvailabilityScreen />);
    await screen.findByLabelText('20 km');
    expect(mockPrevent.active).toBe(false);
    await fireEvent.press(screen.getByLabelText('20 km'));
    expect(mockPrevent.active).toBe(true);
    const repeat = jest.fn();
    confirmNextAlert('Descartar');
    mockPrevent.cb?.({ repeat });
    expect(repeat).toHaveBeenCalled();
    // voltar ao valor salvo deixa de ser alteração
    await fireEvent.press(screen.getByLabelText('10 km'));
    expect(mockPrevent.active).toBe(false);
  });

  it('P3-1: depois de salvar, sair não pede confirmação', async () => {
    ob.saveAvailability.mockResolvedValue();
    await render(<EditAvailabilityScreen />);
    await fireEvent.press(await screen.findByLabelText('20 km'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockDisable).toHaveBeenCalled();
    expect(mockPrevent.active).toBe(false);
  });

  it('P3-2: dois toques em Salvar no mesmo tick gravam uma vez (sem aceite duplicado)', async () => {
    ob.loadSavedBasics.mockResolvedValue({
      displayName: 'Pessoa Teste',
      gender: null,
      seeking: [],
      neighborhood: '',
    });
    ob.activeConsents.mockResolvedValue([]);
    let release: () => void = () => undefined;
    ob.grantConsents.mockReturnValue(new Promise<void>((r) => (release = r)));
    pr.saveAbout.mockResolvedValue();
    emptyExtras();
    await render(<EditAboutScreen />);
    await fireEvent.press(
      await screen.findByLabelText('Autorizo o uso do meu gênero e preferência'),
    );
    await fireEvent.press(screen.getByLabelText('Mulher'));
    await fireEvent.press(screen.getByLabelText('Homens'));
    const save = screen.getByRole('button', { name: 'Salvar' });
    await act(async () => {
      fireEvent.press(save);
      fireEvent.press(save);
    });
    await act(async () => release());
    await waitFor(() => expect(pr.saveAbout).toHaveBeenCalledTimes(1));
    expect(ob.grantConsents).toHaveBeenCalledTimes(1);
  });

  it('P3-3: falha ao remover foto recarrega a lista do servidor', async () => {
    ob.listPhotos
      .mockResolvedValueOnce([
        { id: 'p1', path: 'u-sintetico/1.jpg', position: 0 },
        { id: 'p2', path: 'u-sintetico/2.jpg', position: 1 },
      ])
      // o registro saiu antes da falha no storage
      .mockResolvedValueOnce([{ id: 'p2', path: 'u-sintetico/2.jpg', position: 1 }]);
    ob.removePhoto.mockRejectedValue(new Error('storage'));
    await render(<EditPhotosScreen />);
    confirmNextAlert('Remover');
    await fireEvent.press(await screen.findByRole('button', { name: 'Remover foto principal' }));
    expect(
      await screen.findByText(
        'Não foi possível remover a foto. Confira a lista e tente novamente.',
      ),
    ).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Remover foto 2' })).toBeNull(),
    );
    expect(ob.listPhotos).toHaveBeenCalledTimes(2);
  });

  it('P3-4: revogação que não altera nada não anuncia sucesso', async () => {
    pr.loadActiveConsentRecords.mockResolvedValue([
      { type: 'genero_preferencia', version: 'v0-rascunho', grantedAt: '2026-12-01T12:00:00Z' },
    ]);
    pr.countBlocked.mockResolvedValue(0);
    ob.revokeConsent.mockResolvedValue(0);
    const { AccessibilityInfo } = jest.requireActual('react-native');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await render(<PrivacyScreen />);
    await screen.findByText('Autorizado em 01/12/2026');
    confirmNextAlert('Revogar');
    await fireEvent.press(screen.getByRole('button', { name: 'Revogar' }));
    expect(
      await screen.findByText('Esta autorização já não estava ativa. Nada foi alterado.'),
    ).toBeTruthy();
    expect(announce).not.toHaveBeenCalledWith('Autorização revogada');
  });

  it('P3-4: "Sair" fica desativado durante a exclusão', async () => {
    pr.loadActiveConsentRecords.mockResolvedValue([]);
    pr.countBlocked.mockResolvedValue(0);
    jest.mocked(deleteAccount).mockReturnValue(new Promise(() => undefined));
    await render(<PrivacyScreen />);
    await screen.findByText('Você bloqueou 0 pessoas.');
    confirmNextAlert('Excluir');
    await fireEvent.press(screen.getByRole('button', { name: 'Excluir minha conta' }));
    expect(screen.getByRole('button', { name: 'Sair' })).toBeDisabled();
  });

  it('P3-5: pré-visualização mostra a bio real quando existe', async () => {
    pr.loadOwnSummary.mockResolvedValue({
      profileId: 'u-sintetico',
      displayName: 'Pessoa Teste',
      bio: 'Bio sintética de teste',
      age: 29,
      photoPaths: [],
      radiusKm: 10,
    });
    await render(<ProfileScreen />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Ver como os outros me veem' }),
    );
    expect(screen.getByText('Bio sintética de teste')).toBeTruthy();
  });
});

describe('Edição: favoritos', () => {
  beforeEach(() => {
    ob.loadRestaurants.mockResolvedValue([
      { id: 'r1', name: 'Restaurante Fictício', neighborhood: 'Centro' },
      { id: 'r2', name: 'Bistrô Sintético', neighborhood: 'Bairro Teste' },
    ]);
    ob.loadSavedFavorites.mockResolvedValue(['r1', 'r-removido']);
  });

  it('salva sem favoritos de restaurantes que saíram da lista', async () => {
    ob.saveFavorites.mockResolvedValue();
    await render(<EditFavoritesScreen />);
    await fireEvent.press(await screen.findByLabelText('Bistrô Sintético · Bairro Teste'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ob.saveFavorites).toHaveBeenCalledWith(['r1', 'r2']));
    expect(mockBack).toHaveBeenCalled();
  });

  it('erro ao salvar fica na tela', async () => {
    ob.saveFavorites.mockRejectedValue(new Error('rede'));
    await render(<EditFavoritesScreen />);
    await screen.findByLabelText('Bistrô Sintético · Bairro Teste');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Não foi possível salvar. Tente novamente.')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });
});
