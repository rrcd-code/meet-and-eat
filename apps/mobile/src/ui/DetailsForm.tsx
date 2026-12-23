import { StyleSheet, Switch, Text, View } from 'react-native';
import {
  CHILDREN_PLANS,
  CHILDREN_PLANS_LABEL,
  EDUCATION_LABEL,
  EDUCATIONS,
  FIELD_LABEL,
  FREQUENCIES,
  FREQUENCY_LABEL,
  HAS_CHILDREN,
  HAS_CHILDREN_LABEL,
  HEIGHT_MAX,
  HEIGHT_MIN,
  heightValid,
  normalizeText,
  parseHeight,
  PROFESSION_MAX,
  PROFESSION_MIN,
  professionValid,
  SIGN_LABEL,
  SIGNS,
  type DetailField,
  type ProfileDetails,
} from '@/lib/profile-extras-rules';
import { Chip, ChipGroup, Field, Section } from './components';
import { InReviewBadge } from './InReviewBadge';
import { colors, spacing, touch, type } from './theme';

/** Estado editável dos detalhes: escolhas, textos crus de altura/profissão e campos ocultos. */
export interface DetailsDraft {
  choices: Partial<Record<ChoiceField, string | null>>;
  heightText: string;
  profession: string;
  hidden: DetailField[];
}

type ChoiceField = Exclude<DetailField, 'height_cm' | 'profession'>;

const CHOICES: Record<ChoiceField, { options: readonly string[]; labels: Record<string, string> }> =
  {
    drinking: { options: FREQUENCIES, labels: FREQUENCY_LABEL },
    smoking: { options: FREQUENCIES, labels: FREQUENCY_LABEL },
    exercise: { options: FREQUENCIES, labels: FREQUENCY_LABEL },
    sign: { options: SIGNS, labels: SIGN_LABEL },
    has_children: { options: HAS_CHILDREN, labels: HAS_CHILDREN_LABEL },
    children_plans: { options: CHILDREN_PLANS, labels: CHILDREN_PLANS_LABEL },
    education: { options: EDUCATIONS, labels: EDUCATION_LABEL },
  };

export function draftFromDetails(d: ProfileDetails, hidden: DetailField[]): DetailsDraft {
  return {
    choices: {
      drinking: d.drinking ?? null,
      smoking: d.smoking ?? null,
      exercise: d.exercise ?? null,
      sign: d.sign ?? null,
      has_children: d.has_children ?? null,
      children_plans: d.children_plans ?? null,
      education: d.education ?? null,
    },
    heightText: d.height_cm ? String(d.height_cm) : '',
    profession: d.profession ?? '',
    hidden: [...hidden].sort(),
  };
}

export function emptyDraft(): DetailsDraft {
  return draftFromDetails({}, []);
}

function filled(draft: DetailsDraft, field: DetailField): boolean {
  if (field === 'height_cm') return draft.heightText.trim() !== '';
  if (field === 'profession') return normalizeText(draft.profession) !== '';
  return !!draft.choices[field];
}

/** Payload de set_profile_details (todas as chaves; vazio = null) + campos ocultos preenchidos. */
export function detailsPayload(draft: DetailsDraft): {
  details: ProfileDetails;
  hidden: DetailField[];
} {
  const height = parseHeight(draft.heightText);
  const profession = normalizeText(draft.profession);
  const details = {
    ...Object.fromEntries(
      (Object.keys(CHOICES) as ChoiceField[]).map((k) => [k, draft.choices[k] ?? null]),
    ),
    height_cm: height === null || Number.isNaN(height) ? null : height,
    profession: profession || null,
  } as ProfileDetails;
  return { details, hidden: draft.hidden.filter((f) => filled(draft, f)).sort() };
}

/** Erros locais (antes do servidor). Vazio = válido. */
export function draftErrors(draft: DetailsDraft): Partial<Record<DetailField, string>> {
  const out: Partial<Record<DetailField, string>> = {};
  const h = parseHeight(draft.heightText);
  if (h !== null && (Number.isNaN(h) || !heightValid(h)))
    out.height_cm = `Use centímetros, de ${HEIGHT_MIN} a ${HEIGHT_MAX}.`;
  if (!professionValid(draft.profession))
    out.profession = `De ${PROFESSION_MIN} a ${PROFESSION_MAX} caracteres.`;
  return out;
}

function VisibilityToggle({
  field,
  draft,
  onChange,
}: {
  field: DetailField;
  draft: DetailsDraft;
  onChange: (d: DetailsDraft) => void;
}) {
  if (!filled(draft, field)) return null;
  const visible = !draft.hidden.includes(field);
  const label = `Mostrar ${FIELD_LABEL[field].toLowerCase()} no perfil`;
  return (
    <View style={styles.toggleRow}>
      <Text style={styles.toggleText} importantForAccessibility="no" accessibilityElementsHidden>
        Mostrar no perfil
      </Text>
      <Switch
        testID={`visible-${field}`}
        accessibilityLabel={label}
        accessibilityRole="switch"
        value={visible}
        onValueChange={(on) =>
          onChange({
            ...draft,
            hidden: on ? draft.hidden.filter((f) => f !== field) : [...draft.hidden, field].sort(),
          })
        }
        trackColor={{ true: colors.success, false: colors.controlBorder }}
        thumbColor={colors.surface}
      />
    </View>
  );
}

/**
 * Campos opcionais do perfil (US-56..US-60). Cada campo preenchido tem "Mostrar no perfil"
 * (ligado ao preencher). "Prefiro não dizer" limpa o campo. Nada de saúde, religião ou política.
 */
export function DetailsForm({
  draft,
  onChange,
  professionInReview,
}: {
  draft: DetailsDraft;
  onChange: (d: DetailsDraft) => void;
  professionInReview?: boolean;
}) {
  const errors = draftErrors(draft);

  function setChoice(field: ChoiceField, value: string | null) {
    onChange({
      ...draft,
      choices: { ...draft.choices, [field]: value },
      // limpar e preencher de novo volta a mostrar (padrão: ligado ao preencher)
      hidden: value === null ? draft.hidden.filter((f) => f !== field) : draft.hidden,
    });
  }

  function choiceSection(field: ChoiceField) {
    const { options, labels } = CHOICES[field];
    const current = draft.choices[field] ?? null;
    return (
      <Section key={field} label={FIELD_LABEL[field]}>
        <ChipGroup>
          {options.map((o) => (
            <Chip
              key={o}
              label={labels[o] as string}
              single
              selected={current === o}
              onPress={() => setChoice(field, o)}
            />
          ))}
          <Chip
            label="Prefiro não dizer"
            single
            selected={current === null}
            onPress={() => setChoice(field, null)}
          />
        </ChipGroup>
        <VisibilityToggle field={field} draft={draft} onChange={onChange} />
      </Section>
    );
  }

  return (
    <View style={styles.root}>
      <Text accessibilityRole="header" style={styles.group}>
        Estilo de vida
      </Text>
      {choiceSection('drinking')}
      {choiceSection('smoking')}
      {choiceSection('exercise')}

      <Text accessibilityRole="header" style={styles.group}>
        Sobre você
      </Text>
      <View style={styles.field}>
        <Field
          label="Altura (cm)"
          value={draft.heightText}
          onChangeText={(t) =>
            onChange({
              ...draft,
              heightText: t.replace(/\D/g, '').slice(0, 3),
              hidden: t.trim() ? draft.hidden : draft.hidden.filter((f) => f !== 'height_cm'),
            })
          }
          keyboardType="number-pad"
          placeholder="Ex.: 172"
          maxLength={3}
        />
        {errors.height_cm ? <Text style={styles.error}>{errors.height_cm}</Text> : null}
        <VisibilityToggle field="height_cm" draft={draft} onChange={onChange} />
      </View>
      {choiceSection('sign')}
      {choiceSection('has_children')}
      {choiceSection('children_plans')}

      <Text accessibilityRole="header" style={styles.group}>
        Trabalho e estudo
      </Text>
      <View style={styles.field}>
        <Field
          label="Profissão"
          value={draft.profession}
          onChangeText={(t) =>
            onChange({
              ...draft,
              profession: t,
              hidden: t.trim() ? draft.hidden : draft.hidden.filter((f) => f !== 'profession'),
            })
          }
          placeholder="Ex.: Engenheira de software"
          maxLength={PROFESSION_MAX}
          autoCapitalize="sentences"
        />
        {professionInReview ? <InReviewBadge /> : null}
        {errors.profession ? <Text style={styles.error}>{errors.profession}</Text> : null}
        <VisibilityToggle field="profession" draft={draft} onChange={onChange} />
      </View>
      {choiceSection('education')}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.lg },
  group: { ...type.subheading, color: colors.text },
  field: { gap: spacing.sm },
  error: { ...type.small, color: colors.error },
  toggleRow: {
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleText: { ...type.small, color: colors.muted },
});
