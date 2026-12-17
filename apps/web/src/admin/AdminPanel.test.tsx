import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./ReportsTab', () => ({
  ReportsTab: ({ onOpenPhotos }: { onOpenPhotos: (id: string) => void }) => (
    <button type="button" onClick={() => onOpenPhotos('conta-1')}>
      abrir fotos
    </button>
  ),
}));
vi.mock('./RestaurantsTab', () => ({ RestaurantsTab: () => <p>aba restaurantes</p> }));
vi.mock('./OperatorsTab', () => ({ OperatorsTab: () => <p>aba operadores</p> }));
vi.mock('./MetricsTab', () => ({ MetricsTab: () => <p>aba métricas</p> }));
vi.mock('./PhotosTab', () => ({
  PhotosTab: ({ initialUserId }: { initialUserId: string | null }) => (
    <p>fotos de {initialUserId ?? 'ninguém'}</p>
  ),
}));
vi.mock('../RestaurantPanel', () => ({
  RestaurantPanel: ({ mode }: { mode?: string }) => <p>painel {mode}</p>,
}));

import { AdminPanel } from './AdminPanel';

describe('Área admin: navegação', () => {
  it('abre em Denúncias e troca de seção pelo menu', async () => {
    const user = userEvent.setup();
    const onSignOut = vi.fn();
    render(<AdminPanel onSignOut={onSignOut} />);
    const nav = screen.getByRole('navigation', { name: 'Seções da administração' });
    expect(screen.getByRole('button', { name: 'Denúncias' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(nav.querySelectorAll('button')).toHaveLength(6);

    await user.click(screen.getByRole('button', { name: 'Restaurantes' }));
    expect(screen.getByText('aba restaurantes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Denúncias' })).not.toHaveAttribute('aria-current');

    await user.click(screen.getByRole('button', { name: 'Painel do restaurante' }));
    expect(screen.getByText('painel admin')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sair' }));
    expect(onSignOut).toHaveBeenCalled();
  });

  it('link da denúncia abre Fotos com a conta escolhida', async () => {
    const user = userEvent.setup();
    render(<AdminPanel onSignOut={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'abrir fotos' }));
    expect(screen.getByText('fotos de conta-1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fotos' })).toHaveAttribute('aria-current', 'page');
  });
});
