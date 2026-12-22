// US-42 (criar) e US-44 (ajustar em `ajuste_necessario`). Dois passos: escolha (tipo + observação) e revisão.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { createSurprise, loadReservationSurprise, updateSurprise } from '@/lib/surprise';
import {
  conflictsWithLimits,
  CREATOR_NOTE_MAX,
  limitLabels,
  SURPRISE_TYPE_HINT,
  SURPRISE_TYPE_LABEL,
  SURPRISE_TYPES,
  surpriseErrorMessage,
  type SurpriseRow,
  type SurpriseType,
} from '@/lib/surprise-rules';
import {
  Body,
  Chip,
  ChipGroup,
  ErrorText,
  Field,
  PrimaryButton,
  ScrollScreen,
  SecondaryButton,
  Section,
} from '@/ui/components';
import { Header } from '@/ui/Header';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, radii, spacing, type } from '@/ui/theme';

const NOTHING_TO_EDIT = 'Não há surpresa para ajustar neste encontro.';

export default function PlanSurpriseScreen() {
  const { reservationId, name, edit } = useLocalSearchParams<{
    reservationId: string;
    name?: string;
    edit?: string;
  }>();
  const person = name || 'essa pessoa';
  const editing = edit === '1';
  const [existing, setExisting] = useState<SurpriseRow | null | undefined>(
    editing ? undefined : null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kind, setKind] = useState<SurpriseType | null>(null);
  const [note, setNote] = useState('');
  const [step, setStep] = useState<'choose' | 'review'>('choose');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // QA #35 P3-3: tipo anterior que conflita com os limites (desmarcado e explicado)
  const [clearedType, setClearedType] = useState<SurpriseType | null>(null);
  const inFlight = useRef(false);

  // ajuste: carrega a surpresa para preencher e mostrar os limites do convidado
  useEffect(() => {
    if (!editing || !reservationId) return;
    let active = true;
    loadReservationSurprise(reservationId)
      .then((r) => {
        if (!active) return;
        // só quem criou ajusta; para o convidado (ou sem surpresa) a tela mostra a mensagem neutra
        const mine = r && r.my_role === 'criador' ? r : null;
        setExisting(mine);
        if (!mine) return;
        if (
          mine.surprise_type &&
          (SURPRISE_TYPES as readonly string[]).includes(mine.surprise_type)
        ) {
          const previous = mine.surprise_type as SurpriseType;
          if (conflictsWithLimits(previous, mine.invitee_limits ?? [])) {
            setClearedType(previous);
          } else {
            setKind(previous);
          }
        }
        setNote(mine.creator_note ?? '');
      })
      .catch((e) => {
        if (active) setLoadError(surpriseErrorMessage(e, 'load'));
      });
    return () => {
      active = false;
    };
  }, [editing, reservationId]);

  const limits = existing?.invitee_limits ?? [];
  const blocked = (t: SurpriseType) => editing && conflictsWithLimits(t, limits);
  const noteRequired = kind === 'outro' && note.trim().length === 0;
  const canContinue = !!kind && !blocked(kind) && !noteRequired;

  async function submit() {
    if (!reservationId || !kind || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        if (!existing) {
          setError(NOTHING_TO_EDIT);
          return;
        }
        await updateSurprise({
          surpriseId: existing.surprise_id,
          type: kind,
          note,
          menuItemId: existing.menu_item_id,
        });
        AccessibilityInfo.announceForAccessibility('Surpresa ajustada e enviada ao restaurante.');
      } else {
        await createSurprise({ reservationId, type: kind, note });
        AccessibilityInfo.announceForAccessibility(`Convite de surpresa enviado para ${person}.`);
      }
      router.back();
    } catch (e) {
      setError(surpriseErrorMessage(e, editing ? 'update' : 'create'));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  const remaining = CREATOR_NOTE_MAX - note.length;
  const header = (
    <Header
      title={editing ? 'Ajustar a surpresa' : 'Planejar uma surpresa'}
      subtitle={`Para ${person}`}
      onBack={() => (step === 'review' ? setStep('choose') : router.back())}
    />
  );

  if (editing && existing === undefined) {
    return (
      <ScrollScreen header={header}>
        {loadError ? (
          <ErrorText>{loadError}</ErrorText>
        ) : (
          <SkeletonGroup variant="list" accessibilityLabel="Carregando a surpresa" />
        )}
      </ScrollScreen>
    );
  }

  // QA #35 P3-2: `edit=1` sem surpresa do criador → mensagem neutra (não revela nada ao convidado)
  if (editing && existing === null) {
    return (
      <ScrollScreen
        header={header}
        footer={<SecondaryButton title="Voltar ao encontro" onPress={() => router.back()} />}
      >
        <Body>{NOTHING_TO_EDIT}</Body>
      </ScrollScreen>
    );
  }

  if (step === 'review' && kind) {
    return (
      <ScrollScreen
        header={header}
        footer={
          <View style={styles.footer}>
            <PrimaryButton
              title={editing ? 'Enviar ajuste' : 'Enviar convite de surpresa'}
              loading={busy}
              onPress={() => void submit()}
            />
            <SecondaryButton
              title="Voltar e mudar"
              disabled={busy}
              onPress={() => setStep('choose')}
            />
            {error ? <ErrorText>{error}</ErrorText> : null}
          </View>
        }
      >
        <Text accessibilityRole="header" style={styles.heading}>
          Revise antes de enviar
        </Text>
        <View style={styles.box}>
          <Text style={styles.label}>Tipo</Text>
          <Text style={styles.value}>{SURPRISE_TYPE_LABEL[kind]}</Text>
          <Text style={styles.label}>Observação para o restaurante</Text>
          <Text style={styles.value}>{note.trim() || 'Sem observação'}</Text>
        </View>
        {editing ? (
          <Body>O ajuste vai direto para o restaurante, que ainda precisa aceitar.</Body>
        ) : (
          <>
            <Body>
              {person} só vai saber que existe uma surpresa: não verá o tipo nem a observação.{' '}
              {person} pode aceitar, marcar limites ou recusar.
            </Body>
            <Body>Se {person} aceitar, o restaurante também precisa aceitar.</Body>
          </>
        )}
        <Body>Custos combinados e pagos no restaurante.</Body>
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      header={header}
      footer={
        <PrimaryButton title="Revisar" disabled={!canContinue} onPress={() => setStep('review')} />
      }
    >
      {editing && limits.length > 0 ? (
        <View style={styles.box} accessibilityLabel={`Limites de ${person}`}>
          <Text style={styles.label}>Limites de {person}</Text>
          {limitLabels(limits).map((l) => (
            <Text key={l} style={styles.value}>
              • {l}
            </Text>
          ))}
        </View>
      ) : null}
      <Section
        label="Tipo de surpresa"
        hint={
          editing
            ? 'Opções que não combinam com os limites ficam desativadas.'
            : 'Escolha uma opção.'
        }
      >
        <ChipGroup>
          {SURPRISE_TYPES.map((t) => (
            <Chip
              key={t}
              single
              label={SURPRISE_TYPE_LABEL[t]}
              selected={kind === t && !blocked(t)}
              disabled={blocked(t)}
              onPress={() => {
                setKind(t);
                setClearedType(null);
              }}
            />
          ))}
        </ChipGroup>
        {clearedType ? (
          <Text style={styles.warning} accessibilityLiveRegion="polite">
            {`"${SURPRISE_TYPE_LABEL[clearedType]}" não combina com os limites de ${person}. Escolha outro tipo para continuar.`}
          </Text>
        ) : null}
        {kind ? <Text style={styles.hint}>{SURPRISE_TYPE_HINT[kind]}</Text> : null}
      </Section>
      <Field
        label={
          kind === 'outro'
            ? 'Observação para o restaurante'
            : 'Observação para o restaurante (opcional)'
        }
        value={note}
        onChangeText={setNote}
        maxLength={CREATOR_NOTE_MAX}
        multiline
        accessibilityHint="Só você e o restaurante leem. Não inclua contatos nem dados pessoais sensíveis."
      />
      <Text style={styles.hint}>
        Só você e o restaurante leem. Não inclua telefone, e-mail, @, links, redes sociais ou dados
        pessoais sensíveis.
      </Text>
      <Text
        style={styles.counter}
        accessibilityLabel={`${remaining} caracteres restantes`}
        accessibilityLiveRegion={remaining <= 20 ? 'polite' : 'none'}
      >
        {note.length}/{CREATOR_NOTE_MAX}
      </Text>
      {noteRequired ? (
        <Text style={styles.hint}>Para &quot;Outra ideia&quot;, explique na observação.</Text>
      ) : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.sm },
  heading: { ...type.heading, color: colors.text },
  box: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  label: { ...type.smallStrong, color: colors.text },
  value: { ...type.small, color: colors.text },
  hint: { ...type.caption, color: colors.muted },
  warning: { ...type.smallStrong, color: colors.text },
  counter: { ...type.caption, color: colors.muted, textAlign: 'right' },
});
