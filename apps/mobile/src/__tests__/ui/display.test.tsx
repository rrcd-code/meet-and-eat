import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Avatar, initials } from '@/ui/Avatar';
import { Card } from '@/ui/Card';
import { StepHeader } from '@/ui/components';
import { Logo } from '@/ui/Logo';
import { ProgressBar } from '@/ui/ProgressBar';
import { ScoreBadge } from '@/ui/ScoreBadge';
import { SectionTitle } from '@/ui/SectionTitle';

describe('Avatar', () => {
  it('sem foto mostra o prato ilustrado com iniciais e tem nome acessível', async () => {
    await render(<Avatar name="Ana Beatriz Lima" />);
    expect(screen.getByRole('image', { name: 'Foto de Ana Beatriz Lima' })).toBeTruthy();
    // as iniciais são decorativas: o nome acessível já diz de quem é a foto
    expect(screen.getByText('AL', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('plate-placeholder', { includeHiddenElements: true })).toBeTruthy();
  });

  it('iniciais lidam com nome vazio ou nulo', () => {
    expect(initials(null)).toBe('?');
    expect(initials('  ')).toBe('?');
    expect(initials('bia')).toBe('B');
  });
});

describe('ScoreBadge', () => {
  it('mostra o percentual e anuncia por extenso', async () => {
    await render(<ScoreBadge score={87} />);
    expect(screen.getByText('87%')).toBeTruthy();
    expect(screen.getByLabelText('Compatibilidade de 87 por cento')).toBeTruthy();
  });

  it('limita o valor entre 0 e 100', async () => {
    await render(<ScoreBadge score={140} />);
    expect(screen.getByText('100%')).toBeTruthy();
  });
});

describe('ProgressBar', () => {
  it('expõe min/max/atual ao leitor de tela', async () => {
    await render(<ProgressBar value={2} max={5} accessibilityLabel="Progresso do cadastro" />);
    const bar = screen.getByRole('progressbar', { name: 'Progresso do cadastro' });
    expect(bar).toHaveAccessibilityValue({ min: 0, max: 5, now: 2 });
    expect(screen.getAllByTestId('progress-segment-done')).toHaveLength(2);
    expect(screen.getAllByTestId('progress-segment-todo')).toHaveLength(3);
  });
});

describe('Card', () => {
  it('sem onPress não é botão', async () => {
    await render(
      <Card>
        <Text>Conteúdo</Text>
      </Card>,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('com onPress vira botão com nome', async () => {
    const onPress = jest.fn();
    await render(
      <Card onPress={onPress} accessibilityLabel="Abrir restaurante">
        <Text>Cozinha Teste</Text>
      </Card>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir restaurante' }));
    expect(onPress).toHaveBeenCalled();
  });
});

describe('SectionTitle', () => {
  it('é cabeçalho e a ação é botão', async () => {
    const onPress = jest.fn();
    await render(<SectionTitle title="Restaurantes" action={{ label: 'Ver todos', onPress }} />);
    expect(screen.getByRole('header', { name: 'Restaurantes' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver todos' }));
    expect(onPress).toHaveBeenCalled();
  });
});

describe('Logo', () => {
  it('é uma imagem chamada "Meet & Eat"', async () => {
    await render(<Logo />);
    expect(screen.getByRole('image', { name: 'Meet & Eat' })).toBeTruthy();
  });
});

describe('StepHeader', () => {
  it('mostra o título como cabeçalho e o progresso acessível', async () => {
    await render(<StepHeader step={3} total={5} title="Seus gostos" />);
    expect(screen.getByRole('header', { name: 'Seus gostos' })).toBeTruthy();
    expect(
      screen.getByRole('progressbar', { name: 'Progresso do cadastro' }),
    ).toHaveAccessibilityValue({
      now: 3,
      max: 5,
    });
    // sem tela anterior, sem "Voltar"
    expect(screen.queryByRole('button', { name: 'Voltar ao passo anterior' })).toBeNull();
  });

  it('UX-4: "Voltar" (48dp, rótulo pt-BR) antes da barra e subtítulo de apoio', async () => {
    const onBack = jest.fn();
    await render(
      <StepHeader step={4} total={7} title="Restrições" subtitle="Opcional." onBack={onBack} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar ao passo anterior' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Opcional.')).toBeTruthy();
    expect(screen.getByRole('progressbar')).toHaveAccessibilityValue({ now: 4, max: 7 });
  });
});
