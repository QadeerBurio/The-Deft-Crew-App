// app/src/screens/Social/ConfessionFeed.js
import LoadingRing from "../../ui/LoadingRing";
import React, { useEffect, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, BackHandler, Pressable, RefreshControl, ScrollView, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "../../ui/FlatGradient"; // flat fills, no gradients (design system)
import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import styles from "./confessionStyles";
import { FEED_OPTIONS } from "./confessionV2";
import useFlag from "../../hooks/useFlag";
// P5-4 (polishEmptyStates): the design system's EmptyState, loaded only when the flag is on (off: nothing new loads)
const EmptyState = (props) => React.createElement(require("../../ui").EmptyState, props);

const AUDIENCES = [
  { key: "all", label: "Everyone", icon: "earth-outline" },
  { key: "campus", label: "My Campus", icon: "school-outline" },
];
const ALL_TAGS = { id: null, label: "All tags" };

export default function ConfessionFeed({ flatListRef, listData, highlightId, view, onViewChange, tags = [], myUniName, renderConfession, refreshing, setRefreshing, fetchConfessions, loadMore, firstLoad, handleFabPress }) {
  const polishEmpty = useFlag("polishEmptyStates") === true;
  const [menuOpen, setMenuOpen] = useState(false);
  const { audience, mode, tag } = view;
  const choose = (changes) => {
    setMenuOpen(false);
    onViewChange(changes);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setMenuOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [menuOpen]);

  return (
    <View style={menuStyles.container}>
      <View style={menuStyles.header}>
        <Text accessibilityRole="header" style={menuStyles.title}>Confessions</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Confession feed options"
            accessibilityState={{ expanded: menuOpen }}
            style={menuStyles.trigger} onPress={() => setMenuOpen((open) => !open)}>
            <Ionicons name="ellipsis-vertical" size={22} color={T.white} />
          </Pressable>
      </View>
      <View style={styles.scopeTabs}>
        {AUDIENCES.map(({ key, label, icon }) => {
          const active = audience === key;
          return (
            <TouchableOpacity key={key} style={[styles.scopeTab, active && styles.scopeTabActive]}
              accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active }}
              onPress={() => onViewChange({ audience: key })} activeOpacity={0.8}>
              <Ionicons name={icon} size={14} color={active ? T.ink : T.onInkMuted} />
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} numberOfLines={1} style={[styles.scopeTabText, active && styles.scopeTabTextActive]}>
                {key === "campus" && active && myUniName ? myUniName : label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <FlatList
        ref={flatListRef}
        data={listData}
        extraData={`${highlightId}-${mode}`}
        renderItem={renderConfession}
        keyExtractor={(item) => item._id}
        contentContainerStyle={styles.listContent}
        removeClippedSubviews={true}
        initialNumToRender={5}
        maxToRenderPerBatch={8}
        windowSize={7}
        updateCellsBatchingPeriod={50}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={true}
        onEndReached={loadMore}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); fetchConfessions(false); }}
            tintColor={T.yellow}
            colors={[T.ink]}
          />
        }
        ListEmptyComponent={
          firstLoad ? (
            <View style={styles.inlineLoader}>
              <LoadingRing size="small" />
            </View>
          ) : polishEmpty ? (
            <EmptyState mood="sleepy"
              title={mode === "saved" ? "no saved confessions yet" : "no confessions yet"}
              line={mode === "saved" ? "save a confession to find it here." : "confess. nobody will know it's you."}
              actionLabel={handleFabPress ? "create confession" : undefined} onAction={handleFabPress} centerAction />
          ) : (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="chatbubble-ellipses-outline" size={40} color={T.yellow} />
            </View>
            <Text style={styles.emptyTitle}>
              {mode === "saved" ? "no saved confessions yet" : "no confessions yet"}
            </Text>
            <Text style={styles.emptySubtitle}>
              {mode === "saved" ? "save a confession to find it here." : "confess. nobody will know it's you."}
            </Text>
            {handleFabPress && <TouchableOpacity style={styles.emptyBtn} onPress={handleFabPress}>
              <LinearGradient colors={[T.yellow]} style={styles.emptyBtnGradient}>
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.emptyBtnText}>create confession</Text>
                <Ionicons name="arrow-forward" size={18} color={T.ink} />
              </LinearGradient>
            </TouchableOpacity>}
          </View>
          )
        }
      />
      {menuOpen && (
        <>
          <Pressable accessible={false} style={menuStyles.backdrop} onPress={() => setMenuOpen(false)} />
          <ScrollView style={menuStyles.menu} accessibilityRole="menu" keyboardShouldPersistTaps="handled">
            {FEED_OPTIONS.map(({ key, label }) => (
              <Pressable key={key} accessibilityRole="menuitem" accessibilityLabel={label}
                accessibilityState={{ selected: mode === key }} style={menuStyles.option}
                onPress={() => choose(key === "general" ? { mode: key, tag: null } : { mode: key })}>
                <Text style={menuStyles.optionText}>{label}</Text>
                {mode === key && <Ionicons name="checkmark" size={18} color={T.yellow} />}
              </Pressable>
            ))}
            <View style={menuStyles.divider} />
            <Text style={menuStyles.sectionTitle}>Filter by tags</Text>
            {[ALL_TAGS, ...tags].map(({ id, label }) => (
              <Pressable key={id || "all-tags"} accessibilityRole="menuitem" accessibilityLabel={label}
                accessibilityState={{ selected: tag === id }} style={menuStyles.option} onPress={() => choose({ tag: id })}>
                <Text style={menuStyles.optionText}>{label}</Text>
                {tag === id && <Ionicons name="checkmark" size={18} color={T.yellow} />}
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const menuStyles = StyleSheet.create({
  container: { flex: 1 },
  header: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 16, paddingRight: 12 },
  title: { color: T.white, fontFamily: F.bodyBold, fontSize: 18 },
  trigger: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  backdrop: { ...StyleSheet.absoluteFillObject, zIndex: 1 },
  menu: { position: "absolute", top: 48, right: 12, minWidth: 180, maxWidth: "90%", maxHeight: "72%", borderRadius: 12, backgroundColor: T.inkSoft, zIndex: 2, elevation: 8 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: T.onInkMuted, marginHorizontal: 14 },
  sectionTitle: { paddingHorizontal: 14, paddingTop: 10, fontFamily: F.bodyBold, color: T.onInkMuted },
  option: { minHeight: 44, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  optionText: { color: T.white, fontFamily: F.bodySemi, fontSize: 15 },
});
