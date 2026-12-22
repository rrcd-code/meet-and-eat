import { Button } from './Button';
import { ErrorText } from './Toast';

/** Falha na carga inicial de uma tela de edição: mensagem + "Tentar novamente". */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <>
      <ErrorText>{message}</ErrorText>
      <Button title="Tentar novamente" variant="secondary" icon="refresh" onPress={onRetry} />
    </>
  );
}
