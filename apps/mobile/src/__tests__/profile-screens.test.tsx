import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import ProfileScreen from '@/app/(tabs)/profile';
import EditAboutScreen from '@/app/edit/about';
import EditAvailabilityScreen from '@/app/edit/availability';
import EditDietaryScreen from '@/app/edit/dietary';
import EditFoodScreen from '@/app/edit/food';
import EditPhotosScreen from '@/app/edit/photos';
import PrivacyScreen from '@/app/privacy';
import { deleteAccount } from '@/lib/chat';
import * as onboarding from '@/lib/onboarding';
import * as profile from '@/lib/profile';
import { pickProfilePhoto } from '@/lib/photos';

// Fixtures sintéticas: nomes, caminhos e datas fictícios.
const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: {
      push: (...a: unknown[]) => mockPush(...a),
      back: (...a: unknown[]) => mockBack(...a),
    },
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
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
}));
jest.mock('@/lib/profile', () => ({
  ...jest.requireActual('@/lib/profile'),
  loadOwnSummary: jest.fn(),
  loadActiveConsentRecords: jest.fn(),
  countBlocked: jest.fn(),
  saveAbout: jest.fn(),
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

/** Confirma o botão destrutivo do próximo Alert. */
function confirmNextAlert(label: string) {
  jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
    buttons?.find((b) => b.text === label)?.onPress?.();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Perfil próprio (UX-3)', () => {
  beforeEach(() => {
    pr.loadOwnSummary.mockResolvedValue({
      profileId: 'u-sintetico',
      displayName: 'Pessoa Teste',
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
    await fireEvent.press(screen.getByRole('button', { name: 'Ver como os outros me veem' }));
    expect(await screen.findByText(/Assim as pessoas veem seu perfil/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Curtir' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Denunciar/ })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Fechar perfil' }));
    expect(screen.queryByText(/Assim as pessoas veem/)).toBeNull();
  });

  it('erro ao carregar vira mensagem, sem quebrar a tela', async () => {
    pr.loadOwnSummary.mockRejectedValue(new Error('rede'));
    await render(<ProfileScreen />);
    expect(await screen.findByText('Não foi possível carregar seu perfil.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Privacidade e dados/ })).toBeTruthy();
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
    ob.revokeConsent.mockResolvedValue();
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
      priceRange: 2,
      intent: 'conhecer_pessoas',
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
        priceRange: 2,
        intent: 'conhecer_pessoas',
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
    await waitFor(() => expect(ob.uploadPhoto).toHaveBeenCalledWith('file:///nova.jpg', 0));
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
    // sexta (índice 5) à noite: o 6º grupo de "Noite"
    await act(async () => {
      fireEvent.press(screen.getAllByLabelText('Noite')[5]!);
    });
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(screen.getByText('Marque pelo menos um horário para salvar.')).toBeTruthy();
  });
});
