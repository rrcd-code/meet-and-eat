// Mock compartilhado de ../lib/admin para os testes dos componentes admin: mantém textos, tipos e
// validações reais (admin-view) e troca só as chamadas de rede.
import { vi } from 'vitest';

export async function adminLibMock() {
  return {
    ...(await vi.importActual<typeof import('../lib/admin-view')>('../lib/admin-view')),
    listReports: vi.fn(),
    getReport: vi.fn(),
    resolveReport: vi.fn(),
    reinstateAccount: vi.fn(),
    listRestaurants: vi.fn(),
    upsertRestaurant: vi.fn(),
    setRestaurantStatus: vi.fn(),
    setRestaurantHours: vi.fn(),
    loadCatalogs: vi.fn(),
    listOperators: vi.fn(),
    inviteOperator: vi.fn(),
    unlinkOperator: vi.fn(),
    listProfilePhotos: vi.fn(),
    removePhoto: vi.fn(),
    metricsFunnel: vi.fn(),
    metricsD30: vi.fn(),
  };
}

/** Mock de ../lib/moderation: textos e helpers reais (moderation-view), rede trocada. */
export async function moderationLibMock() {
  return {
    ...(await vi.importActual<typeof import('../lib/moderation-view')>('../lib/moderation-view')),
    listReviewQueue: vi.fn(),
    moderateContent: vi.fn(),
    clearReview: vi.fn(),
    getProfileContent: vi.fn(),
  };
}
