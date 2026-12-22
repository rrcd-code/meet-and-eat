import { useRef, useState } from 'react';
import { ConfirmDialog } from '../components/Dialog';
import { roleLabel, type PanelRole } from '../lib/menu-view';
import { removeMember, teamErrorMessage } from '../lib/team';

interface Props {
  restaurantId: string;
  restaurantName: string;
  role: PanelRole;
  currentUserId: string;
  onLeft: () => void;
}

/**
 * Gerente e funcionário saem sozinhos do restaurante (M8A-04: qualquer membro sai; QA PR #32, P3-1). O dono sai
 * pela aba Equipe (com a trava do último dono); o admin não é membro.
 */
export function LeaveRestaurant({
  restaurantId,
  restaurantName,
  role,
  currentUserId,
  onLeft,
}: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);

  if (role !== 'gerente' && role !== 'funcionario') return null;

  async function leave() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await removeMember(restaurantId, currentUserId);
      setOpen(false);
      onLeft();
    } catch (e) {
      setError(teamErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="link"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Sair deste restaurante
      </button>
      {open ? (
        <ConfirmDialog
          title={`Sair de ${restaurantName}`}
          confirmLabel="Sair do restaurante"
          danger
          busy={busy}
          error={error}
          description={
            <p className="muted">
              Você deixa de ser {roleLabel(role).toLowerCase()} de {restaurantName} e perde o acesso
              aos pedidos e ao cardápio. Para voltar, o dono precisa convidar você de novo. A ação é
              registrada na auditoria.
            </p>
          }
          onCancel={() => {
            setOpen(false);
            setError(null);
            trigger.current?.focus();
          }}
          onConfirm={() => void leave()}
        />
      ) : null}
    </>
  );
}
