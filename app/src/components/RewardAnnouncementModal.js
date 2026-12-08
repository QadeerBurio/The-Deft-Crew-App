import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import RemoteImage from '../ui/RemoteImage';
import { color as T, font as F } from '../theme/tokens';

export default function RewardAnnouncementModal({ visible, notification, onClose, onRedeem }) {
  const image = notification?.metadata?.rewardImage;
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={styles.center} bounces={false}>
          <View style={styles.card}>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close reward">
              <MaterialCommunityIcons name="close" size={23} color={T.ink} />
            </Pressable>
            {image ? (
              <RemoteImage source={{ uri: image }} style={styles.image} size="card" resizeMode="cover" />
            ) : (
              <View style={styles.icon}><MaterialCommunityIcons name="gift-outline" size={30} color={T.ink} /></View>
            )}
            <Text style={styles.title} accessibilityRole="header">New points reward</Text>
            <Text style={styles.body}>{notification?.description}</Text>
            <Pressable onPress={onRedeem} style={styles.primary} accessibilityRole="button">
              <Text style={styles.label}>Redeem</Text>
              <MaterialCommunityIcons name="arrow-right" size={20} color={T.ink} />
            </Pressable>
            <Pressable onPress={onClose} style={styles.secondary} accessibilityRole="button">
              <Text style={styles.label}>Close</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.52)' },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 22, paddingVertical: 50 },
  card: { width: '100%', maxWidth: 400, padding: 22, paddingTop: 48, gap: 10, backgroundColor: T.card, borderRadius: 24 },
  close: { position: 'absolute', top: 8, right: 8, zIndex: 1, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  icon: { backgroundColor: T.yellowSoft, width: 58, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: 142, backgroundColor: T.yellowSoft, borderRadius: 15 },
  title: { fontFamily: F.headingBold, fontSize: 25, color: T.ink },
  body: { fontFamily: F.body, fontSize: 15, lineHeight: 22, color: T.textMuted },
  primary: { minHeight: 48, backgroundColor: T.yellow, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 6, padding: 10 },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center', padding: 8 },
  label: { fontFamily: F.bodyBold, color: T.ink, fontSize: 15 },
});
