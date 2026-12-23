import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { onboardingStep } from '@/lib/onboarding-rules';
import {
  loadMyExtras,
  loadPromptCatalog,
  type MyPromptAnswer,
  type PromptOption,
} from '@/lib/profile-extras';
import { hasRequiredPrompt } from '@/lib/profile-extras-rules';
import { Body, PrimaryButton, ScrollScreen, StepHeader } from '@/ui/components';
import { LoadError } from '@/ui/LoadError';
import { PromptsEditor } from '@/ui/PromptsEditor';
import { SkeletonGroup } from '@/ui/Skeleton';
import { stepBack } from '@/ui/stepBack';

/** Passo "Respostas do perfil" (US-52): 1 obrigatória, até 3. Cada resposta grava na hora. */
export default function PromptsStep() {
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
    <ScrollScreen
      footer={
        <PrimaryButton
          title="Continuar"
          onPress={() => router.push('/details')}
          disabled={status !== 'ready' || !hasRequiredPrompt(answers)}
        />
      }
    >
      <StepHeader
        {...onboardingStep('prompts')}
        onBack={stepBack()}
        title="Mostre seu jeito à mesa"
        subtitle="Escolha perguntas e responda do seu jeito. Pelo menos 1 é obrigatória; até 3."
      />
      {status === 'loading' ? <SkeletonGroup accessibilityLabel="Carregando perguntas" /> : null}
      {status === 'error' ? (
        <LoadError
          message="Não foi possível carregar as perguntas."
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
    </ScrollScreen>
  );
}
