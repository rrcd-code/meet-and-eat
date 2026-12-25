import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import DetailsStep from '@/app/(onboarding)/details';
import PromptsStep from '@/app/(onboarding)/prompts';
import EditAboutScreen from '@/app/edit/about';
import * as onboarding from '@/lib/onboarding';
import * as profile from '@/lib/profile';
import * as extras from '@/lib/profile-extras';
import type { MyProfileExtras, MyPromptAnswer } from '@/lib/profile-extras';
import { IntentConfirm } from '@/ui/IntentConfirm';
import { IN_REVIEW_TEXT } from '@/ui/InReviewBadge';

// Fixtures sintéticas (regra 9): ids, perguntas e respostas fictícias.
const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: {
    push: (...a: unknown[]) => mockPush(...a),
    back: (...a: unknown[]) => mockBack(...a),
    canGoBack: () => false,
  },
  usePreventRemove: () => jest.fn(),
}));
jest.mock('@/lib/profile-extras', () => ({
  loadMyExtras: jest.fn(),
  loadPromptCatalog: jest.fn(),
  savePrompt: jest.fn(),
  deletePrompt: jest.fn(),
  reorderPrompts: jest.fn(),
  saveDetails: jest.fn(),
  confirmIntent: jest.fn(),
  dismissIntentConfirm: jest.fn(),
}));
jest.mock('@/lib/profile', () => ({
  loadMyBio: jest.fn(),
  saveBio: jest.fn(),
  saveAbout: jest.fn(),
}));
jest.mock('@/lib/onboarding', () => ({
  loadSavedBasics: jest.fn(),
  activeConsents: jest.fn(),
  grantConsents: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const ex = jest.mocked(extras);
const pr = jest.mocked(profile);
const ob = jest.mocked(onboarding);
const biz = (message: string) => Object.assign(new Error(message), { code: 'P0001' });

const catalog = [
  { key: 'comida_conforto', label: 'Minha comida de conforto depois de um dia difícil:' },
  { key: 'comida_rua', label: 'Comida de rua que eu defendo:' },
  { key: 'cozinho_bem', label: 'Um prato que eu cozinho bem de verdade:' },
];
const answer = (over: Partial<MyPromptAnswer> = {}): MyPromptAnswer => ({
  id: 'a1',
  prompt_key: 'comida_conforto',
  prompt: catalog[0]!.label,
  prompt_active: true,
  position: 1,
  kind: 'texto',
  answer: 'Cuscuz com ovo e café passado.',
  hidden_by_moderation: false,
  ...over,
});
const base = (over: Partial<MyProfileExtras> = {}): MyProfileExtras => ({
  intent: 'namoro_serio',
  intent_confirm_needed: false,
  details: {},
  children_review: null,
  hidden_fields: [],
  profession_hidden_by_moderation: false,
  bio_hidden_by_moderation: false,
  prompts: [],
  intent_filter: [],
  like_quota: { limit: 25, used: 0, remaining: 25, resets_at: '2026-12-24T03:00:00Z' },
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  for (const fn of Object.values(ex)) if (jest.isMockFunction(fn)) fn.mockReset();
  ex.loadPromptCatalog.mockResolvedValue(catalog);
  ex.loadMyExtras.mockResolvedValue(base());
  pr.loadMyBio.mockResolvedValue('');
  pr.saveBio.mockResolvedValue();
  pr.saveAbout.mockResolvedValue();
  ob.loadSavedBasics.mockResolvedValue({
    displayName: 'Pessoa Teste',
    gender: 'mulher',
    seeking: ['homem'],
    neighborhood: '',
  });
  ob.activeConsents.mockResolvedValue(['genero_preferencia']);
});

describe('Passo de respostas do perfil (US-52)', () => {
  it('sem resposta não avança; com 1 resposta avança para "Mais sobre você"', async () => {
    await render(<PromptsStep />);
    const next = await screen.findByRole('button', { name: 'Continuar' });
    expect(next.props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText('0 de 3 respostas. Pelo menos 1 é obrigatória.')).toBeTruthy();

    // cria a primeira resposta
    ex.savePrompt.mockResolvedValue('a1');
    ex.loadMyExtras.mockResolvedValue(base({ prompts: [answer()] }));
    await fireEvent.press(screen.getByRole('button', { name: 'Responder uma pergunta' }));
    await fireEvent.press(screen.getByRole('radio', { name: catalog[0]!.label }));
    await fireEvent.changeText(screen.getByLabelText('Sua resposta'), '  Cuscuz   com ovo  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar resposta' }));
    expect(ex.savePrompt).toHaveBeenCalledWith({
      promptKey: 'comida_conforto',
      answer: 'Cuscuz com ovo',
      answerId: null,
    });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Continuar' }).props.accessibilityState.disabled,
      ).toBe(false),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    expect(mockPush).toHaveBeenCalledWith('/details');
  });

  it('valida tamanho antes de enviar e mostra erro do servidor em pt-BR', async () => {
    await render(<PromptsStep />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Responder uma pergunta' }));
    await fireEvent.press(screen.getByRole('radio', { name: catalog[1]!.label }));
    await fireEvent.changeText(screen.getByLabelText('Sua resposta'), 'a');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar resposta' }));
    expect(screen.getByText('Escreva pelo menos 2 caracteres.')).toBeTruthy();
    expect(ex.savePrompt).not.toHaveBeenCalled();
    expect(screen.getByLabelText('1 de 200 caracteres')).toBeTruthy();

    ex.savePrompt.mockRejectedValue(biz('answer_not_allowed'));
    await fireEvent.changeText(screen.getByLabelText('Sua resposta'), 'me chama no insta');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar resposta' }));
    expect(
      await screen.findByText(
        'Não use contatos, links, @ ou nomes de redes sociais. Combine pelo chat.',
      ),
    ).toBeTruthy();
  });

  it('não oferece pergunta já respondida; 3 respostas escondem "Adicionar"', async () => {
    ex.loadMyExtras.mockResolvedValue(
      base({
        prompts: [
          answer(),
          answer({ id: 'a2', prompt_key: 'comida_rua', prompt: catalog[1]!.label, position: 2 }),
        ],
      }),
    );
    await render(<PromptsStep />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Adicionar resposta' }));
    expect(screen.queryByRole('radio', { name: catalog[0]!.label })).toBeNull();
    expect(screen.getByRole('radio', { name: catalog[2]!.label })).toBeTruthy();
  });

  it('com 3 respostas não há botão de adicionar; reordenar e excluir chamam as RPCs', async () => {
    const three = [
      answer(),
      answer({ id: 'a2', prompt_key: 'comida_rua', prompt: catalog[1]!.label, position: 2 }),
      answer({ id: 'a3', prompt_key: 'cozinho_bem', prompt: catalog[2]!.label, position: 3 }),
    ];
    ex.loadMyExtras.mockResolvedValue(base({ prompts: three }));
    ex.reorderPrompts.mockResolvedValue();
    ex.deletePrompt.mockResolvedValue();
    await render(<PromptsStep />);
    await screen.findByText('3 de 3 respostas. Pelo menos 1 é obrigatória.');
    expect(screen.queryByRole('button', { name: 'Adicionar resposta' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Mover resposta 1 para cima' }).props.accessibilityState
        .disabled,
    ).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Mover resposta 3 para cima' }));
    expect(ex.reorderPrompts).toHaveBeenCalledWith(['a1', 'a3', 'a2']);
    await fireEvent.press(screen.getByRole('button', { name: 'Excluir resposta 2' }));
    await waitFor(() => expect(ex.deletePrompt).toHaveBeenCalledWith('a2'));
  });

  it('a única resposta não pode ser excluída', async () => {
    ex.loadMyExtras.mockResolvedValue(base({ prompts: [answer()] }));
    await render(<PromptsStep />);
    const del = await screen.findByRole('button', { name: 'Excluir resposta 1' });
    expect(del.props.accessibilityState.disabled).toBe(true);
    expect(del.props.accessibilityHint).toBe('Mantenha pelo menos uma resposta no perfil');
  });

  it('moderação: só o autor vê, como "Em análise", sem motivo', async () => {
    ex.loadMyExtras.mockResolvedValue(
      base({
        prompts: [
          answer({ hidden_by_moderation: true }),
          answer({ id: 'a2', prompt_key: 'comida_rua', prompt: catalog[1]!.label, position: 2 }),
        ],
      }),
    );
    await render(<PromptsStep />);
    expect(await screen.findAllByLabelText(IN_REVIEW_TEXT)).toHaveLength(1);
    expect(screen.queryByText(/oculto|denúncia|modera/i)).toBeNull();
  });
});

describe('Mais sobre você (US-56..US-60)', () => {
  it('opcional: "Pular" segue sem gravar', async () => {
    await render(<DetailsStep />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Pular' }));
    expect(ex.saveDetails).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/availability');
  });

  it('grava escolhas, altura, profissão e "Mostrar no perfil" desligado', async () => {
    ex.saveDetails.mockResolvedValue();
    await render(<DetailsStep />);
    // "Mostrar no perfil" só aparece em campo preenchido
    expect(screen.queryByLabelText('Mostrar bebida no perfil')).toBeNull();
    await fireEvent.press((await screen.findAllByRole('radio', { name: 'Às vezes' }))[0]!);
    const toggle = screen.getByLabelText('Mostrar bebida no perfil');
    expect(toggle.props.value).toBe(true); // padrão: ligado ao preencher
    await fireEvent(toggle, 'valueChange', false);
    await fireEvent.changeText(screen.getByLabelText('Altura (cm)'), '1,68');
    await fireEvent.changeText(screen.getByLabelText('Profissão'), 'Chef');
    await fireEvent.press(screen.getByRole('radio', { name: 'Leão' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/availability'));
    expect(ex.saveDetails).toHaveBeenCalledWith(
      expect.objectContaining({
        drinking: 'as_vezes',
        height_cm: 168,
        profession: 'Chef',
        sign: 'leao',
        smoking: null,
      }),
      ['drinking'],
    );
  });

  it('altura fora da faixa bloqueia e erro do servidor aparece em pt-BR', async () => {
    await render(<DetailsStep />);
    await fireEvent.changeText(await screen.findByLabelText('Altura (cm)'), '300');
    expect(screen.getByText('Use centímetros, de 120 a 230.')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Continuar' }).props.accessibilityState.disabled,
    ).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Altura (cm)'), '170');
    ex.saveDetails.mockRejectedValue(biz('answer_not_allowed'));
    await fireEvent.changeText(screen.getByLabelText('Profissão'), 'arroba fulano');
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText(/Não use contatos, links/)).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('edição (tela única "Sobre você", D-34): carrega o salvo, profissão em análise só como "Em análise"', async () => {
    ex.loadMyExtras.mockResolvedValue(
      base({
        details: { profession: 'Sommelier', education: 'superior' },
        hidden_fields: ['education'],
        profession_hidden_by_moderation: true,
      }),
    );
    ex.saveDetails.mockResolvedValue();
    await render(<EditAboutScreen />);
    expect((await screen.findByLabelText('Profissão')).props.value).toBe('Sommelier');
    expect(screen.getByLabelText(IN_REVIEW_TEXT)).toBeTruthy();
    expect(screen.getByLabelText('Mostrar escolaridade no perfil').props.value).toBe(false);
    await fireEvent(screen.getByLabelText('Mostrar escolaridade no perfil'), 'valueChange', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(ex.saveDetails).toHaveBeenCalledWith(
        expect.objectContaining({ profession: 'Sommelier', education: 'superior' }),
        [],
      ),
    );
    expect(mockBack).toHaveBeenCalled();
  });
});

describe('Confirme sua intenção (US-55, uma vez)', () => {
  it('não aparece para quem não foi migrado', async () => {
    await render(<IntentConfirm />);
    await waitFor(() => expect(ex.loadMyExtras).toHaveBeenCalled());
    expect(screen.queryByText('Confirme sua intenção')).toBeNull();
  });

  it('migrado: mostra as 4 opções com a atual marcada e confirma no servidor', async () => {
    ex.loadMyExtras.mockResolvedValue(
      base({ intent: 'ainda_descobrindo', intent_confirm_needed: true }),
    );
    ex.confirmIntent.mockResolvedValue();
    await render(<IntentConfirm />);
    expect(await screen.findByText('Confirme sua intenção')).toBeTruthy();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.props.accessibilityLabel)).toEqual([
      'Namoro sério',
      'Casual',
      'Amizade',
      'Ainda descobrindo',
    ]);
    expect(
      screen.getByRole('radio', { name: 'Ainda descobrindo' }).props.accessibilityState.selected,
    ).toBe(true);
    await fireEvent.press(screen.getByRole('radio', { name: 'Casual' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(ex.confirmIntent).toHaveBeenCalledWith('casual'));
    await waitFor(() => expect(screen.queryByText('Confirme sua intenção')).toBeNull());
  });

  it('D-24 "uma vez só": fechar no X conta como visto — apaga a marca sem mudar a intenção', async () => {
    ex.loadMyExtras.mockResolvedValue(base({ intent: 'casual', intent_confirm_needed: true }));
    ex.dismissIntentConfirm.mockResolvedValue();
    const first = await render(<IntentConfirm />);
    expect(await screen.findByText('Confirme sua intenção')).toBeTruthy();
    const closes = screen.getAllByRole('button', { name: 'Fechar' });
    await fireEvent.press(closes[closes.length - 1]!);
    await waitFor(() => expect(screen.queryByText('Confirme sua intenção')).toBeNull());
    expect(ex.dismissIntentConfirm).toHaveBeenCalledTimes(1);
    expect(ex.confirmIntent).not.toHaveBeenCalled();
    // próxima abertura do app: o servidor já não pede a confirmação
    await first.unmount();
    ex.loadMyExtras.mockResolvedValue(base({ intent: 'casual', intent_confirm_needed: false }));
    await render(<IntentConfirm />);
    await waitFor(() => expect(ex.loadMyExtras).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Confirme sua intenção')).toBeNull();
  });

  it('fechar com falha de rede: tenta apagar a marca mais uma vez e não reabre', async () => {
    ex.loadMyExtras.mockResolvedValue(base({ intent: 'casual', intent_confirm_needed: true }));
    ex.dismissIntentConfirm.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce();
    await render(<IntentConfirm />);
    const closes = await screen.findAllByRole('button', { name: 'Fechar' });
    await fireEvent.press(closes[closes.length - 1]!);
    await waitFor(() => expect(ex.dismissIntentConfirm).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Confirme sua intenção')).toBeNull();
  });

  it('confirmar não chama o "fechar" (a confirmação já apaga a marca)', async () => {
    ex.loadMyExtras.mockResolvedValue(base({ intent: 'casual', intent_confirm_needed: true }));
    ex.confirmIntent.mockResolvedValue();
    await render(<IntentConfirm />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.queryByText('Confirme sua intenção')).toBeNull());
    expect(ex.dismissIntentConfirm).not.toHaveBeenCalled();
  });

  it('com a confirmação em andamento, fechar não esconde a folha', async () => {
    ex.loadMyExtras.mockResolvedValue(base({ intent: 'casual', intent_confirm_needed: true }));
    let done!: () => void;
    ex.confirmIntent.mockReturnValue(new Promise<void>((r) => (done = r)));
    await render(<IntentConfirm />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Confirmar' }));
    const closes = screen.getAllByRole('button', { name: 'Fechar' });
    await fireEvent.press(closes[closes.length - 1]!);
    expect(screen.getByText('Confirme sua intenção')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar' }));
    expect(ex.confirmIntent).toHaveBeenCalledTimes(1);
    done();
    await waitFor(() => expect(screen.queryByText('Confirme sua intenção')).toBeNull());
  });

  it('erro ao confirmar fica na tela em pt-BR', async () => {
    ex.loadMyExtras.mockResolvedValue(base({ intent: 'casual', intent_confirm_needed: true }));
    ex.confirmIntent.mockRejectedValue(new Error('network'));
    await render(<IntentConfirm />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Não foi possível confirmar. Tente novamente.')).toBeTruthy();
  });
});
