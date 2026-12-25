import { fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  CUISINE_EMOJI,
  deriveProfileBlocks,
  reasonIcon,
  splitCuisineLabels,
} from '@/lib/profile-blocks';
import type { Candidate } from '@/lib/discovery';
import { ProfileDetail } from '@/ui/ProfileDetail';

jest.mock('@/lib/discovery', () => ({ photoUrl: jest.fn().mockResolvedValue(null) }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const base: Candidate = {
  profile_id: 'b',
  display_name: 'Bia',
  age: 29,
  bio: null,
  distance_km: 5,
  score: 72,
  reasons: [],
  has_common_slot: false,
  photo_paths: ['b/1.jpg', 'b/2.jpg'],
};

describe('deriveProfileBlocks (só o que o feed expõe)', () => {
  it('extrai culinárias, estilo, horário, favorito e preço dos motivos do servidor', () => {
    const b = deriveProfileBlocks(
      [
        'Vocês dois curtem Japonesa e Nordestina',
        'Mesmo estilo de saída: boteco descontraído',
        'Ambos livres sábado à tarde',
      ],
      true,
    );
    expect(b.commonCuisines).toEqual([
      { label: 'Japonesa', emoji: '🍣' },
      { label: 'Nordestina', emoji: '🥘' },
    ]);
    expect(b.commonStyle).toBe('boteco descontraído');
    expect(b.commonSlot).toBe('sábado à tarde');
    expect(b.commonFavorite).toBe(false);
    const f = deriveProfileBlocks(
      ['Vocês têm restaurante favorito em comum', 'Faixa de preço em comum'],
      false,
    );
    expect(f.commonFavorite).toBe(true);
    expect(f.samePrice).toBe(true);
    expect(f.commonCuisines).toEqual([]);
  });

  it('não quebra rótulos com " e " no meio (QA P2-2)', () => {
    expect(
      deriveProfileBlocks(['Vocês dois curtem Café e doces e Petiscos'], false).commonCuisines,
    ).toEqual([
      { label: 'Café e doces', emoji: '🍰' },
      { label: 'Petiscos', emoji: '🍢' },
    ]);
    expect(splitCuisineLabels('Japonesa e Café e doces')).toEqual(['Japonesa', 'Café e doces']);
    expect(splitCuisineLabels('Café e doces')).toEqual(['Café e doces']);
    // rótulo novo no catálogo (desconhecido do app) não é picotado
    expect(splitCuisineLabels('Comida de buteco e Japonesa')).toEqual([
      'Comida de buteco',
      'Japonesa',
    ]);
    expect(splitCuisineLabels('Pão e vinho')).toEqual(['Pão e vinho']);
  });

  it('o mapa de emojis cobre exatamente os rótulos do catálogo semeado no banco', () => {
    const sql = readFileSync(
      join(__dirname, '../../../../supabase/migrations/20261211010000_onboarding.sql'),
      'utf8',
    );
    const block = sql.split('insert into public.catalog_cuisines')[1]!.split(';')[0]!;
    const labels = [...block.matchAll(/\('[a-z_]+', '([^']+)', \d+\)/g)].map((m) => m[1]);
    expect(labels.length).toBe(16);
    expect(Object.keys(CUISINE_EMOJI).sort()).toEqual([...labels].sort());
  });

  it('culinária fora do mapa recebe emoji genérico; cada motivo tem ícone', () => {
    expect(deriveProfileBlocks(['Vocês dois curtem Etíope'], false).commonCuisines[0]?.emoji).toBe(
      '🍽️',
    );
    expect(reasonIcon('Ambos livres sexta à noite')).toBe('calendar-outline');
    expect(reasonIcon('Algo novo')).toBe('checkmark-circle-outline');
  });
});

describe('ProfileDetail', () => {
  it('sem motivos: omite os blocos sem dado e mostra disponibilidade honesta', async () => {
    await render(
      <ProfileDetail
        candidate={base}
        onClose={jest.fn()}
        onLike={jest.fn()}
        onPass={jest.fn()}
        onReport={jest.fn()}
      />,
    );
    expect(screen.getByText('Bia, 29')).toBeTruthy();
    expect(screen.getByLabelText('Compatibilidade de 72 por cento')).toBeTruthy();
    expect(screen.queryByText('Por que combinam')).toBeNull();
    expect(screen.queryByText('Cozinhas em comum')).toBeNull();
    expect(screen.getByText('Ainda sem horário em comum.')).toBeTruthy();
    // D-34: todas as fotos ficam no carrossel horizontal
    expect(screen.getByLabelText(/^Foto 2 de \d$/)).toBeTruthy();
  });

  it('ações: fechar, curtir, passar e denunciar', async () => {
    const h = { onClose: jest.fn(), onLike: jest.fn(), onPass: jest.fn(), onReport: jest.fn() };
    await render(
      <ProfileDetail candidate={{ ...base, reasons: ['Faixa de preço em comum'] }} {...h} />,
    );
    expect(screen.getByLabelText('Faixa de preço em comum')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Passar' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Denunciar Bia' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Fechar perfil' }));
    expect(h.onLike).toHaveBeenCalledTimes(1);
    expect(h.onPass).toHaveBeenCalledTimes(1);
    expect(h.onReport).toHaveBeenCalledTimes(1);
    expect(h.onClose).toHaveBeenCalledTimes(1);
  });

  it('sem candidato não renderiza nada', async () => {
    await render(
      <ProfileDetail
        candidate={null}
        onClose={jest.fn()}
        onLike={jest.fn()}
        onPass={jest.fn()}
        onReport={jest.fn()}
      />,
    );
    expect(screen.toJSON()).toBeNull();
  });
});
