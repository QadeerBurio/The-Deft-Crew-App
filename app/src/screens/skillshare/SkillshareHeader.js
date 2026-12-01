import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { color as T, font as F, MAX_FONT_SCALE } from '../../theme/tokens';

const TABS = [
  { label: 'Home', icon: 'home-outline', selected: 'home', route: 'DashboardMain' },
  { label: 'Explore', icon: 'search-outline', selected: 'search', route: 'BrowseListings' },
  { label: 'Post', icon: 'add-circle-outline', selected: 'add-circle', route: 'SelectListingTypeScreen' },
  { label: 'Chats', icon: 'chatbubble-ellipses-outline', selected: 'chatbubble-ellipses', route: 'MyMatches' },
  { label: 'Profile', icon: 'person-outline', selected: 'person', route: 'SkillProfile' },
];

export default function SkillshareHeader({ active, navigation, onBack }) {
  const selectTab = (route) => {
    if (route === active) return;
    if (route === 'DashboardMain' && navigation.popTo) {
      navigation.popTo(route);
    } else if (active !== 'DashboardMain' && route !== 'DashboardMain' && navigation.replace) {
      navigation.replace(route);
    } else {
      navigation.navigate(route);
    }
  };

  return (
    <View style={styles.shell}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.action} onPress={onBack} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={22} color={T.ink} />
        </TouchableOpacity>
        <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityRole="header">
          skillsshare<Text style={styles.dot}>.</Text>
        </Text>
        <TouchableOpacity style={styles.action} onPress={() => navigation.navigate('NotificationSkillshare')} accessibilityRole="button" accessibilityLabel="Skillshare notifications">
          <Ionicons name="notifications-outline" size={22} color={T.ink} />
        </TouchableOpacity>
      </View>
      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map(({ label, icon, selected, route }) => {
          const isActive = active === route;
          return (
            <TouchableOpacity key={route} style={styles.tab} onPress={() => selectTab(route)} accessibilityRole="tab" accessibilityState={{ selected: isActive }}>
              <View style={[styles.icon, isActive && styles.activeIcon]}>
                <Ionicons name={isActive ? selected : icon} size={20} color={isActive ? T.ink : T.textMuted} />
              </View>
              <Text style={[styles.label, isActive && styles.activeLabel]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
              <View style={[styles.underline, isActive && styles.activeUnderline]} />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { backgroundColor: T.paper, borderBottomWidth: 1, borderBottomColor: T.line },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingTop: 2 },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontFamily: F.heading, color: T.ink, textAlign: 'center' },
  dot: { color: T.yellow },
  tabs: { flexDirection: 'row', paddingHorizontal: 8, paddingBottom: 4, paddingTop: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 4, gap: 3 },
  icon: { height: 30, width: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  activeIcon: { backgroundColor: T.yellow },
  label: { fontSize: 11, fontFamily: F.bodySemi, color: T.textMuted, textAlign: 'center' },
  activeLabel: { color: T.ink, fontFamily: F.bodyBold },
  underline: { width: 20, height: 3, borderRadius: 2, backgroundColor: 'transparent' },
  activeUnderline: { backgroundColor: T.yellow },
});
