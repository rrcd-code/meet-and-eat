import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import { IntentConfirm } from '@/ui/IntentConfirm';
import { colors, fonts } from '@/ui/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Ícone preenchido quando a aba está ativa, contorno quando não — forma + cor, não só cor. */
function tabIcon(active: IconName, inactive: IconName) {
  function TabIcon({
    focused,
    color,
    size,
  }: {
    focused: boolean;
    color: ColorValue;
    size: number;
  }) {
    return (
      <Ionicons
        name={focused ? active : inactive}
        size={size}
        color={typeof color === 'string' ? color : colors.muted}
      />
    );
  }
  return TabIcon;
}

export default function TabsLayout() {
  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.muted,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            minHeight: 64,
            paddingTop: 6,
          },
          tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 13 },
          sceneStyle: { backgroundColor: colors.background },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: 'Descobrir', tabBarIcon: tabIcon('restaurant', 'restaurant-outline') }}
        />
        <Tabs.Screen
          name="matches"
          options={{ title: 'Matches', tabBarIcon: tabIcon('chatbubbles', 'chatbubbles-outline') }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Perfil',
            tabBarIcon: tabIcon('person-circle', 'person-circle-outline'),
          }}
        />
      </Tabs>
      <IntentConfirm />
    </>
  );
}
