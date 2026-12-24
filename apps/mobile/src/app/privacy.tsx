import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AccessibilityInfo, Alert, StyleSheet, Text, View } from 'react-native';
import { signOut } from '@/lib/auth';
import { deleteAccount } from '@/lib/chat';
import { revokeConsent, type ConsentType } from '@/lib/onboarding';
import {
  countBlocked,
  formatDate,
  loadActiveConsentRecords,
  type ConsentRecord,
} from '@/lib/profile';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Body, ErrorText, Notice, ScrollScreen } from '@/ui/components';
import { Header } from '@/ui/Header';
import { SectionTitle } from '@/ui/SectionTitle';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, spacing, type } from '@/ui/theme';

/** Autorizações que a pessoa pode retirar sem encerrar a conta, com o efeito no servidor. */
const REVOCABLE: Record<
  'genero_preferencia' | 'restricoes_alimentares',
  { title: string; purpose: string; effect: string; editHref: '/edit/about' | '/edit/dietary' }
> = {
  genero_preferencia: {
    title: 'Gênero e quem você quer conhecer',
    purpose: 'Usado só para mostrar pessoas compatíveis.',
    effect:
      'Seu gênero e quem você quer conhecer serão apagados e a descoberta deixa de mostrar pessoas até você autorizar de novo em "Sobre você".',
    editHref: '/edit/about',
  },
  restricoes_alimentares: {
    title: 'Restrições alimentares',
    purpose: 'Usadas só para filtrar restaurantes. Ninguém mais vê.',
    effect: 'Suas restrições alimentares serão apagadas.',
    editHref: '/edit/dietary',
  },
};

const ACCEPTED: Record<'termos' | 'privacidade', string> = {
  termos: 'Termos de uso',
  privacidade: 'Política de privacidade',
};

/** Privacidade e dados (UX-3): autorizações, bloqueios, sair e excluir a conta. */
export default function PrivacyScreen() {
  const [consents, setConsents] = useState<ConsentRecord[] | null>(null);
  const [blocked, setBlocked] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // recarrega ao voltar de "Autorizar" (Sobre você / Restrições)
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([loadActiveConsentRecords(), countBlocked()])
        .then(([c, b]) => {
          if (!alive) return;
          setError(null);
          setConsents(c);
          setBlocked(b);
        })
        .catch(() => {
          if (!alive) return;
          setError('Não foi possível carregar suas autorizações.');
        });
      return () => {
        alive = false;
      };
    }, []),
  );

  const active = (t: ConsentType) => consents?.find((c) => c.type === t) ?? null;

  function confirmRevoke(t: keyof typeof REVOCABLE) {
    const info = REVOCABLE[t];
    Alert.alert('Revogar autorização?', info.effect, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Revogar', style: 'destructive', onPress: () => void revoke(t) },
    ]);
  }

  async function revoke(t: ConsentType) {
    setBusy(t);
    setError(null);
    try {
      const revoked = await revokeConsent(t);
      setConsents((prev) => (prev ?? []).filter((c) => c.type !== t));
      // QA #27 P3-4: 0 linhas = já não estava ativa; não anunciar sucesso
      if (revoked > 0) {
        setNotice(null);
        AccessibilityInfo.announceForAccessibility('Autorização revogada');
      } else {
        setNotice('Esta autorização já não estava ativa. Nada foi alterado.');
      }
    } catch {
      setError('Não foi possível revogar agora. Tente novamente.');
    } finally {
      setBusy(null);
    }
  }

  function confirmDelete() {
    Alert.alert(
      'Excluir conta?',
      'Seu perfil, fotos, gostos, matches e mensagens serão apagados. Isso não pode ser desfeito.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: () => {
            setBusy('delete');
            setError(null);
            deleteAccount()
              .catch(() => setError('Não foi possível excluir agora. Tente novamente.'))
              .finally(() => setBusy(null));
          },
        },
      ],
    );
  }

  return (
    <ScrollScreen header={<Header title="Privacidade e dados" onBack={router.back} />}>
      {consents === null && !error ? (
        <SkeletonGroup accessibilityLabel="Carregando autorizações" />
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {notice ? <Notice>{notice}</Notice> : null}

      {consents !== null ? (
        <>
          <SectionTitle title="Autorizações" />
          {(Object.keys(REVOCABLE) as (keyof typeof REVOCABLE)[]).map((t) => {
            const info = REVOCABLE[t];
            const record = active(t);
            return (
              <Card key={t}>
                <Text style={styles.cardTitle}>{info.title}</Text>
                <Text style={styles.muted}>{info.purpose}</Text>
                <View style={styles.status}>
                  <Ionicons
                    name={record ? 'checkmark-circle' : 'remove-circle-outline'}
                    size={18}
                    color={record ? colors.success : colors.muted}
                  />
                  <Text style={styles.statusText}>
                    {record ? `Autorizado em ${formatDate(record.grantedAt)}` : 'Não autorizado'}
                  </Text>
                </View>
                {record ? (
                  <Button
                    title="Revogar"
                    variant="secondary"
                    icon="close-circle-outline"
                    onPress={() => confirmRevoke(t)}
                    loading={busy === t}
                    disabled={busy !== null && busy !== t}
                    accessibilityHint={info.effect}
                  />
                ) : (
                  <Button
                    title="Autorizar"
                    variant="ghost"
                    onPress={() => router.push(info.editHref)}
                    accessibilityHint={`Abre a tela para autorizar ${info.title.toLowerCase()}`}
                  />
                )}
              </Card>
            );
          })}

          <SectionTitle title="Termos e política" />
          {(Object.keys(ACCEPTED) as (keyof typeof ACCEPTED)[]).map((t) => {
            const record = active(t);
            return (
              <Card key={t} tone="flat">
                <Text style={styles.cardTitle}>{ACCEPTED[t]}</Text>
                <Text style={styles.statusText}>
                  {record
                    ? `Aceito em ${formatDate(record.grantedAt)} · versão ${record.version}`
                    : 'Sem aceite registrado'}
                </Text>
              </Card>
            );
          })}
          <Body>
            Os textos definitivos ainda estão em revisão jurídica. Termos e política são necessários
            para usar o app; para encerrar o uso, exclua sua conta.
          </Body>

          <SectionTitle title="Bloqueios" />
          <Card tone="flat">
            <Text style={styles.statusText}>
              {blocked === 1 ? 'Você bloqueou 1 pessoa.' : `Você bloqueou ${blocked ?? 0} pessoas.`}
            </Text>
            <Text style={styles.muted}>
              Quem você bloqueia não aparece para você e não pode falar com você. Desbloquear ainda
              não está disponível no app.
            </Text>
          </Card>

          <SectionTitle title="O que aparece no perfil" />
          <Card tone="flat">
            <Text style={styles.muted}>
              Cozinhas, estilo de saída, faixa de preço, horários em comum e restaurantes favoritos
              em comum (só depois do match). Cada um tem “Mostrar no perfil”.
            </Text>
            <Button
              title="Escolher o que aparece"
              variant="ghost"
              icon="eye-outline"
              onPress={() => router.push('/edit/food-visibility')}
              accessibilityHint="Abre a tela para mostrar ou ocultar cada gosto no seu perfil"
            />
          </Card>

          <SectionTitle title="Seus dados" />
          <Body>
            Você pode ver e corrigir seu perfil na aba Perfil. Uma cópia dos seus dados ainda não
            pode ser baixada pelo app.
          </Body>
        </>
      ) : null}

      <SectionTitle title="Conta" />
      <Button
        title="Sair"
        variant="secondary"
        icon="log-out-outline"
        onPress={() => void signOut()}
        disabled={busy === 'delete'}
      />
      <Button
        title={busy === 'delete' ? 'Excluindo…' : 'Excluir minha conta'}
        variant="danger"
        icon="trash-outline"
        onPress={confirmDelete}
        disabled={busy !== null}
      />
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { ...type.bodyStrong, color: colors.text },
  muted: { ...type.small, color: colors.muted },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statusText: { ...type.small, color: colors.text },
});
