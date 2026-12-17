import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'u1' } } } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));
vi.mock('./lib/api', () => ({
  loadRole: vi.fn(),
  sendCode: vi.fn(),
  verifyCode: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock('./admin/AdminPanel', () => ({ AdminPanel: () => <h1>Área admin</h1> }));
vi.mock('./RestaurantPanel', () => ({
  RestaurantPanel: ({ mode }: { mode?: string }) => (
    <h1>Painel do restaurante {mode ?? 'operator'}</h1>
  ),
}));

import App from './App';
import { loadRole } from './lib/api';

beforeEach(() => vi.clearAllMocks());

describe('roteamento por papel (platform_role)', () => {
  it('admin ativo vai para a área admin', async () => {
    vi.mocked(loadRole).mockResolvedValue({ role: 'admin', status: 'active' });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Área admin' })).toBeInTheDocument();
  });
  it('operador ativo vai para o painel do restaurante (modo operador)', async () => {
    vi.mocked(loadRole).mockResolvedValue({ role: 'restaurant_operator', status: 'active' });
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Painel do restaurante operator' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Área admin')).not.toBeInTheDocument();
  });
  it.each([
    ['admin', 'suspended'],
    ['admin', 'banned'],
    ['user', 'active'],
  ] as const)('%s com status %s fica restrito', async (role, status) => {
    vi.mocked(loadRole).mockResolvedValue({ role, status });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Acesso restrito' })).toBeInTheDocument();
  });
});
