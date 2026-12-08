import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import RemoteImage from '../ui/RemoteImage';
import { color as T, font as F } from '../theme/tokens';
import { CelebrationCard } from './RewardCelebration';

export default function RewardAnnouncementModal({ visible, notification, onClose, onRedeem }) {
  if (!visible || !notification) return null;

  const { metadata = {} } = notification;
  const image = metadata.rewardImage;
  return (
    <CelebrationCard
      key={notification._id}
      title={metadata.claimMode === 'free' || /free reward/i.test(notification.title) ? 'A free reward for you' : 'A new reward is here'}
      body={notification.description}
      icon="gift"
      celebrate
      onClose={onClose}
      testID="reward-announcement"
    >
      {!!image && <RemoteImage source={{ uri: image }} style={styles.image} size="card" resizeMode="cover" />}
      <Pressable onPress={onRedeem} style={({ pressed }) => [styles.primary, pressed && styles.pressed]} accessibilityRole="button">
        <Text style={styles.label}>View reward</Text>
        <Ionicons name="arrow-forward" size={19} color={T.ink} />
      </Pressable>
      <Pressable onPress={onClose} style={styles.secondary} accessibilityRole="button">
        <Text style={styles.secondaryLabel}>Maybe later</Text>
      </Pressable>
    </CelebrationCard>
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', height: 112, backgroundColor: T.yellowSoft, borderRadius: 16, marginVertical: 4 },
  primary: { alignSelf: 'stretch', minHeight: 50, backgroundColor: T.yellow, borderRadius: 16, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 8, padding: 10 },
  pressed: { opacity: 0.8 },
  secondary: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  label: { fontFamily: F.bodyBold, color: T.ink, fontSize: 15 },
  secondaryLabel: { fontFamily: F.bodySemi, color: T.textMuted, fontSize: 14 },
});
