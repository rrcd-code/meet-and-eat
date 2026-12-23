import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { loadRestaurantHeader, type RestaurantHeaderInfo } from '@/lib/covers';
import { loadMenuTags, loadMyDietaryFilter, loadRestaurantMenu, menuPhotoUrl } from '@/lib/menu';
import {
  countItems,
  filterCompatible,
  groupMenu,
  isCompatible,
  lastUpdatedLabel,
  requiredTags,
  tagLabels,
  type MenuRow,
  type MenuTag,
} from '@/lib/menu-rules';
import { Chip } from '@/ui/Chip';
import { EmptyState } from '@/ui/EmptyState';
import { Header } from '@/ui/Header';
import { LoadError } from '@/ui/LoadError';
import { MenuItemRow } from '@/ui/MenuItemRow';
import { RestaurantCover } from '@/ui/RestaurantCover';
import { SkeletonGroup } from '@/ui/Skeleton';
import { colors, radii, spacing, type } from '@/ui/theme';

type Loaded = { rows: MenuRow[]; tags: MenuTag[] };
type Fetched = { menu: Loaded | null; mine: string[] };

/** Cardápio + catálogo de tags + MINHAS restrições (vazio sem consentimento ou em falha). */
async function fetchMenu(restaurantId: string): Promise<Fetched> {
  let menu: Loaded | null = null;
  try {
    const [rows, tags] = await Promise.all([loadRestaurantMenu(restaurantId), loadMenuTags()]);
    menu = { rows, tags };
  } catch {
    menu = null;
  }
  let mine: string[] = [];
  try {
    mine = await loadMyDietaryFilter();
  } catch {
    // falha ao ler as próprias restrições: o filtro some (fecha por padrão), o cardápio fica
    mine = [];
  }
  return { menu, mine };
}

/**
 * Cardápio do restaurante ao planejar o encontro (Marco 8-C, US-35/US-36).
 * O filtro "Compatível comigo" usa só as restrições de quem vê, com consentimento ativo; nada
 * da outra pessoa do match entra aqui (C-8: sem "bom para os dois").
 */
export default function MenuScreen() {
  // GK33-1: o `name` da rota não entra mais na tela (deep link podia mostrar nome falso); o nome vem do servidor
  const { restaurantId } = useLocalSearchParams<{ restaurantId: string }>();
  /** Nome e capa do servidor (RLS: restaurante ativo); null = ainda carregando ou não achou. */
  const [info, setInfo] = useState<RestaurantHeaderInfo | null>(null);
  useEffect(() => {
    if (!restaurantId) return;
    let active = true;
    loadRestaurantHeader(restaurantId)
      .then((r) => active && setInfo(r))
      .catch(() => undefined); // sem nome: cabeçalho só com "Cardápio"
    return () => {
      active = false;
    };
  }, [restaurantId]);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // restrições próprias (vazio = sem consentimento, sem restrições ou falha → sem filtro)
  const [mine, setMine] = useState<string[]>([]);
  const [onlyMine, setOnlyMine] = useState(false);

  // aplica o resultado; a busca fica fora do efeito (react-hooks/set-state-in-effect)
  const apply = useCallback((r: Fetched) => {
    if (r.menu) {
      setData(r.menu);
      setError(false);
    } else {
      setError(true);
    }
    setMine(r.mine);
  }, []);

  const load = useCallback(async () => {
    if (!restaurantId) return;
    apply(await fetchMenu(restaurantId));
  }, [restaurantId, apply]);

  useEffect(() => {
    if (!restaurantId) return;
    let active = true;
    void fetchMenu(restaurantId).then((r) => {
      if (active) apply(r);
    });
    return () => {
      active = false;
    };
  }, [restaurantId, apply]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const sections = useMemo(() => (data ? groupMenu(data.rows) : []), [data]);
  const required = useMemo(() => requiredTags(mine, data?.tags ?? []), [mine, data]);
  const filterAvailable = required.tags.length > 0 && sections.length > 0;
  const filterOn = filterAvailable && onlyMine;
  const visible = useMemo(
    () => (filterOn ? filterCompatible(sections, required.tags) : sections),
    [filterOn, sections, required.tags],
  );
  const updated = data ? lastUpdatedLabel(data.rows) : null;

  // anuncia o resultado do filtro (não na primeira carga)
  const announced = useRef(false);
  useEffect(() => {
    if (!announced.current) {
      announced.current = true;
      return;
    }
    if (!filterAvailable) return;
    const n = countItems(visible);
    AccessibilityInfo.announceForAccessibility(
      filterOn
        ? `${n} ${n === 1 ? 'item combina' : 'itens combinam'} com suas restrições`
        : 'Mostrando o cardápio completo',
    );
    // só quando o filtro muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterOn]);

  const header = (
    <Header title="Cardápio" subtitle={info?.name || undefined} onBack={() => router.back()} />
  );

  if (!data) {
    return (
      <SafeAreaView style={styles.screen}>
        {header}
        <View style={styles.pad}>
          {error ? (
            <LoadError
              message="Não foi possível carregar o cardápio."
              onRetry={() => void load()}
            />
          ) : (
            <SkeletonGroup variant="list" accessibilityLabel="Carregando cardápio" />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const intro = (
    <View style={styles.intro}>
      {/* M10-B: capa atual do restaurante (link assinado curto) ou a ilustrada */}
      {restaurantId ? (
        <RestaurantCover
          id={restaurantId}
          coverPath={info?.coverPath}
          style={styles.cover}
          testID="menu-cover"
        />
      ) : null}
      <View style={styles.notice} accessible accessibilityRole="text">
        <Text style={styles.noticeText}>
          Informações do restaurante. Confirme alergias com a equipe.
        </Text>
      </View>
      {updated ? <Text style={styles.updated}>{updated}</Text> : null}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          Não foi possível atualizar o cardápio. Puxe para tentar de novo.
        </Text>
      ) : null}
      {filterAvailable ? (
        <View style={styles.filter}>
          <Chip
            label="Compatível comigo"
            icon="leaf-outline"
            selected={onlyMine}
            onPress={() => setOnlyMine(!onlyMine)}
          />
          <Text style={styles.filterHint}>
            Usa só as suas restrições, pelas etiquetas que o restaurante marcou. Ninguém mais vê.
            {required.unmatched.length > 0
              ? ' Algumas das suas restrições não têm etiqueta no cardápio.'
              : ''}
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.screen}>
      {header}
      <SectionList
        testID="menu-list"
        sections={visible}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled
        contentContainerStyle={styles.list}
        ListHeaderComponent={intro}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            colors={[colors.primary]}
          />
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              {section.title}
            </Text>
          </View>
        )}
        renderItem={({ item }) => (
          <View style={styles.item}>
            <MenuItemRow
              item={item}
              photoUrl={menuPhotoUrl(item.photoPath)}
              tagLabels={tagLabels(item.tags, data.tags)}
              compatible={filterOn && isCompatible(item, required.tags)}
            />
          </View>
        )}
        ListEmptyComponent={
          sections.length === 0 ? (
            <EmptyState
              icon="restaurant-outline"
              title="Cardápio ainda não disponível"
              text="O restaurante ainda não publicou o cardápio. Vocês podem propor o encontro normalmente."
              action={{ label: 'Voltar ao planejamento', onPress: () => router.back() }}
            />
          ) : (
            <EmptyState
              icon="leaf-outline"
              title="Nenhum item com essas etiquetas"
              text="Nenhum item do cardápio tem as etiquetas das suas restrições. Confirme opções com a equipe do restaurante."
              action={{ label: 'Mostrar tudo', onPress: () => setOnlyMine(false) }}
            />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  pad: { paddingHorizontal: spacing.lg, gap: spacing.md },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  intro: { gap: spacing.sm, paddingBottom: spacing.md },
  cover: { height: 140, borderRadius: radii.lg, overflow: 'hidden' },
  notice: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
  },
  noticeText: { ...type.small, color: colors.text },
  updated: { ...type.caption, color: colors.muted },
  error: { ...type.small, color: colors.error },
  filter: { gap: spacing.xs, alignItems: 'flex-start' },
  filterHint: { ...type.caption, color: colors.muted },
  sectionHeader: {
    backgroundColor: colors.background,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  sectionTitle: { ...type.heading, color: colors.text },
  item: { paddingBottom: spacing.sm },
});
