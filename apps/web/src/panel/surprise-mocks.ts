// Mock compartilhado de lib/surprises: mantém textos, regras e erros reais (surprise-view) e troca só a rede.
import { vi } from 'vitest';

export async function surpriseLibMock() {
  return {
    ...(await vi.importActual<typeof import('../lib/surprise-view')>('../lib/surprise-view')),
    listSurprises: vi.fn().mockResolvedValue([]),
    acceptSurprise: vi.fn(),
    declineSurprise: vi.fn(),
    cancelSurpriseByRestaurant: vi.fn(),
    adminGetSurprise: vi.fn(),
    adminGetReportSurprise: vi.fn(),
    adminModerateNote: vi.fn(),
    adminCancelSurprise: vi.fn(),
  };
}
