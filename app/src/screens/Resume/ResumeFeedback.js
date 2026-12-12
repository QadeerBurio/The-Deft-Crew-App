// app/src/screens/Resume/ResumeFeedback.js
// P3d (plan P3-7, flags resumeV2 + resumeFeedback): recruiter-style feedback on one resume: what works, what to fix,
// next steps. The rules part is instant and the same for everyone; one AI pass adds points from the resume's own
// text (never an invented number). Each next step has "fix it", which opens the builder at that section.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import ScreenHeader from '../../ui/ScreenHeader';
import Card from '../../ui/Card';
import Button from '../../ui/Button';
import Skeleton from '../../ui/Skeleton';
import { color as T, font as F, MAX_FONT_SCALE as M } from '../../theme/tokens';
import { getFeedback } from '../../resume/finishApi';
import { KEY_TO_ID } from '../../resume/resumeV2';
import { funnel } from '../../analytics/funnel';

const SECTIONS = [
  ['strong', 'What works', 'checkmark-circle-outline', T.success, T.successBg],
  ['weak', 'What to fix', 'alert-circle-outline', T.danger, T.dangerBg],
  ['improvements', 'Next steps', 'arrow-forward-circle-outline', T.ink, T.yellowSoft],
];

export default function ResumeFeedback() {
  const navigation = useNavigation();
  const { resumeId } = useRoute().params || {};
  const [state, setState] = useState({ loading: true, data: null, error: '' });

  const load = useCallback(async () => {
    setState({ loading: true, data: null, error: '' });
    try {
      const data = await getFeedback(resumeId);
      setState({ loading: false, data, error: '' });
    } catch (e) {
      const status = e?.response?.status;
      setState({ loading: false, data: null, error: status === 429 ? 'you\'ve asked for a lot of help this hour. try again a little later.' : 'feedback didn\'t load. check your connection and try again.' });
    }
  }, [resumeId]);
  useEffect(() => { funnel('resume_feedback_opened', { refId: String(resumeId || '') }); load(); }, [load, resumeId]);

  const fix = (item) => {
    funnel(`resume_feedback_fix_${item.stepKey}`, { refId: String(resumeId || '') });
    const id = KEY_TO_ID[item.stepKey];
    // step (1-7) for the builder's older param; stepKey opens the fresher steps too
    navigation.navigate('ResumeBuilder', { resumeId, stepKey: item.stepKey, ...(id <= 7 ? { step: id } : {}) });
  };

  const { loading, data, error } = state;
  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="recruiter feedback" />
      <ScrollView contentContainerStyle={s.body}>
        {loading && (
          <View accessibilityLabel="loading your feedback">
            <Text style={s.lead} maxFontSizeMultiplier={M} accessibilityLiveRegion="polite">Reading your resume like a recruiter...</Text>
            <Skeleton rows={3} height={96} />
          </View>
        )}
        {!!error && (
          <Card>
            <Text style={s.item} maxFontSizeMultiplier={M} accessibilityLiveRegion="polite">{error}</Text>
            <Button title="try again" variant="accent" size="small" full={false} onPress={load} style={s.retry} />
          </Card>
        )}
        {data && (
          <>
            <View style={s.overview}>
              <View style={s.overviewIcon}><Ionicons name="document-text-outline" size={22} color={T.ink} /></View>
              <View style={s.copy}>
                <Text style={s.overviewTitle} maxFontSizeMultiplier={M}>{data.ai ? "AI-assisted review" : "Quick resume check"}</Text>
                <Text style={s.lead} maxFontSizeMultiplier={M}>
                  {data.ai ? "See what stands out and which sections to improve." : "These tips come from the resume checklist. Try again later for a detailed review."}
                </Text>
              </View>
            </View>
            {SECTIONS.map(([key, title, icon, tint, background]) => {
              const items = Array.isArray(data[key]) ? data[key] : [];
              if (!items.length) return null;
              return (
                <Card key={key} style={s.card}>
                  <View style={s.sectionHeader}>
                    <View style={[s.sectionIcon, { backgroundColor: background }]}><Ionicons name={icon} size={19} color={tint} /></View>
                    <Text style={s.h} accessibilityRole="header" maxFontSizeMultiplier={M}>{title}</Text>
                  </View>
                  {items.map((it, i) => (
                    <View key={`${key}-${i}`} style={s.row}>
                      <View style={s.copy}>
                        <Text style={s.item} maxFontSizeMultiplier={M}>{it.text}</Text>
                        {key !== 'strong' && it.stepKey && KEY_TO_ID[it.stepKey] ? (
                          <Button title="fix it" icon={<Ionicons name="create-outline" size={15} color={T.ink} />} size="small" variant="secondary" full={false} onPress={() => fix(it)} style={s.fixButton} accessibilityLabel={`fix it: ${it.text}`} />
                        ) : null}
                      </View>
                    </View>
                  ))}
                </Card>
              );
            })}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.paper },
  body: { padding: 16, paddingBottom: 32, gap: 12 },
  lead: { fontFamily: F.body, fontSize: 14, color: T.textMuted, marginTop: 3 },
  overview: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: T.yellowSoft },
  overviewIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: T.yellow },
  overviewTitle: { fontFamily: F.headingBold, fontSize: 17, color: T.ink },
  copy: { flex: 1, minWidth: 0 },
  card: { gap: 0 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  sectionIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  h: { fontFamily: F.bodyBold, fontSize: 16, color: T.ink, marginBottom: 2 },
  row: { flexDirection: 'row', paddingVertical: 9, borderTopWidth: 1, borderTopColor: T.line },
  retry: { marginTop: 12, minHeight: 44 },
  fixButton: { marginTop: 7, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: T.line, backgroundColor: T.yellowSoft },
  item: { fontFamily: F.body, fontSize: 14.5, lineHeight: 20, color: T.ink },
});
