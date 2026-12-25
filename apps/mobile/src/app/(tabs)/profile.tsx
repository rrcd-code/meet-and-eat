import Ionicons from '@expo/vector-icons/Ionicons';
import { foodIdentity, foodIdentityFieldStates, type ProfileFood } from '@meet-and-eat/shared';
import { router, useFocusEffect, type Href } from 'expo-router';
import { Children, useCallback, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { signOut } from '@/lib/auth';
import { OWN_IDENTITY_TEXT, ownIdentityNotice, RETRY_LABEL } from '@/lib/food-identity-text';
import { INTENT_LABEL, MAX_PHOTOS } from '@/lib/onboarding-rules';
import { loadOwnSummary, previewCandidate, type OwnSummary } from '@/lib/profile';
import {
  loadMyExtras,
  loadProfileCard,
  type MyProfileExtras,
  type PublicCard,
} from '@/lib/profile-extras';
import { MAX_PROMPTS } from '@/lib/profile-extras-rules';
import { Avatar } from '@/ui/Avatar';
import { Button, type IconName } from '@/ui/Button';
import { usePhotoUrls } from '@/ui/CandidateCard';
import { Card } from '@/ui/Card';
import { ErrorText, ScrollScreen, Title } from '@/ui/components';
import { FoodIdentitySection } from '@/ui/FoodIdentity';
import { ProfileDetail } from '@/ui/ProfileDetail';
import { SectionTitle } from '@/ui/SectionTitle';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, spacing, type } from '@/ui/theme';

function EditRow({
  icon,
  title,
  subtitle,
  href,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  href: Href;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(href)}
      accessibilityLabel={`${title}. ${subtitle}`}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.rowInner}>
        <Ionicons name={icon} size={24} color={colors.primary} />
        <View style={styles.rowText}>
          <Text style={styles.rowTitle}>{title}</Text>
          <Text style={styles.rowSubtitle}>{subtitle}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
      </View>
    </Pressable>
  );
}

/**
 * M12-A: atalhos de uma seção num único cartão, separados por linha fina — em vez de um bloco
 * cinza do mesmo peso por atalho.
 */
function RowGroup({ children }: { children: ReactNode }) {
  const items = Children.toArray(children);
  return (
    <Card style={styles.group}>
      {items.map((child, i) => (
        <View key={i} style={i > 0 ? styles.divider : undefined}>
          {child}
        </View>
      ))}
    </Card>
  );
}

/** Estado da identidade gastronômica do perfil próprio (M13 §3.7.1). */
export type OwnIdentityState =
  { status: 'loading' } | { status: 'ready'; food: ProfileFood | null } | { status: 'error' };

/**
 * M13 §3.7.1: rótulo público do dono, sempre de `get_profile_card(self).food` (nunca dos
 * gostos privados do dono). Carregando = área vazia, sem aviso; falha = só E-falha; pronto = célula da
 * tabela de 12 estados (rótulo + "Por que este rótulo?" e/ou aviso).
 */
function OwnFoodIdentity({
  state,
  onRetry,
  retrying,
}: {
  state: OwnIdentityState;
  onRetry: () => void;
  /** Nova tentativa em andamento: botão desativado e ocupado (QA63-2). */
  retrying: boolean;
}) {
  if (state.status === 'loading') return null;
  if (state.status === 'error') {
    return (
      <View style={styles.ownIdentity} testID="own-identity-error">
        <ErrorText>{OWN_IDENTITY_TEXT['E-falha']}</ErrorText>
        <Button
          title={RETRY_LABEL}
          variant="secondary"
          icon="refresh"
          onPress={onRetry}
          loading={retrying}
        />
      </View>
    );
  }
  const result = foodIdentity(state.food);
  const notice = ownIdentityNotice(result !== null, foodIdentityFieldStates(state.food));
  return (
    <View style={styles.ownIdentity}>
      <FoodIdentitySection result={result} who="self" />
      {notice.length > 0 ? (
        <View style={styles.notice} testID="own-identity-notice">
          {notice.map((id) => (
            <Text key={id} style={styles.noticeText}>
              {OWN_IDENTITY_TEXT[id]}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Perfil próprio (UX-3): cabeçalho, pré-visualização e atalhos de edição. */
export default function ProfileScreen() {
  const [summary, setSummary] = useState<OwnSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [extras, setExtras] = useState<MyProfileExtras | null>(null);
  const [card, setCard] = useState<PublicCard | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const previewLoading = useRef(false);
  const [identity, setIdentity] = useState<OwnIdentityState>({ status: 'loading' });
  const identityReq = useRef(0);
  const [retrying, setRetrying] = useState(false);
  const retryingRef = useRef(false);
  const urls = usePhotoUrls(summary?.photoPaths.slice(0, 1) ?? []);

  /**
   * M13 §3.7.1: recarga mantém o estado anterior na tela até a resposta (sem piscar); a resposta
   * ou a falha o substitui. Só a chamada mais recente vale.
   */
  const loadIdentity = useCallback(async (profileId: string) => {
    const req = ++identityReq.current;
    try {
      const card = await loadProfileCard(profileId);
      if (req === identityReq.current) setIdentity({ status: 'ready', food: card.food ?? null });
    } catch {
      if (req === identityReq.current) setIdentity({ status: 'error' });
    }
  }, []);

  /** "Tentar de novo": uma chamada por vez (QA63-2). */
  const retryIdentity = useCallback(
    async (profileId: string) => {
      if (retryingRef.current) return;
      retryingRef.current = true;
      setRetrying(true);
      try {
        await loadIdentity(profileId);
      } finally {
        retryingRef.current = false;
        setRetrying(false);
      }
    },
    [loadIdentity],
  );

  // recarrega ao voltar de uma tela de edição
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError(null);
      loadOwnSummary()
        .then((s) => {
          if (!active) return;
          setSummary(s);
          void loadIdentity(s.profileId);
        })
        .catch(() => {
          if (!active) return;
          setError('Não foi possível carregar seu perfil.');
          // QA63-1 (M13-19): falha numa recarga também troca o rótulo anterior pelo E-falha e
          // descarta qualquer resposta de card ainda em voo. Na primeira carga a área nem aparece
          // (sem resumo); o próximo foco com sucesso volta a carregar o card.
          identityReq.current++;
          setIdentity({ status: 'error' });
        });
      loadMyExtras()
        .then((e) => active && setExtras(e))
        .catch(() => undefined); // os atalhos funcionam sem os contadores
      return () => {
        active = false;
      };
    }, [loadIdentity]),
  );

  /**
   * "Ver como os outros me veem": abre o perfil completo (ProfileDetail) montado com o card público
   * do servidor (get_profile_card), o mesmo que os outros recebem — campo oculto e conteúdo em
   * análise nem chegam. Os contadores de análise são relidos junto, para o aviso não ficar velho.
   */
  async function openPreview() {
    if (!summary || previewLoading.current) return;
    previewLoading.current = true;
    setOpening(true);
    setPreviewError(null);
    try {
      const [c, e] = await Promise.all([
        loadProfileCard(summary.profileId),
        loadMyExtras().catch(() => null), // sem os contadores a pré-visualização abre igual
      ]);
      setCard(c);
      if (e) setExtras(e);
      setPreviewing(true);
    } catch {
      setPreviewError('Não foi possível abrir a pré-visualização. Tente novamente.');
    } finally {
      previewLoading.current = false;
      setOpening(false);
    }
  }

  const inReview =
    !!extras &&
    (extras.prompts.some((p) => p.hidden_by_moderation) ||
      extras.profession_hidden_by_moderation ||
      extras.bio_hidden_by_moderation);
  const promptCount = extras?.prompts.length ?? null;

  const name = summary?.displayName ?? 'Seu perfil';
  const photoCount = summary?.photoPaths.length ?? 0;

  return (
    <ScrollScreen>
      <Title>Seu perfil</Title>
      {!summary && !error ? <SkeletonGroup accessibilityLabel="Carregando seu perfil" /> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {summary ? (
        <View style={styles.identity}>
          <Avatar name={summary.displayName} uri={urls[0]} size={96} ring />
          <Text accessibilityRole="header" style={styles.name}>
            {summary.age !== null ? `${name}, ${summary.age}` : name}
          </Text>
          <OwnFoodIdentity
            state={identity}
            retrying={retrying}
            onRetry={() => void retryIdentity(summary.profileId)}
          />
          <Button
            title="Ver como os outros me veem"
            variant="secondary"
            icon="eye-outline"
            accessibilityHint="Abre seu perfil completo do jeito que as outras pessoas veem"
            loading={opening}
            onPress={() => void openPreview()}
          />
          {previewError ? <ErrorText>{previewError}</ErrorText> : null}
        </View>
      ) : null}

      <SectionTitle title="Editar perfil" />
      <RowGroup>
        <EditRow
          icon="images-outline"
          title="Fotos"
          subtitle={`${photoCount} de ${MAX_PHOTOS}`}
          href="/edit/photos"
        />
        <EditRow
          icon="person-outline"
          title="Sobre você"
          subtitle="Nome, descrição, gênero, bairro, estilo de vida, profissão e mais"
          href="/edit/about"
        />
        <EditRow
          icon="restaurant-outline"
          title="Gostos gastronômicos"
          subtitle={
            extras?.intent
              ? `Intenção: ${INTENT_LABEL[extras.intent]}. Culinárias, estilo e preço`
              : 'Culinárias, estilo de saída, preço e intenção'
          }
          href="/edit/food"
        />
        <EditRow
          icon="eye-outline"
          title="O que aparece no perfil"
          subtitle="Cozinhas, estilo, preço, horários e favoritos em comum"
          href="/edit/food-visibility"
        />
        <EditRow
          icon="chatbubble-ellipses-outline"
          title="Respostas do perfil"
          subtitle={
            promptCount === null
              ? `Até ${MAX_PROMPTS} perguntas, pelo menos 1`
              : `${promptCount} de ${MAX_PROMPTS}`
          }
          href="/edit/prompts"
        />
        <EditRow
          icon="nutrition-outline"
          title="Restrições alimentares"
          subtitle="Privado, só para filtrar restaurantes"
          href="/edit/dietary"
        />
        <EditRow
          icon="storefront-outline"
          title="Restaurantes favoritos"
          subtitle="Até 5"
          href="/edit/favorites"
        />
        <EditRow
          icon="calendar-outline"
          title="Disponibilidade e distância"
          subtitle={
            summary?.radiusKm ? `Raio de ${summary.radiusKm} km` : 'Dias, períodos e raio de busca'
          }
          href="/edit/availability"
        />
      </RowGroup>

      <SectionTitle title="Conta" />
      <RowGroup>
        <EditRow
          icon="shield-checkmark-outline"
          title="Privacidade e dados"
          subtitle="Autorizações, bloqueios e exclusão da conta"
          href="/privacy"
        />
        <EditRow
          icon="document-text-outline"
          title="Licenças"
          subtitle="Fontes e outros componentes de terceiros"
          href="/licenses"
        />
      </RowGroup>
      <Button
        title="Sair"
        variant="secondary"
        icon="log-out-outline"
        onPress={() => void signOut()}
      />

      {previewing && summary ? (
        <ProfileDetail
          candidate={previewCandidate(summary, card, !!extras?.bio_hidden_by_moderation)}
          preview
          previewHint={
            inReview ? 'O que está em análise só aparece para os outros depois de liberado.' : null
          }
          onClose={() => setPreviewing(false)}
        />
      ) : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  identity: { alignItems: 'center', gap: spacing.sm },
  name: { ...type.nomePerfil, color: colors.text, textAlign: 'center' },
  ownIdentity: { alignSelf: 'stretch', gap: spacing.sm },
  notice: { gap: spacing.xs, paddingHorizontal: spacing.xs },
  noticeText: { ...type.body, color: colors.text },
  group: { padding: 0, gap: 0, overflow: 'hidden' },
  row: { paddingHorizontal: spacing.md, paddingVertical: spacing.smd },
  rowPressed: { backgroundColor: colors.surface2 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  rowText: { flex: 1, gap: spacing.xxs },
  rowTitle: { ...type.bodyStrong, color: colors.text },
  rowSubtitle: { ...type.small, color: colors.muted },
});
