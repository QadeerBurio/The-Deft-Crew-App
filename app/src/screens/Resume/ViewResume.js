// app/src/screens/Resume/ViewResume.js — the full-screen preview of the exact PDF, then save / share.
// The PDF is made once from the same HTML as everywhere else (utils/resumeFiles -> templateService) and shown:
//   build with react-native-pdf + blob-util (1.2.1+): the PDF itself, pinch zoom, page count
//   iPhone without it: the PDF file in the WebView (WKWebView shows PDFs natively, pinch zoom)
//   Android without it: the same HTML in the WebView with zoom, page count from expo-print
// "edit" goes back to any builder section; "Save to phone" (Android) / "Save to Files" (iPhone) and "Share"
// are separate buttons. One PDF job at a time; the view/download/share counters never block anything.
import LoadingRing from "../../ui/LoadingRing";
import React, { useState, useEffect, useContext, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, useNavigation } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { ResumeContext } from '../../context/ResumeContext';
import { useGuestGate } from '../../guest/GuestGate';
import resumeApi from '../../api/resumeApi';
import ScreenHeader from '../../ui/ScreenHeader';
import ResumeStrength from '../../components/ResumeStrength';
import useAction from '../../hooks/useAction';
import { resumeName } from '../../utils/resumeRules';
import { TEMPLATES, canonicalTemplate } from '../../services/templateService';
import useFlag from '../../hooks/useFlag';
import { COACH_FLAG } from '../../resume/coach';
import { ScoreRing } from './ScoreRing';
import PageFillMeter from '../../components/PageFillMeter';
import MissingBlock, { blockFor } from './missing/MissingBlock';
import { makeResumePdf, saveResumePdf, shareResumePdf, openSavedPdf, nativePdfView, canSaveToFilesDialog, resumeHtml, resumeHtmlAsync } from '../../utils/resumeFiles';
import { color as T, font as F, MAX_FONT_SCALE as M } from '../../theme/tokens';

export const EDIT_TARGETS = [
  { label: 'contact', step: 1 }, { label: 'education', step: 2 }, { label: 'experience', step: 3 }, { label: 'projects', step: 4 },
  { label: 'certificates', step: 5 }, { label: 'summary', step: 6 }, { label: 'skills', step: 7 }, { label: 'template', screen: 'ResumeTemplate' },
  { label: 'missing', screen: 'ResumeGapCheck', params: { next: 'preview' } },
];

const renderMetric = (value, tint) => <ScoreRing value={value} size={52} light tint={tint} showPercent />;

const ResumeViewScreen = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const { resumeId } = route.params || {};
  const { requireAccount, isGuest: guestMode } = useGuestGate();
  const { resumes, loadResume, updateResume } = useContext(ResumeContext);
  const [resume, setResume] = useState(null);
  // 'loading' | 'ready' | 'error' (never an endless spinner)
  const [loadState, setLoadState] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [pdf, setPdf] = useState(null); // { uri, name, pages, key }
  // P3-6: the preview with its fonts embedded (library templates / a chosen pair); system fonts until it is ready
  const [previewHtml, setPreviewHtml] = useState(null);
  useEffect(() => {
    let live = true;
    setPreviewHtml(null);
    if (resume) resumeHtmlAsync(resume).then((h) => { if (live) setPreviewHtml(h); }).catch(() => {});
    return () => { live = false; };
  }, [resume]);
  const [pages, setPages] = useState(null);
  const PdfView = useRef(nativePdfView()).current;

  useEffect(() => {
    let isMounted = true;
    const fetchFresh = async () => {
      setLoadState('loading');
      let found = null;
      if (resumeId) {
        // guest resumes live on the device only: no server call for them
        if (!guestMode) {
          try {
            const res = await resumeApi.getResume(resumeId, true);
            if (res?.success && res?.data) found = res.data;
          } catch (err) {
            console.warn('[resume view] fresh copy not loaded, using the saved list:', err?.message);
          }
        }
        if (!found) found = loadResume(resumeId) || (Array.isArray(resumes) ? resumes.find((r) => r._id === resumeId) : null);
      } else if (resumes && resumes.length > 0) {
        found = resumes[0];
      }
      if (!isMounted) return;
      if (found) { setResume(found); setLoadState('ready'); }
      else setLoadState('error');
    };
    fetchFresh();
    return () => { isMounted = false; };
  }, [resumeId, guestMode, attempt]);

  // an edit saved elsewhere (builder, templates, offline copy) shows here without another request
  useEffect(() => {
    if (!resume?._id || !Array.isArray(resumes)) return;
    const fresh = resumes.find((r) => r._id === resume._id);
    if (fresh && fresh !== resume && fresh.updatedAt && fresh.updatedAt !== resume.updatedAt) setResume(fresh);
  }, [resumes]);

  // a background counter: never blocks or fails the PDF
  const bump = (field) => {
    if (!resume?._id || guestMode) return;
    updateResume(resume._id, { [field]: (resume[field] || 0) + 1 }).catch((e) => console.warn('[resume view] counter not saved:', e?.message));
  };

  const pdfKey = resume ? `${resume._id}|${resume.updatedAt || ''}|${canonicalTemplate(resume.template)}` : '';
  // the PDF for what is on screen (made again only when the resume or its template changed)
  const ensurePdf = async () => {
    if (pdf && pdf.key === pdfKey) return pdf;
    const made = { ...(await makeResumePdf(resume)), key: pdfKey };
    setPdf(made);
    if (made.pages) setPages(made.pages);
    return made;
  };

  // one job at a time: making the preview PDF, saving, sharing
  const job = useAction(async (_c, mode) => {
    const file = await ensurePdf();
    if (mode === 'preview') return;
    if (mode === 'share') {
      const r = await shareResumePdf(file);
      if (r.status === 'shared') bump('shareCount');
      else if (r.message) Alert.alert('not shared', r.message);
      return;
    }
    const r = await saveResumePdf(file);
    if (r.status === 'saved') {
      bump('downloadCount');
      const buttons = Platform.OS === 'android' && r.uri ? [{ text: 'ok', style: 'cancel' }, { text: 'open', onPress: () => { openSavedPdf(r.uri).then((ok) => { if (!ok) Alert.alert("couldn't open it", 'open it from your Files or Downloads app.'); }); } }] : [{ text: 'ok' }];
      Alert.alert(r.message, `${file.name}`, buttons);
    } else if (r.status === 'shared') {
      bump('downloadCount');
    } else if (r.status === 'denied') {
      Alert.alert('not saved', r.message);
    }
  }, { errorTitle: "couldn't make the pdf", fallback: 'please try again.' });
  const busy = job.running;

  // make the preview PDF as soon as the resume is here (and again after an edit or a template change)
  useEffect(() => {
    if (loadState === 'ready' && resume && (!pdf || pdf.key !== pdfKey)) {
      ensurePdf().catch((e) => console.warn('[resume view] preview pdf not made:', e?.message));
    }
  }, [loadState, pdfKey]);

  // resume full fix (resumeV2): a resume made or edited with the gap check downloads / shares once it passes (the gap
  // check opens first); an older finished resume keeps download and share (the checklist is advice for it)
  const v2 = useFlag('resumeV2') === true;
  const coachV3 = useFlag('resumeCoachV3') === true; // coach v3 round 2: the V3 minimums in the gate
  const coachEnabled = useFlag(COACH_FLAG) === true;
  // owner (29 Nov): a sheet naming the top item, "see what's missing" opens the template step's missing tab; the page is
  // the one measured here (live). owner (17 Dec): it never blocks: "save anyway" / "share anyway" carry on
  const [livePage, setLivePage] = useState(null);
  const [block, setBlock] = useState(null); // { report, action }
  const waitFor = (action) => { const b = v2 ? blockFor(resume, livePage, { v3: coachV3 }) : null; if (b) setBlock({ report: b, action }); return !!b; };
  const handleSave = () => { if (!requireAccount()) return; if (waitFor('download')) return; job.run('save'); };
  const handleShare = () => { if (!requireAccount()) return; if (waitFor('share')) return; job.run('share'); };
  // back from a passed gap check with "download my resume": the download starts once (no second tap)
  const autoDone = useRef(false);
  useEffect(() => { if (route.params?.autoDownload && resume && loadState === 'ready' && !autoDone.current) { autoDone.current = true; handleSave(); } }, [resume, loadState]); // eslint-disable-line react-hooks/exhaustive-deps
  const goEdit = (t) => (t.screen ? navigation.navigate(t.screen, { resumeId: resume._id, ...t.params }) : navigation.navigate('ResumeBuilder', { resumeId: resume._id, step: t.step }));

  if (loadState === 'error' && !resume) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <ScreenHeader title="preview" onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <View style={styles.stateIcon}><Ionicons name="document-outline" size={24} color={T.ink} /></View>
          <Text style={styles.centerText} accessibilityRole="alert">Couldn&apos;t open this resume. Check your connection and try again.</Text>
          <TouchableOpacity onPress={() => setAttempt((n) => n + 1)} style={[styles.btn, styles.retry]} accessibilityRole="button" accessibilityLabel="try again">
            <Text style={styles.btnPrimaryText}>try again</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (!resume) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <ScreenHeader title="Resume preview" onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <LoadingRing size="large" />
          <Text style={styles.centerText}>Loading resume...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const tpl = TEMPLATES.find((x) => x.id === canonicalTemplate(resume.template)) || TEMPLATES[0];
  const ready = pdf && pdf.key === pdfKey;
  const saveLabel = Platform.OS === 'android' ? 'Save to phone' : 'Save to Files';
  const pageText = pages ? `${pages} page${pages === 1 ? '' : 's'}` : ready ? '' : 'making pdf…';

  let viewer;
  if (PdfView && ready) {
    viewer = (
      <PdfView
        source={{ uri: pdf.uri }}
        style={styles.viewer}
        onLoadComplete={(n) => setPages(n)}
        enablePaging={false}
        minScale={1}
        maxScale={4}
        trustAllCerts={false}
        onError={(e) => console.warn('[resume view] pdf view:', e?.message || e)}
      />
    );
  } else if (Platform.OS === 'ios' && ready) {
    viewer = <WebView testID="pdf-file" originWhitelist={['*']} source={{ uri: pdf.uri }} allowingReadAccessToURL={pdf.uri} style={styles.viewer} />;
  } else {
    viewer = (
      <WebView
        testID="pdf-html"
        originWhitelist={['*']}
        source={{ html: previewHtml || resumeHtml(resume) }}
        style={styles.viewer}
        scalesPageToFit
        setBuiltInZoomControls
        setDisplayZoomControls={false}
        startInLoadingState
        renderLoading={() => <View style={styles.center}><LoadingRing size="large" /></View>}
        onShouldStartLoadWithRequest={(req) => !/^(https?:|mailto:|tel:)/.test(req.url)}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
      <ScreenHeader title={resumeName(resume)} onBack={() => navigation.goBack()} />

      <View style={styles.meta}>
        <ResumeStrength resume={resume} compact renderRing={renderMetric} style={styles.metric} onGoTo={(step) => navigation.navigate('ResumeBuilder', { resumeId: resume._id, step })} />
        {v2 && resume?._id && !String(resume._id).startsWith('guest_') ? (
          <PageFillMeter resume={resume} compact renderRing={renderMetric} onPage={setLivePage} style={styles.metric} />
        ) : null}
      </View>
      <View style={styles.fileMeta}>
        <Ionicons name="document-text-outline" size={15} color={T.textMuted} />
        <Text style={styles.metaSub} maxFontSizeMultiplier={M}>{tpl.name} &middot; A4</Text>
        {!!pageText && <Text style={styles.metaText} maxFontSizeMultiplier={M} testID="page-count">{pageText}</Text>}
      </View>
      {pages > 2 ? <Text style={styles.tip} maxFontSizeMultiplier={M}>Try the Compact template to fit your resume in fewer pages.</Text> : null}
      <MissingBlock block={block?.report} action={block?.action} resume={resume} navigation={navigation} onClose={() => setBlock(null)} onContinue={() => job.run(block?.action === 'share' ? 'share' : 'save')} />

      <View style={styles.viewerWrap}>{viewer}</View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.edits} style={styles.editsBar}>
        <Text style={styles.editsLabel} maxFontSizeMultiplier={M}>edit</Text>
        {v2 && coachEnabled && !guestMode && !String(resume._id).startsWith('guest_') && (
          <TouchableOpacity onPress={() => navigation.navigate('ResumeCoachChat', { resumeId: resume._id, review: true })} style={[styles.chip, styles.chatChip]} accessibilityRole="button" accessibilityLabel="build by chatting">
            <Ionicons name="chatbubble-outline" size={16} color={T.ink} />
            <Text style={[styles.chipText, styles.chatChipText]} maxFontSizeMultiplier={M}>Build by chatting</Text>
          </TouchableOpacity>
        )}
        {EDIT_TARGETS.map((t) => (
          <TouchableOpacity key={t.label} onPress={() => goEdit(t)} style={styles.chip} accessibilityRole="button" accessibilityLabel={t.label === 'missing' ? 'see what is missing' : `edit ${t.label}`}>
            <Text style={styles.chipText} maxFontSizeMultiplier={M}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.actions}>
        <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={handleSave} disabled={busy} accessibilityRole="button" accessibilityLabel={saveLabel} accessibilityState={{ busy, disabled: busy }}>
          {busy ? <LoadingRing color={T.ink} /> : <Ionicons name="download-outline" size={18} color={T.ink} />}
          <Text style={styles.btnPrimaryText} maxFontSizeMultiplier={M}>{saveLabel}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={handleShare} disabled={busy} accessibilityRole="button" accessibilityLabel="Share" accessibilityState={{ busy, disabled: busy }}>
          <Ionicons name="share-social-outline" size={18} color={T.ink} />
          <Text style={styles.btnGhostText} maxFontSizeMultiplier={M}>Share</Text>
        </TouchableOpacity>
      </View>
      {Platform.OS === 'ios' && !canSaveToFilesDialog() ? (
        <Text style={styles.hint} maxFontSizeMultiplier={M}>Save to Files opens the share list: pick &quot;Save to Files&quot;.</Text>
      ) : null}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: T.paper },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: T.paper },
  stateIcon: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: T.yellowSoft },
  retry: { marginTop: 14, paddingHorizontal: 18, backgroundColor: T.yellow },
  centerText: { color: T.ink, marginTop: 10, fontSize: 14, fontFamily: F.body, textAlign: 'center' },
  meta: { flexDirection: 'row', alignItems: 'stretch', gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  metric: { flex: 1, minWidth: 0, paddingHorizontal: 7 },
  fileMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5, paddingHorizontal: 14, marginBottom: 7 },
  metaText: { color: T.ink, fontFamily: F.bodyBold, fontSize: 12, marginStart: 'auto' },
  metaSub: { color: T.textMuted, fontFamily: F.body, fontSize: 12 },
  tip: { color: T.textMuted, fontFamily: F.body, fontSize: 12, paddingHorizontal: 16, paddingBottom: 6 },
  viewerWrap: { flex: 1, marginHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.sand, overflow: 'hidden' },
  viewer: { flex: 1, backgroundColor: T.sand },
  editsBar: { flexGrow: 0, marginTop: 8, borderTopWidth: 1, borderTopColor: T.line },
  edits: { alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  editsLabel: { color: T.textMuted, fontFamily: F.bodySemi, fontSize: 12, marginRight: 2 },
  chip: { borderWidth: 1, borderColor: T.line, borderRadius: 999, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center', backgroundColor: T.card },
  chatChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: T.yellow, borderColor: T.yellow, minHeight: 44 },
  chatChipText: { color: T.ink, fontFamily: F.bodyBold },
  chipText: { color: T.ink, fontFamily: F.bodySemi, fontSize: 13 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, backgroundColor: T.card, borderTopWidth: 1, borderTopColor: T.line },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, minHeight: 48, paddingHorizontal: 8 },
  btnPrimary: { flex: 1.4, backgroundColor: T.yellow },
  btnPrimaryText: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
  btnGhost: { flex: 1, borderWidth: 1, borderColor: T.line },
  btnGhostText: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
  hint: { color: T.textMuted, fontFamily: F.body, fontSize: 11.5, textAlign: 'center', paddingBottom: 8, paddingHorizontal: 16 },
});

export default ResumeViewScreen;
