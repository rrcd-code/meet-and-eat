import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/admin', async () => (await import('./test-mocks')).adminLibMock());

import * as api from '../lib/admin';
import { AdminError } from '../lib/admin-view';
import { MetricsTab } from './MetricsTab';

const mocked = vi.mocked(api);
const NOW = new Date('2026-12-17T15:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  mocked.metricsFunnel.mockResolvedValue([
    { month: '2026-11-01', step: 'onboarding_concluido', people: 40, suppressed: false },
    { month: '2026-11-01', step: 'match', people: 20, suppressed: false },
    { month: '2026-11-01', step: 'primeira_mensagem', people: 10, suppressed: false },
    { month: '2026-11-01', step: 'proposta_encontro', people: 0, suppressed: true },
    { month: '2026-11-01', step: 'reserva_confirmada', people: 0, suppressed: false },
  ]);
  mocked.metricsD30.mockResolvedValue([
    {
      cohort_month: '2026-09-01',
      cohort_size: 30,
      retained_d30: 10,
      rate: 0.33,
      suppressed: false,
    },
    { cohort_month: '2026-10-01', cohort_size: 0, retained_d30: 0, rate: null, suppressed: true },
  ]);
});

function forms() {
  return {
    funnel: screen.getByRole('form', { name: 'Período do funil' }),
    d30: screen.getByRole('form', { name: 'Período da coorte D30' }),
  };
}

describe('Métricas (US-33)', () => {
  it('padrão: últimos 3 meses fechados; mês corrente não é oferecido', async () => {
    const user = userEvent.setup();
    render(<MetricsTab now={NOW} />);
    const { funnel, d30 } = forms();
    expect(within(funnel).getByLabelText('De')).toHaveValue('2026-09');
    expect(within(funnel).getByLabelText('Até')).toHaveValue('2026-11');
    expect(within(funnel).getByLabelText('Até')).toHaveAttribute('max', '2026-11');
    expect(within(d30).getByLabelText('Até')).toHaveValue('2026-10');
    await user.click(within(funnel).getByRole('button', { name: 'Consultar' }));
    await waitFor(() => expect(mocked.metricsFunnel).toHaveBeenCalledWith('2026-09', '2026-11'));
  });

  it('célula suprimida aparece como <5 (oculto), zero real aparece como 0', async () => {
    const user = userEvent.setup();
    render(<MetricsTab now={NOW} />);
    await user.click(within(forms().funnel).getByRole('button', { name: 'Consultar' }));
    const table = await screen.findByRole('table');
    expect(within(table).getByText(/nov/i)).toBeInTheDocument();
    const row = (label: string) =>
      within(within(table).getByRole('rowheader', { name: label }).closest('tr')!);
    expect(row('Onboarding concluído').getByText('40')).toBeInTheDocument();
    expect(row('Proposta de encontro').getByTitle('Oculto: entre 1 e 4 pessoas')).toHaveTextContent(
      '<5 (oculto)',
    );
    expect(row('Reserva confirmada').getByText('0')).toBeInTheDocument();
  });

  it('D30 oculto mostra explicação e não mostra números', async () => {
    const user = userEvent.setup();
    render(<MetricsTab now={NOW} />);
    const { d30 } = forms();
    await user.clear(within(d30).getByLabelText('De'));
    await user.type(within(d30).getByLabelText('De'), '2026-09');
    await user.click(within(d30).getByRole('button', { name: 'Consultar' }));
    await waitFor(() => expect(mocked.metricsD30).toHaveBeenCalledWith('2026-09', '2026-10'));
    const table = await screen.findByRole('table', { name: 'Retenção D30' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('33%');
    expect(rows[2]).toHaveTextContent(/oculto/);
    expect(rows[2]).not.toHaveTextContent(/\d+%/);
  });

  it('período inválido não chama o servidor; erro do servidor é traduzido', async () => {
    const user = userEvent.setup();
    render(<MetricsTab now={NOW} />);
    const { funnel } = forms();
    const from = within(funnel).getByLabelText('De');
    await user.clear(from);
    await user.type(from, '2025-01');
    await user.click(within(funnel).getByRole('button', { name: 'Consultar' }));
    expect(within(funnel).getByRole('alert')).toHaveTextContent('No máximo 12 meses.');
    expect(mocked.metricsFunnel).not.toHaveBeenCalled();

    mocked.metricsFunnel.mockRejectedValue(new AdminError('invalid_range'));
    await user.clear(from);
    await user.type(from, '2026-10');
    await user.click(within(funnel).getByRole('button', { name: 'Consultar' }));
    expect(await screen.findByText(/Período inválido/)).toBeInTheDocument();
  });
});
