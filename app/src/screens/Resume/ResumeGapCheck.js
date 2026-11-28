// app/src/screens/Resume/ResumeGapCheck.js
// Resume full fix (resumeV2): the gap check, before "choose template" and before "finish / download".
//   each missing item: what to add, WHY it matters (one line), an example (fresher and experienced; the student's track
//   first) and "help me write this" (the coach chat on that exact gap). Required items block "continue" ("add 1 more
//   project to continue"); optional ones are suggestions and never block. The only way past a required item without it:
//   "I really don't have this" (experience, projects, education extras): the coach offers a fresher alternative, and the
//   item counts once that is added (utils/resumeRules ALTERNATIVES), never by the waiver alone.
//   the page: measured on the real render (PageFillMeter); under 85%: exactly what to add and how much; over one page:
//   "fit on one page" (tighter spacing first, shown before it is used; facts are never removed silently).
//   params: { resumeId, next: 'template' | 'finish' | 'download' | 'builder' }. Before a template the page isn't checked
//   yet (it depends on the template); before finish / download it is. A resume made before the gap check (no
//   settings.gate) gets the list as advice: "continue" always works for it.
import React, { useContext, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ResumeContext } from '../../context/ResumeContext';
import ScreenHeader from '../../ui/ScreenHeader';
import Button from '../../ui/Button';
import useAction from '../../hooks/useAction';
import PageFillMeter from '../../components/PageFillMeter';
import TemplateThumb from './studio/TemplateThumb';
import { strengthOf, gated } from '../../resume/strength';
import { trackOf, FILL_MAX } from '../../utils/resumeRules';
import { funnel } from '../../analytics/funnel';
import { color as T, font as F, MAX_FONT_SCALE as M } from '../../theme/tokens';

// "fit on one page", step 1: tighter spacing only (no text changes), in this order until it fits
export const FIT_STEPS = Object.freeze([
  { density: 'compact' },
  { density: 'compact', margins: 'narrow' },
  { density: 'compact', margins: 'narrow', size: 'S' },
]);

/** what blocks: the first required gap as an instruction ("add 1 more project to continue"), shown above the button */
export function blockLine(gaps, advisory) {
  if (!gaps.length || advisory) return '';
  const more = gaps.length > 1 ? ` (and ${gaps.length - 1} more above)` : '';
  return `${gaps[0].text.replace(/ to continue$/, '')} to continue${more}`;
}
/** the button's label (short: it fits on a phone); blocked: "continue", disabled, with blockLine above it */
export function continueLabel(gaps, next, advisory) {
  if (gaps.length && !advisory) return 'continue';
  return { template: 'choose a template', finish: 'finish my resume', download: 'download my resume', builder: 'back to the builder' }[next] || 'continue';
}

export default function ResumeGapCheck() {
  const navigation = useNavigation();
  const route = useRoute();
  const { resumeId, next = 'finish' } = route.params || {};
  const { resumes = [], currentResume, updateResume } = useContext(ResumeContext);
  const resume = resumes.find((r) => r._id === resumeId) || (currentResume?._id === resumeId ? currentResume : null);
  const [page, setPage] = useState(null);
  const [fitting, setFitting] = useState(null); // { step, page } while previewing "fit on one page"
  const [openOptional, setOpenOptional] = useState(false);
  const withPage = next !== 'template';
  const report = useMemo(() => (resume ? strengthOf(resume, withPage ? page : { fill: 1, pages: 1 }) : null), [resume, page, withPage]);
  const advisory = resume ? !gated(resume) : true;
  const track = trackOf(resume || {});
  const required = (report?.gaps || []).filter((g) => withPage || g.section !== 'page');

  const waive = useAction(async (_c, g) => {
    const waived = [...new Set([...(resume?.settings?.waived || []), g.key])];
    await updateResume(resume._id, { settings: { waived } });
    funnel('resume_gap_waived', { refId: g.key });
    navigation.navigate('ResumeCoachChat', { resumeId: resume._id, topic: g.key, alt: true });
  }, { errorTitle: 'not saved', fallback: 'please try again.' });
  const applyFit = useAction(async () => {
    if (!fitting) return;
    await updateResume(resume._id, { customStyles: FIT_STEPS[fitting.step] });
    funnel('resume_fit_one_page', { refId: String(fitting.step) });
    setFitting(null);
  }, { errorTitle: 'not saved', fallback: 'please try again.' });

  const go = () => {
    funnel('resume_gap_check_passed', { refId: next });
    if (next === 'template') navigation.replace('ResumeTemplate', { resumeId, checked: true });
    else if (next === 'builder') navigation.replace('ResumeBuilder', { resumeId });
    else if (next === 'download') navigation.replace('ResumeView', { resumeId, checked: true, autoDownload: true });
    else navigation.replace(route.params?.finishTo === 'ResumeView' ? 'ResumeView' : 'ResumeFinish', { resumeId, checked: true });
  };

  if (!resume) {
    return (
      <SafeAreaView style={s.safe}><ScreenHeader title="check your resume" /><Text style={s.muted} maxFontSizeMultiplier={M}>open a resume first.</Text></SafeAreaView>
    );
  }
  const blocked = required.length > 0 && !advisory;
  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="check your resume" />
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.scoreRow}>
          <Text style={s.score} maxFontSizeMultiplier={M} accessibilityLabel={`resume strength ${report.score} percent`}>{report.score}%</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.h} maxFontSizeMultiplier={M} accessibilityRole="header">{required.length ? `${required.length} ${required.length === 1 ? 'thing' : 'things'} to add` : 'ready'}</Text>
            <Text style={s.muted} maxFontSizeMultiplier={M}>{advisory ? 'advice for this resume: you can continue anytime.' : required.length ? 'add these to continue. each one says why it matters, with an example.' : 'every minimum is met and the page is full.'}</Text>
          </View>
        </View>
        {withPage && <PageFillMeter resume={resume} onPage={setPage} style={{ marginBottom: 12 }} />}

        {required.map((g) => (
          <View key={`${g.key}:${g.entry || ''}:${g.text}`} style={s.card} testID={`gap-${g.key}`}>
            <View style={s.cardHead}>
              <Ionicons name="alert-circle" size={20} color="#8A5A00" />
              <Text style={s.cardTitle} maxFontSizeMultiplier={M}>{g.text}</Text>
            </View>
            {!!g.why && <Text style={s.why} maxFontSizeMultiplier={M}>why: {g.why}</Text>}
            {(track === 'fresher' ? ['fresher', 'experienced'] : ['experienced', 'fresher']).map((k) => (g.example?.[k] ? <Text key={k} style={s.ex} maxFontSizeMultiplier={M}><Text style={s.exLabel}>{k === 'fresher' ? 'student example: ' : 'experienced example: '}</Text>{g.example[k]}</Text> : null))}
            <View style={s.btnRow}>
              {g.key === 'page_over' ? (
                <Button title="fit on one page" size="small" variant="accent" full={false} onPress={() => setFitting({ step: 0, page: null })} accessibilityLabel="fit on one page: tighter spacing first, shown before it is used" />
              ) : g.section !== 'page' ? (
                <Button title="help me write this" size="small" variant="accent" full={false} onPress={() => navigation.navigate('ResumeCoachChat', { resumeId, topic: g.key })} accessibilityLabel={`help me write this: ${g.text}`} />
              ) : null}
              {g.waivable && !advisory ? <Button title="I really don't have this" size="small" variant="ghost" full={false} onPress={() => waive.run(g)} loading={waive.running} accessibilityLabel={`I really don't have this: ${g.text}. the coach suggests what students use instead`} /> : null}
            </View>
          </View>
        ))}

        {fitting && (
          <View style={s.card} testID="fit-preview">
            <Text style={s.cardTitle} maxFontSizeMultiplier={M}>fit on one page: preview</Text>
            <Text style={s.why} maxFontSizeMultiplier={M}>tighter spacing only. your text stays exactly as it is.</Text>
            <TemplateThumb resume={resume} templateId={resume.template} styles={{ ...(resume.customStyles || {}), ...FIT_STEPS[fitting.step] }} width={220} height={311} />
            <PageFillMeter resume={resume} styles={{ ...(resume.customStyles || {}), ...FIT_STEPS[fitting.step] }} save={false} compact onPage={(p) => setFitting((f) => (f ? { ...f, page: p } : f))} style={{ marginTop: 8 }} />
            <View style={s.btnRow}>
              {fitting.page && fitting.page.pages === 1 && fitting.page.fill < FILL_MAX ? (
                <Button title="use this" size="small" variant="accent" full={false} onPress={() => applyFit.run()} loading={applyFit.running} />
              ) : fitting.step < FIT_STEPS.length - 1 ? (
                <Button title="tighter" size="small" variant="secondary" full={false} onPress={() => setFitting((f) => ({ step: f.step + 1, page: null }))} />
              ) : (
                <Text style={s.why} maxFontSizeMultiplier={M}>{'still over a page: shorten a few lines in the builder (the coach\'s "make it stronger" keeps every fact).'}</Text>
              )}
              <Button title="cancel" size="small" variant="ghost" full={false} onPress={() => setFitting(null)} />
            </View>
          </View>
        )}

        {!!report.suggestions.length && (
          <TouchableOpacity onPress={() => setOpenOptional((v) => !v)} style={s.optHead} accessibilityRole="button" accessibilityState={{ expanded: openOptional }}>
            <Text style={s.optTitle} maxFontSizeMultiplier={M}>{report.suggestions.length} {report.suggestions.length === 1 ? 'suggestion' : 'suggestions'} (optional, never block)</Text>
            <Ionicons name={openOptional ? 'chevron-up' : 'chevron-down'} size={18} color={T.ink} />
          </TouchableOpacity>
        )}
        {openOptional && report.suggestions.map((g) => (
          <View key={`opt:${g.key}:${g.text}`} style={s.opt}>
            <Text style={s.optText} maxFontSizeMultiplier={M}>{g.text}</Text>
            {!!g.why && <Text style={s.why} maxFontSizeMultiplier={M}>{g.why}</Text>}
          </View>
        ))}
      </ScrollView>
      <View style={s.footer}>
        {blocked ? <Text style={s.blockLine} maxFontSizeMultiplier={M} accessibilityLiveRegion="polite" testID="gap-block-line">{blockLine(required, advisory)}</Text> : null}
        <Button title={continueLabel(required, next, advisory)} variant="accent" onPress={go} disabled={blocked} accessibilityState={{ disabled: blocked }} testID="gap-continue" />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.paper },
  body: { padding: 16, paddingBottom: 24 },
  muted: { fontFamily: F.body, fontSize: 13, color: T.textMuted },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  score: { fontFamily: F.heading, fontSize: 34, color: T.ink, minWidth: 80 },
  h: { fontFamily: F.bodyBold, fontSize: 17, color: T.ink },
  card: { backgroundColor: T.card, borderRadius: 14, borderWidth: 1, borderColor: T.line, padding: 12, marginBottom: 10 },
  cardHead: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  cardTitle: { flex: 1, fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
  why: { fontFamily: F.body, fontSize: 13, color: T.textMuted, marginTop: 6 },
  ex: { fontFamily: F.body, fontSize: 13, color: T.ink, marginTop: 4 },
  exLabel: { fontFamily: F.bodySemi, color: T.textMuted },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' },
  optHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, minHeight: 44 },
  optTitle: { fontFamily: F.bodySemi, fontSize: 14, color: T.ink },
  opt: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: T.line },
  optText: { fontFamily: F.body, fontSize: 14, color: T.ink },
  blockLine: { fontFamily: F.bodySemi, fontSize: 14, color: '#8A5A00', marginBottom: 8, textAlign: 'center' },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: T.line, backgroundColor: T.paper },
});
