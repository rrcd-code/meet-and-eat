import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  loadMyExtras,
  loadPromptCatalog,
  type MyPromptAnswer,
  type PromptOption,
} from '@/lib/profile-extras';
import { Body } from '@/ui/components';
import { EditScreen } from '@/ui/EditScreen';
import { LoadError } from '@/ui/LoadError';
import { PromptsEditor } from '@/ui/PromptsEditor';
import { SkeletonGroup } from '@/ui/Skeleton';

/** Respostas do perfil (US-52): cada ação grava na hora, como as fotos (sem "Salvar"). */
export default function EditPromptsScreen() {
  const [catalog, setCatalog] = useState<PromptOption[]>([]);
  const [answers, setAnswers] = useState<MyPromptAnswer[]>([]);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [attempt, setAttempt] = useState(0);

  const reload = useCallback(async () => {
    setAnswers((await loadMyExtras()).prompts);
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([loadPromptCatalog(), loadMyExtras()])
      .then(([c, e]) => {
        if (!alive) return;
        setCatalog(c);
        setAnswers(e.prompts);
        setStatus('ready');
      })
      .catch(() => alive && setStatus('error'));
    return () => {
      alive = false;
    };
  }, [attempt]);

  return (
    <EditScreen title="Respostas do perfil" subtitle="Até 3, pelo menos 1" onBack={router.back}>
      {status === 'loading' ? <SkeletonGroup accessibilityLabel="Carregando respostas" /> : null}
      {status === 'error' ? (
        <LoadError
          message="Não foi possível carregar suas respostas."
          onRetry={() => {
            setStatus('loading');
            setAttempt((a) => a + 1);
          }}
        />
      ) : null}
      {status === 'ready' ? (
        <>
          <PromptsEditor answers={answers} catalog={catalog} onChanged={reload} />
          <Body>Não use contatos, links ou redes sociais: vocês combinam tudo pelo chat.</Body>
        </>
      ) : null}
    </EditScreen>
  );
}
