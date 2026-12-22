import { render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import type { MenuItem } from '@/lib/menu-rules';
import { MenuItemRow } from '@/ui/MenuItemRow';

const H = { includeHiddenElements: true };
const item: MenuItem = {
  id: 'i1',
  name: 'Prato Fictício',
  description: '',
  priceCents: 4500,
  tags: [],
  photoPath: 'r1/i1/x.jpg',
};

describe('MenuItemRow', () => {
  afterEach(() => jest.restoreAllMocks());

  it('foto entra com transição curta; com "reduzir movimento" sem transição', async () => {
    const { rerender } = await render(
      <MenuItemRow
        item={item}
        photoUrl="https://example.invalid/x.jpg"
        tagLabels={[]}
        compatible={false}
      />,
    );
    expect(screen.getByTestId('menu-item-photo', H).props.transition).toEqual({ duration: 200 });

    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await rerender(<></>);
    await rerender(
      <MenuItemRow
        item={item}
        photoUrl="https://example.invalid/x.jpg"
        tagLabels={[]}
        compatible={false}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('menu-item-photo', H).props.transition).toEqual({ duration: 0 }),
    );
  });

  it('foto e marcador ficam fora do TalkBack; a linha tem nome com preço por extenso', async () => {
    await render(<MenuItemRow item={item} photoUrl={null} tagLabels={[]} compatible={false} />);
    expect(screen.queryByTestId('menu-item-placeholder')).toBeNull();
    expect(screen.getByTestId('menu-item-placeholder', H)).toBeTruthy();
    expect(screen.getByLabelText('Prato Fictício, 45 reais')).toBeTruthy();
    expect(screen.queryByText('Combina com suas restrições')).toBeNull();
  });
});
