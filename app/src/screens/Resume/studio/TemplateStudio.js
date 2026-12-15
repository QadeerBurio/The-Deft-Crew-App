// app/src/screens/Resume/studio/TemplateStudio.js
// P3-6 template studio (flags resumeV2 + resumeTemplatesV2): "recommended for you" first (3, with the reason), then
// the gallery by collection with the student's own resume in every card, an "ATS-safe only" filter, a badge on each
// (ATS-safe: tested on the real PDF), long-press two to compare them side by side, "customise" and "use this
// template". Content never changes when the template does. Only the five and the templates the owner approved show.
// Resume full fix: 50 templates in 12 collections (one tab each), "recommended for you" from the field, the experience
// level and the target role, how full the page is in the selected template (measured on the real render), and the gap
// check first for a resume made or edited with it (content minimums; the page is checked again before finishing).
// Owner (29 Nov): the gap check never blocks templates. Two tabs: "templates" (always open: all 50, collections,
// recommended, colours / fonts, the live preview with the page meter) and "missing (N)" (the checklist; "ready ✓" at
// 0). With items missing, a banner on the templates tab ("18 things missing · your resume fills 51% of the page") opens
// the missing tab. Blocking stays only on finish / download / share / apply (missing/MissingBlock.js).
import React, { useContext, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Dimensions, Modal, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ResumeContext } from '../../../context/ResumeContext';
import ScreenHeader from '../../../ui/ScreenHeader';
import Chip from '../../../ui/Chip';
import Button from '../../../ui/Button';
import useAction from '../../../hooks/useAction';
import { color as T, font as F, MAX_FONT_SCALE as M } from '../../../theme/tokens';
import { templateOf } from '../../../services/templateService';
import { funnel } from '../../../analytics/funnel';
import { galleryTemplates, recommend, COLLECTIONS } from '../../../resume/studio';
import TemplateThumb from './TemplateThumb';
import CustomiseSheet from './CustomiseSheet';
import useFlag from '../../../hooks/useFlag';
import { templateOutcomes, hiddenTemplates } from '../../../resume/finishApi';
import PageFillMeter from '../../../components/PageFillMeter';
import { strengthOf, useScoreOpts } from '../../../resume/strength';
import { trackOf } from '../../../utils/resumeRules';
import { finishShown } from '../../../resume/finishMoment';
import MissingList from '../missing/MissingList';

const W = Dimensions.get('window').width;
const CARD_W = Math.floor((W - 16 * 2 - 12) / 2);
const CARD_H = Math.round((CARD_W - 16) * 1.414);
const REC_W = Math.round(W * 0.42);
const REC_H = Math.round((REC_W - 12) * 1.414);
const TABS = [['all', 'all'], ...Object.entries(COLLECTIONS)]; // resume full fix: every collection
// r8: each card is a WebView with the fonts embedded; with 15 templates that's too many at once on a low-end phone.
// The gallery mounts the first GALLERY_FIRST cards' previews, then GALLERY_STEP more as the student nears the end.
const GALLERY_FIRST = 8;
const GALLERY_STEP = 6;

function Badge({ ats }) {
  if (ats === 'safe') return <Text style={s.badgeSafe} maxFontSizeMultiplier={M} accessibilityLabel="ATS-safe">ATS-safe</Text>;
  if (ats === 'design') return <Text style={s.badgeDesign} maxFontSizeMultiplier={M}>design</Text>;
  return null;
}

export default function TemplateStudio() {
  const navigation = useNavigation();
  const route = useRoute();
  const { resumeId } = route.params || {};
  const { resumes = [], currentResume, updateResume } = useContext(ResumeContext);
  const resume = resumes.find((r) => r._id === resumeId) || (currentResume?._id === resumeId ? currentResume : null) || (!resumeId ? resumes[0] : null);
  const applied = templateOf(resume?.template).id;
  // owner (25 Nov 2026): templates the admin hid (no app update); none hidden until the server answers or if it can't
  const [hidden, setHidden] = useState([]);
  useEffect(() => {
    let live = true;
    hiddenTemplates().then((h) => { if (live && Array.isArray(h)) setHidden(h); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const list = useMemo(() => galleryTemplates(hidden, applied), [hidden, applied]);
  const [selected, setSelected] = useState(applied);
  const [tab, setTab] = useState('all');
  const [atsOnly, setAtsOnly] = useState(false);
  const [compare, setCompare] = useState([]);
  const [customising, setCustomising] = useState(false);
  const [previews, setPreviews] = useState(GALLERY_FIRST); // gallery cards with a live preview (r8)
  useEffect(() => { setPreviews(GALLERY_FIRST); }, [tab, atsOnly]);
  const nearEnd = ({ nativeEvent: e }) => {
    if (e && e.layoutMeasurement.height + e.contentOffset.y >= e.contentSize.height - CARD_H * 2) setPreviews((n) => n + GALLERY_STEP);
  };
  const recs = useMemo(() => recommend(resume || {}, list), [resume, list]);
  // owner (29 Nov): never blocked here. The "missing" tab and the banner say what is left; the page is the selected
  // template's, measured live
  const v2 = useFlag('resumeV2') === true;
  const finishOn = useFlag('resumeFinish') === true;
  const [pane, setPane] = useState(route.params?.tab === 'missing' ? 'missing' : 'templates');
  useEffect(() => { if (route.params?.tab === 'missing') setPane('missing'); }, [route.params?.tab]);
  const [page, setPage] = useState(null);
  useEffect(() => { setPage(null); }, [selected]);
  const scoreOpts = useScoreOpts(resume); // coach v3 round 2: the V3 score and minimums when resumeCoachV3 is on
  const report = useMemo(() => (v2 && resume ? strengthOf(resume, page, scoreOpts) : null), [v2, resume, page, scoreOpts]);
  const missingCount = report ? report.gaps.length : 0;
  const track = trackOf(resume || {});
  const waive = useAction(async (_c, g) => {
    const waived = [...new Set([...(resume?.settings?.waived || []), g.key])];
    await updateResume(resume._id, { settings: { waived } });
    navigation.navigate('ResumeCoachChat', { resumeId: resume._id, topic: g.key, alt: true });
  }, { errorTitle: 'not saved', fallback: 'please try again.' });
  const removeEntry = useAction(async (_c, rm) => {
    const left = (resume?.[rm.field] || []).filter((e) => String(e?._id) !== String(rm.entryId));
    await updateResume(resume._id, { [rm.field]: left });
  }, { errorTitle: 'not removed', fallback: 'please try again.' });
  // P3d (resumeOutcomeStats): the real interview rate, only for templates the server says have enough data (>= 30
  // applications and >= 10 interviews); nothing at all for the rest
  const statsOn = useFlag('resumeOutcomeStats') === true;
  const [stats, setStats] = useState({});
  useEffect(() => {
    let live = true;
    if (!statsOn) { setStats({}); return undefined; }
    templateOutcomes().then((d) => { if (live) setStats(Object.fromEntries((d?.templates || []).filter((t) => t && t.id && t.applications > 0).map((t) => [t.id, t]))); }).catch(() => {});
    return () => { live = false; };
  }, [statsOn]);

  const pick = (id) => { setSelected(id); funnel(`template_previewed`, { refId: id }); };
  const toggleCompare = (id) => setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c.slice(-1), id]));

  const apply = useAction(async (_c, id = selected) => {
    if (!resume?._id) return;
    await updateResume(resume._id, { template: id });
    const badge = list.find((t) => t.id === id)?.ats;
    funnel('template_selected', { refId: id });
    if (badge) funnel(`resume_ats_badge_${badge}`, { refId: id });
    // the finish moment once the resume is ready (nothing missing); otherwise the preview, where download waits
    if (v2 && finishOn && report && !report.gaps.length && !(await finishShown(resume._id))) { navigation.navigate('ResumeFinish', { resumeId: resume._id }); return; }
    navigation.navigate('ResumeView', { resumeId: resume._id });
  }, { errorTitle: 'template not saved', fallback: 'please try again.' });

  if (!resume) {
    return (
      <SafeAreaView style={s.safe}>
        <ScreenHeader title="templates" />
        <View style={s.center}><Text style={s.muted} maxFontSizeMultiplier={M}>open a resume first, then pick its template.</Text></View>
      </SafeAreaView>
    );
  }
  const shown = list.filter((t) => (tab === 'all' || t.collection === tab) && (!atsOnly || t.ats === 'safe'));
  const card = (t, w, h, preview = true) => {
    const on = selected === t.id;
    const cmp = compare.includes(t.id);
    return (
      <TouchableOpacity
        key={t.id}
        style={[s.card, { width: w + 12 }, on && s.cardOn, cmp && s.cardCompare]}
        onPress={() => pick(t.id)}
        onLongPress={() => toggleCompare(t.id)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={`${t.name} template${applied === t.id ? ', in use' : ''}${t.ats === 'safe' ? ', ATS-safe' : ''}`}
        accessibilityHint="long-press to compare with another template"
        testID={`template-${t.id}`}
      >
        {preview ? <TemplateThumb resume={resume} templateId={t.id} width={w} height={h} /> : <View style={[s.thumbWait, { width: w, height: h }]} />}
        <View style={s.cardFoot}>
          <Text style={s.name} maxFontSizeMultiplier={M} numberOfLines={1}>{t.name}</Text>
          {on ? <Ionicons name="checkmark-circle" size={18} color={T.ink} /> : null}
        </View>
        <View style={s.badges}>
          <Badge ats={t.ats} />
          {applied === t.id ? <Text style={s.inUse} maxFontSizeMultiplier={M}>in use</Text> : null}
          {cmp ? <Text style={s.inUse} maxFontSizeMultiplier={M}>comparing</Text> : null}
        </View>
        {stats[t.id] ? <Text style={s.stat} maxFontSizeMultiplier={M} accessibilityLabel={`${stats[t.id].rate} percent of ${stats[t.id].applications} applications on tdc jobs got an interview`}>{stats[t.id].rate}% got an interview ({stats[t.id].applications} applications)</Text> : null}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="templates" />
      {v2 ? (
        <View style={s.panes} accessibilityRole="tablist">
          {[['templates', 'templates'], ['missing', missingCount ? `missing (${missingCount})` : 'ready ✓']].map(([id, label]) => (
            <Pressable key={id} onPress={() => setPane(id)} style={[s.paneBtn, pane === id && s.paneOn]} accessibilityRole="tab" accessibilityState={{ selected: pane === id }} accessibilityLabel={label} testID={`pane-${id}`}>
              <Text style={[s.paneText, pane === id && s.paneTextOn]} maxFontSizeMultiplier={M}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {v2 && pane === 'missing' ? (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }} testID="pane-missing-body">
          <PageFillMeter resume={resume} templateId={selected} save={selected === applied} onPage={setPage} compact style={{ marginBottom: 12 }} />
          <MissingList report={report} track={track}
            onHelp={(key, gap) => navigation.navigate('ResumeCoachChat', { resumeId: resume._id, topic: key, entryId: gap.entryId, issue: gap.text, review: true })}
            onWaive={(g) => waive.run(g)}
            onRemove={scoreOpts.v3 ? (rm) => removeEntry.run(rm) : undefined}
            onFit={() => navigation.navigate('ResumeGapCheck', { resumeId: resume._id, next: 'builder' })} />
        </ScrollView>
      ) : (
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} scrollEventThrottle={200} onScroll={nearEnd}>
        {v2 && missingCount > 0 ? (
          <Pressable onPress={() => setPane('missing')} style={s.banner} accessibilityRole="button" testID="missing-banner" accessibilityLabel={`${missingCount} things missing. open the missing list`}>
            <Text style={s.bannerText} maxFontSizeMultiplier={M}>{`${missingCount} ${missingCount === 1 ? 'thing' : 'things'} missing · ${page ? (page.pages > 1 ? `your resume runs onto ${page.pages} pages` : `your resume fills ${Math.round(page.fill * 100)}% of the page`) : 'measuring your page…'}`}</Text>
            <Text style={s.bannerLink} maxFontSizeMultiplier={M}>{"see what's missing ›"}</Text>
          </Pressable>
        ) : null}
        <Text style={s.h} maxFontSizeMultiplier={M}>recommended for you</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.recRow}>
          {recs.map((r) => {
            const t = list.find((x) => x.id === r.id);
            return t ? (
              <View key={r.id} style={{ width: REC_W + 12 }}>
                {card(t, REC_W, REC_H)}
                <Text style={s.reason} maxFontSizeMultiplier={M}>{r.reason}</Text>
              </View>
            ) : null;
          })}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
          {TABS.filter(([id]) => id === 'all' || list.some((t) => t.collection === id)).map(([id, label]) => <Chip key={id} label={label} selected={tab === id} onPress={() => setTab(id)} />)}
          <Chip label="ATS-safe only" selected={atsOnly} onPress={() => setAtsOnly((v) => !v)} />
        </ScrollView>
        {v2 && <PageFillMeter resume={resume} templateId={selected} save={selected === applied} onPage={setPage} compact style={{ marginHorizontal: 16, marginTop: 4 }} />}
        <Text style={s.note} maxFontSizeMultiplier={M}>every card is your own resume. switching template never changes your text. long-press two to compare.</Text>
        <View style={s.grid}>{shown.map((t, i) => card(t, CARD_W - 16, CARD_H, i < previews))}</View>
        {!shown.length && <Text style={s.muted} maxFontSizeMultiplier={M}>no template matches these filters.</Text>}
      </ScrollView>
      )}
      <View style={s.footer}>
        <Button title="customise" variant="secondary" full={false} onPress={() => setCustomising(true)} accessibilityLabel="customise colours, fonts and sections" />
        <View style={{ flex: 1 }}><Button title="use this template" variant="accent" onPress={() => apply.run(selected)} loading={apply.running} /></View>
      </View>

      <Modal visible={compare.length === 2} animationType="slide" onRequestClose={() => setCompare([])}>
        <SafeAreaView style={s.safe}>
          <ScreenHeader title="compare" onBack={() => setCompare([])} />
          <View style={s.compareRow}>
            {compare.map((id) => {
              const t = list.find((x) => x.id === id);
              return (
                <View key={id} style={{ flex: 1, alignItems: 'center' }}>
                  <TemplateThumb resume={resume} templateId={id} width={(W - 48) / 2} height={((W - 48) / 2) * 1.414} />
                  <Text style={s.name} maxFontSizeMultiplier={M}>{t?.name}</Text>
                  <Badge ats={t?.ats} />
                  <Button title="use this" size="small" variant="accent" full={false} onPress={() => { setCompare([]); apply.run(id); }} style={{ marginTop: 8 }} />
                </View>
              );
            })}
          </View>
        </SafeAreaView>
      </Modal>

      <CustomiseSheet visible={customising} onClose={() => setCustomising(false)} resume={resume} templateId={selected} updateResume={updateResume} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.paper },
  panes: { flexDirection: 'row', marginHorizontal: 16, marginTop: 4, marginBottom: 6, backgroundColor: T.card, borderRadius: 12, borderWidth: 1, borderColor: T.line, padding: 4 },
  paneBtn: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  paneOn: { backgroundColor: T.ink },
  paneText: { fontFamily: F.bodySemi, fontSize: 14, color: T.ink },
  paneTextOn: { color: T.white },
  banner: { marginHorizontal: 16, marginBottom: 10, padding: 12, borderRadius: 12, backgroundColor: '#FFF8E6', borderWidth: 1, borderColor: '#B7791F' },
  bannerText: { fontFamily: F.bodySemi, fontSize: 14, color: '#8A5A00' },
  bannerLink: { fontFamily: F.bodyBold, fontSize: 13, color: T.ink, marginTop: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  muted: { fontFamily: F.body, fontSize: 14, color: T.textMuted, textAlign: 'center', padding: 16 },
  h: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink, paddingHorizontal: 16, marginTop: 4, marginBottom: 8 },
  recRow: { paddingHorizontal: 16, gap: 12 },
  reason: { fontFamily: F.body, fontSize: 12, color: T.textMuted, marginTop: 4 },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 16, paddingBottom: 4 },
  note: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted, paddingHorizontal: 16, marginTop: 8, marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16 },
  card: { backgroundColor: T.card, borderRadius: 12, borderWidth: 2, borderColor: T.line, padding: 6 },
  thumbWait: { borderRadius: 6, borderWidth: 1, borderColor: T.lineSoft, backgroundColor: T.paper }, // r8: preview not mounted yet
  cardOn: { borderColor: T.ink },
  cardCompare: { borderStyle: 'dashed' },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  name: { flex: 1, fontFamily: F.bodyBold, fontSize: 14, color: T.ink },
  badges: { flexDirection: 'row', gap: 6, marginTop: 2, minHeight: 16 },
  badgeSafe: { fontFamily: F.bodySemi, fontSize: 11, color: T.success },
  badgeDesign: { fontFamily: F.bodySemi, fontSize: 11, color: '#8A5A00' },
  inUse: { fontFamily: F.bodySemi, fontSize: 11, color: T.textMuted },
  stat: { fontFamily: F.body, fontSize: 11, color: T.textMuted, marginTop: 2 },
  footer: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 16, borderTopWidth: 1, borderTopColor: T.line },
  compareRow: { flexDirection: 'row', gap: 16, padding: 16 },
});
