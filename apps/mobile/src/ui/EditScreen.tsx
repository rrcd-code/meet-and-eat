import type { ReactNode } from 'react';
import { Button } from './Button';
import { ScrollScreen } from './components';
import { Header } from './Header';

/**
 * Moldura das telas de edição do perfil (UX-3): cabeçalho com "Voltar", conteúdo rolável e
 * "Salvar" fixo embaixo. A ordem do leitor de tela segue a visual: voltar → título → campos →
 * salvar.
 */
export function EditScreen({
  title,
  subtitle,
  onBack,
  onSave,
  saveDisabled,
  saving,
  children,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  /** Sem `onSave`, a tela não tem rodapé (ex.: fotos salvam a cada ação). */
  onSave?: () => void;
  saveDisabled?: boolean;
  saving?: boolean;
  children: ReactNode;
}) {
  return (
    <ScrollScreen
      header={<Header title={title} subtitle={subtitle} onBack={onBack} />}
      footer={
        onSave ? (
          <Button
            title="Salvar"
            icon="checkmark"
            onPress={onSave}
            disabled={saveDisabled}
            loading={saving}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollScreen>
  );
}
