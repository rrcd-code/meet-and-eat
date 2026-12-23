import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { loadRestaurantMenu } from '@/lib/menu';
import type { MenuRow } from '@/lib/menu-rules';
import { SurpriseMenuPicker, type ChosenMenuItem } from '@/ui/SurpriseMenuPicker';

// GK39-1 / GK39-2 (P3 do PR #39). Cardápio fictício (regra 9).
jest.mock('@/lib/menu', () => ({ loadRestaurantMenu: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const row = (id: string, name: string): MenuRow => ({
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
const menu = jest.mocked(loadRestaurantMenu);

function Harness({ initial, onSelect }: { initial: ChosenMenuItem | null; onSelect?: jest.Mock }) {
  const [selected, setSelected] = useState(initial);
  return (
    <SurpriseMenuPicker
      restaurantId="r1"
      selected={selected}
      onSelect={(i) => {
        onSelect?.(i);
        setSelected(i);
      }}
    />
  );
}

beforeEach(() => menu.mockReset());

describe('SurpriseMenuPicker', () => {
  it('GK39-1: rádio marcado anuncia checked (igual ao RestaurantCard)', async () => {
    menu.mockResolvedValue([row('i1', 'Tapioca Fictícia')]);
    await render(<Harness initial={{ id: 'i1', name: 'Tapioca Fictícia' }} />);
    const radio = await screen.findByRole('radio', { name: /^Tapioca Fictícia, / });
    expect(radio.props.accessibilityState).toEqual({ selected: true, checked: true });
    expect(screen.getByRole('radio', { name: 'Sem prato' }).props.accessibilityState).toEqual({
      selected: false,
      checked: false,
    });
  });

  it('GK39-2: prato salvo que esgotou é limpo, com aviso; "Sem prato" fica marcado', async () => {
    menu.mockResolvedValue([row('i2', 'Cuscuz Fictício')]);
    const onSelect = jest.fn();
    await render(<Harness initial={{ id: 'i1', name: 'Tapioca Fictícia' }} onSelect={onSelect} />);
    expect(
      await screen.findByText(
        '"Tapioca Fictícia" não está mais disponível. Escolha outro prato ou siga sem prato.',
      ),
    ).toBeTruthy();
    expect(onSelect).toHaveBeenCalledWith(null);
    await waitFor(() =>
      expect(
        screen.getByRole('radio', { name: 'Sem prato' }).props.accessibilityState.checked,
      ).toBe(true),
    );
    // escolher outro prato tira o aviso
    await fireEvent.press(screen.getByRole('radio', { name: /^Cuscuz Fictício, / }));
    expect(screen.queryByTestId('dish-unavailable')).toBeNull();
  });

  it('prato salvo ainda disponível: nada muda', async () => {
    menu.mockResolvedValue([row('i1', 'Tapioca Fictícia')]);
    const onSelect = jest.fn();
    await render(<Harness initial={{ id: 'i1', name: 'Tapioca Fictícia' }} onSelect={onSelect} />);
    await screen.findByRole('radio', { name: /^Tapioca Fictícia, / });
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByTestId('dish-unavailable')).toBeNull();
  });
});
