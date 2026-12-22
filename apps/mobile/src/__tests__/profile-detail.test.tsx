import { fireEvent, render, screen } from '@testing-library/react-native';
import { deriveProfileBlocks, reasonIcon } from '@/lib/profile-blocks';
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
      ['Vocês têm restaurante favorito em comum', 'Mesma faixa de preço'],
      false,
    );
    expect(f.commonFavorite).toBe(true);
    expect(f.samePrice).toBe(true);
    expect(f.commonCuisines).toEqual([]);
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
    // a 2ª foto entra no fim quando há poucos blocos
    expect(screen.getByLabelText('Foto 2 de Bia')).toBeTruthy();
  });

  it('ações: fechar, curtir, passar e denunciar', async () => {
    const h = { onClose: jest.fn(), onLike: jest.fn(), onPass: jest.fn(), onReport: jest.fn() };
    await render(
      <ProfileDetail candidate={{ ...base, reasons: ['Mesma faixa de preço'] }} {...h} />,
    );
    expect(screen.getByLabelText('Mesma faixa de preço')).toBeTruthy();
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
