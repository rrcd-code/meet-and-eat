import { useState } from 'react';
import { RestaurantPanel } from '../RestaurantPanel';
import { MetricsTab } from './MetricsTab';
import { ModerationTab } from './ModerationTab';
import { OperatorsTab } from './OperatorsTab';
import { PhotosTab } from './PhotosTab';
import { ReportsTab } from './ReportsTab';
import { RestaurantsTab } from './RestaurantsTab';

export type AdminTab =
  'denuncias' | 'moderacao' | 'restaurantes' | 'operadores' | 'fotos' | 'metricas' | 'painel';

const TABS: { value: AdminTab; label: string }[] = [
  { value: 'denuncias', label: 'Denúncias' },
  { value: 'moderacao', label: 'Moderação' },
  { value: 'restaurantes', label: 'Restaurantes' },
  { value: 'operadores', label: 'Acessos' },
  { value: 'fotos', label: 'Fotos' },
  { value: 'metricas', label: 'Métricas' },
  { value: 'painel', label: 'Painel do restaurante' },
];

/** Área da administração da plataforma (Marco 5). Toda autorização real é feita no banco. */
export function AdminPanel({ onSignOut }: { onSignOut: () => void }) {
  const [tab, setTab] = useState<AdminTab>('denuncias');
  const [photoUser, setPhotoUser] = useState<{ id: string | null; seq: number }>({
    id: null,
    seq: 0,
  });
  const [contentUser, setContentUser] = useState<{ id: string | null; seq: number }>({
    id: null,
    seq: 0,
  });

  return (
    <main className="panel">
      <header className="panel-header">
        <h1>Administração</h1>
        <button type="button" className="secondary" onClick={onSignOut}>
          Sair
        </button>
      </header>
      <nav aria-label="Seções da administração" className="admin-nav">
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            className="chip"
            aria-current={tab === t.value ? 'page' : undefined}
            onClick={() => setTab(t.value)}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {tab === 'denuncias' ? (
        <ReportsTab
          onOpenPhotos={(id) => {
            setPhotoUser((p) => ({ id, seq: p.seq + 1 }));
            setTab('fotos');
          }}
          onOpenContent={(id) => {
            setContentUser((p) => ({ id, seq: p.seq + 1 }));
            setTab('moderacao');
          }}
        />
      ) : null}
      {tab === 'moderacao' ? (
        <ModerationTab key={contentUser.seq} initialUserId={contentUser.id} />
      ) : null}
      {tab === 'restaurantes' ? <RestaurantsTab /> : null}
      {tab === 'operadores' ? <OperatorsTab /> : null}
      {tab === 'fotos' ? <PhotosTab key={photoUser.seq} initialUserId={photoUser.id} /> : null}
      {tab === 'metricas' ? <MetricsTab /> : null}
      {tab === 'painel' ? <RestaurantPanel mode="admin" /> : null}
    </main>
  );
}
