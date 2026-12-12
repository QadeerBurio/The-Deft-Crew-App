// ResumeStudio.js: AI Resume Studio (FLAG_RESUME_STUDIO_V2). Tailor one of your resumes for a TDC job or
// a pasted job description, review every change, approve a version, send it with your application.
//   A start: pick a resume and a job (a parsed upload is checked and confirmed first)
//   B tailoring: the request runs on the server; this screen polls it
//   C review (by section, "accept all" / accept or undo a section, the new words highlighted, match % and the
//     job's keywords covered before → after, about how many pages): each change with the reason and the resume facts behind it; "not in your resume" changes
//     need "this is true", blocked ones can only be rejected; the coaching panel says what matches, what's
//     missing and what we can't tell (no hiring predictions); the match estimate before → after tailoring
//   D preview: the ATS Classic PDF, marked DRAFT
//   E approve: two confirmations; the approved version never changes afterwards
//   F send: attach the version to your application for that job (the employer sees exactly this one)
//   G versions: your approved versions, export as PDF, delete one you never sent
// Route params: { jobId, jobTitle } from a job's details, { view: "versions" }, or nothing.
import LoadingRing from "../../ui/LoadingRing";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, TextInput, Switch, Alert, StyleSheet, Modal } from "react-native";
import { WebView } from "react-native-webview";
import { TEMPLATES, renderResumeHTML } from "../../services/templateService";
import { makeResumePdf, saveResumePdf } from "../../utils/resumeFiles";
// the focused field scrolls above the keyboard (KeyboardProvider is at the app root)
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenHeader } from "../../ui";
import useAction from "../../hooks/useAction";
import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import resumeApi from "../../api/resumeApi";
import { studioEnabled, studioApi, newKey, waitForTailoring, saveDecisions, flushPending, rememberDraft, lastDraft, openPdf } from "../../api/resumeStudioApi";

const M = MAX_FONT_SCALE;
const fieldLabel = (p) => {
  if (p === "personalInfo.title") return "headline";
  if (p === "order.workExperience") return "order of your experience";
  if (p === "order.education") return "order of your education";
  if (p === "order.sections") return "order of the sections";
  let c = /^condense\.(workExperience|projects)\[(\d+)\]$/.exec(p);
  if (c) return `${c[1] === "projects" ? "project" : "experience"} ${+c[2] + 1} · one line`;
  if (p === "professionalSummary.summary") return "summary";
  if (p === "order.skills") return "order of your skills";
  if (p === "order.projects") return "order of your projects";
  let m = /^workExperience\[(\d+)\]\.achievements\[(\d+)\]$/.exec(p);
  if (m) return `experience ${+m[1] + 1} · point ${+m[2] + 1}`;
  m = /^order\.workExperience\[(\d+)\]\.achievements$/.exec(p);
  if (m) return `experience ${+m[1] + 1} · order of points`;
  m = /^(workExperience|projects|education)\[(\d+)\]\.description$/.exec(p);
  if (m) return `${{ workExperience: "experience", projects: "project", education: "education" }[m[1]]} ${+m[2] + 1}`;
  return p;
};
const FLAG_TEXT = {
  new_number: "a number that isn't in your resume", new_date: "a date that isn't in your resume", new_skill: "a skill that isn't in your resume",
  new_name: "a name that isn't in your resume", new_link: "a link that isn't in your resume", new_email: "an e-mail that isn't in your resume",
  new_claim: "a claim your resume doesn't make", much_longer: "much longer than your original", no_evidence: "no fact from your resume backs it",
  claims_job_title: "it says you already have this job", not_shorter: "not shorter than the original", first_person: "uses 'I' or 'my'",
  original_mismatch: "your resume changed since", not_a_reorder: "it would add or drop items", unknown_field: "a field that can't be tailored", empties_field: "it would empty the field",
};
// the review is grouped by section (old drafts without "section" get it from the path)
const SECTIONS = [["headline", "headline"], ["summary", "summary"], ["experience", "experience"], ["projects", "projects"], ["education", "education"], ["skills", "skills"], ["layout", "order of sections"], ["other", "other"]];
export const sectionOfPath = (p) => (p === "personalInfo.title" ? "headline" : p === "professionalSummary.summary" ? "summary" : p === "order.sections" ? "layout"
  : (/^(?:order\.|condense\.)?(workExperience|projects|education|skills)/.exec(p) || [])[1]?.replace("workExperience", "experience") || "other");
export const groupBySection = (list = []) => SECTIONS.map(([k, label]) => [k, label, list.filter((s) => (s.section || sectionOfPath(s.fieldPath)) === k)]).filter(([, , l]) => l.length);
// a tailored version as a resume for the five app templates (preview / download in the chosen look)
export const asResume = (content, template) => ({ ...(content || {}), template });
const APP_TEMPLATES = TEMPLATES.map((x) => x.id);
const flagsText = (flags = []) => flags.map((f) => `${FLAG_TEXT[f.flag] || f.flag}${f.values?.length ? `: ${f.values.join(", ")}` : ""}`).join("; ");
const STATUS = {
  ok: { label: "from your resume", tone: T.successBg },
  needs_user_confirmation: { label: "not in your resume", tone: T.yellowSoft },
  blocked: { label: "can't be used", tone: T.dangerBg },
};
const orderText = (s, draft) => {
  try {
    const list = s.fieldPath === "order.skills" ? draft.facts.filter((f) => f.type === "skill").map((f) => f.value) : null; // skill facts keep the resume's order
    const order = JSON.parse(s.proposed);
    return list ? order.map((i) => list[i]).join(", ") : `new order: ${order.map((i) => i + 1).join(", ")}`;
  } catch { return s.proposed; }
};

// before exporting: if the server can't put Urdu in the PDF right now, say so and let the student choose
const urduWarning = (pdf) => (pdf?.urdu === "not_included" ? pdf.message || "Urdu text can't be included in this PDF right now." : null);
function confirmExport(pdf, go) {
  const w = urduWarning(pdf);
  if (!w) return go();
  Alert.alert("urdu won't be in this pdf", w, [{ text: "not now", style: "cancel" }, { text: "export without urdu", onPress: go }]);
}

export default function ResumeStudio({ route, navigation }) {
  const params = route?.params || {};
  const insets = useSafeAreaInsets();
  const [enabled, setEnabled] = useState(null);
  const [step, setStep] = useState(params.view === "versions" ? "versions" : "start");
  const [busy, setBusy] = useState(false);
  // PDFs: one at a time (one share sheet); deletes: one at a time
  const pdfAction = useAction(async (_c, task) => task(), { errorTitle: "no pdf", fallback: "couldn't get the pdf, try again" });
  const removeAction = useAction(async (_c, task) => task(), { errorTitle: "not deleted", fallback: "please try again." });
  const [message, setMessage] = useState("");
  const [canRetry, setCanRetry] = useState(false); // a failed tailoring: "try again"
  const [haveSkill, setHaveSkill] = useState({}); // skill → { on, proof }
  // A
  const [resumes, setResumes] = useState([]);
  const [resumeId, setResumeId] = useState(null);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteCompany, setPasteCompany] = useState("");
  const [templateId, setTemplateId] = useState("modern_ats"); // the look of the version (preview, pdf, share)
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [source, setSource] = useState(null); // unverified upload to check
  const tapKey = useRef(newKey());
  // B / C
  const [progress, setProgress] = useState("");
  const [draft, setDraft] = useState(null);
  const [editing, setEditing] = useState(null); // { suggestionId, text, confirmTrue }
  const [trueFor, setTrueFor] = useState({}); // suggestionId -> "this is true" switch
  const [queued, setQueued] = useState(false);
  const cancelled = useRef({ cancelled: false });
  // E / F / G
  const [confirmAccurate, setConfirmAccurate] = useState(false);
  const [confirmReviewed, setConfirmReviewed] = useState(false);
  const [label, setLabel] = useState("");
  const [version, setVersion] = useState(null);
  const [application, setApplication] = useState(undefined); // undefined: not looked up, null: none
  const [attached, setAttached] = useState(null);
  const [versions, setVersions] = useState(null);

  const jobId = params.jobId || null;
  const jobTitle = params.jobTitle || "";

  const loadVersions = useCallback(() => {
    setVersions(null);
    setMessage("");
    return studioApi.versions().then(setVersions).catch((e) => {
      setVersions([]);
      setMessage(e?.message || "Couldn't load your versions. Try again.");
    });
  }, []);
  const showDraft = (d) => {
    setDraft(d);
    setLabel(d.defaultLabel || (d.target?.title ? `${d.target.title}` : ""));
    setStep(d.status === "approved" ? "approved" : "review");
  };

  useEffect(() => {
    let live = true;
    (async () => {
      const on = await studioEnabled();
      if (!live) return;
      setEnabled(on);
      if (!on) return;
      if (params.view === "versions") return loadVersions();
      const r = await resumeApi.getResumes(true).catch(() => null);
      const list = Array.isArray(r?.data) ? r.data : [];
      if (!live) return;
      setResumes(list);
      setResumeId(params.resumeId || list.find((x) => x.isPrimary)?._id || list[0]?._id || null);
      if (!params.jobId && !params.fresh) {
        // reopen the draft the student was working on (decisions kept offline are sent first)
        const id = await lastDraft();
        if (id && live) {
          try {
            const { draft: d, dropped } = await flushPending(id);
            if (d && d.status === "open" && live) { showDraft(d); if (dropped) setMessage("this draft changed on another device; we reloaded it."); }
          } catch {}
        }
      }
    })();
    return () => { live = false; cancelled.current.cancelled = true; };
  }, []);

  // ---------- A + B ----------
  const startTailoring = async () => {
    if (!resumeId) return Alert.alert("choose a resume", "pick the resume to tailor first.");
    if (!jobId && pasteText.trim().length < 80) return Alert.alert("paste the job description", "paste the full job description (at least a few sentences).");
    setBusy(true); setMessage(""); setCanRetry(false);
    try {
      const body = jobId ? { resumeId, jobId } : { resumeId, jobTitle: pasteTitle.trim(), jobCompany: pasteCompany.trim(), jobDescription: pasteText };
      const job = await studioApi.startTailoring(body, tapKey.current);
      setStep("working"); setProgress("queued");
      cancelled.current = { cancelled: false };
      const done = await waitForTailoring(job.id, { onTick: setProgress, signal: cancelled.current });
      if (!done) return;
      tapKey.current = newKey();
      if (done.status !== "succeeded") {
        setStep("start");
        // nothing was saved (the server never keeps a half-made draft): say why, offer "try again"
        setMessage(done.errorMessage || (done.errorCode === "TIMED_OUT" || done.errorCode === "AI_TIMEOUT" ? "tailoring took too long. nothing was saved. please try again." : "tailoring didn't work this time. nothing was saved. please try again."));
        setCanRetry(done.retryable !== false);
        return;
      }
      const d = await studioApi.draft(done.draftId);
      rememberDraft(d.id);
      showDraft(d);
    } catch (e) {
      if (e.code === "SOURCE_UNVERIFIED") {
        const s = await studioApi.source(resumeId).catch(() => null);
        setSource(s); setStep("verify");
      } else {
        setStep("start");
        setMessage(e.code === "RATE_LIMITED" || e.code === "TOO_MANY_RUNNING" ? e.message : e.message || "something went wrong, try again");
      }
    } finally { setBusy(false); }
  };
  const confirmSource = async () => {
    setBusy(true);
    try {
      await studioApi.confirmSource(source.resumeId, source.revisionHash);
      setSource(null); setStep("start");
      await startTailoring();
    } catch (e) { Alert.alert("not confirmed", e.message); } finally { setBusy(false); }
  };

  // "I have this" + a proof line: the skill goes into this version and the % recalculates
  const confirmSkill = async (skill, proof, remove = false) => {
    setBusy(true);
    try {
      const d = await studioApi.confirmSkill(draft.id, remove ? { revision: draft.revision, skill, remove: true } : { revision: draft.revision, skill, proof, confirmTrue: true });
      setDraft(d);
      setHaveSkill((h) => ({ ...h, [skill]: { on: false, proof: "" } }));
    } catch (e) {
      if (e.code === "STALE_REVISION") { setDraft(await studioApi.draft(draft.id)); setMessage("this draft changed on another device; we reloaded it."); }
      else Alert.alert("not added", e.message);
    } finally { setBusy(false); }
  };

  // ---------- C ----------
  // "accept all" / accept or undo one section: one request; a "not in your resume" change still needs its own "this is true"
  const decideBulk = async (section, decision) => {
    setBusy(true);
    try {
      setDraft(await studioApi.decideBulk(draft.id, draft.revision, { ...(section ? { section } : {}), decision }));
      setQueued(false);
    } catch (e) {
      if (e.code === "STALE_REVISION") { setDraft(await studioApi.draft(draft.id)); setMessage("this draft changed on another device; we reloaded it."); }
      else Alert.alert(e.offline ? "you're offline" : "not saved", e.offline ? "accepting a whole section needs a connection. you can still decide changes one by one." : e.message);
    } finally { setBusy(false); }
  };
  // the version in the chosen app template: saved on the phone (Downloads / Files)
  const saveInTemplate = async (content, tpl, name) => {
    const file = await makeResumePdf(asResume(content, tpl));
    const r = await saveResumePdf({ ...file, name: `${String(name || file.name.replace(/\.pdf$/i, "")).replace(/[\\/:*?"<>|]+/g, "").trim() || "resume"}.pdf` });
    if (r.status === "saved") Alert.alert(r.message, name || file.name);
    else if (r.status === "denied") Alert.alert("not saved", r.message);
  };

  const decide = async (s, decision, extra = {}) => {
    setBusy(true);
    try {
      const r = await saveDecisions(draft.id, draft.revision, [{ suggestionId: s.suggestionId, decision, ...extra }]);
      if (r.queued) {
        setQueued(true);
        setDraft((d) => ({ ...d, suggestions: d.suggestions.map((x) => (x.suggestionId === s.suggestionId ? { ...x, decision, editedText: extra.editedText || "", confirmedTrue: !!extra.confirmTrue } : x)), unresolved: d.suggestions.filter((x) => x.suggestionId !== s.suggestionId && x.decision === "pending").length }));
      } else {
        setQueued(false);
        setDraft(r.draft);
        if (r.conflict) Alert.alert("reloaded", "this draft changed on another device. check it and try again.");
      }
      setEditing(null);
    } catch (e) {
      Alert.alert(e.code === "CONFIRMATION_REQUIRED" ? "is this true?" : "not saved", e.riskFlags?.length ? `${e.message}\n\n${flagsText(e.riskFlags)}` : e.message);
    } finally { setBusy(false); }
  };

  // ---------- E ----------
  const approve = async () => {
    setBusy(true); setMessage("");
    try {
      const r = await studioApi.approve(draft.id, { revision: draft.revision, confirmAccurate, confirmReviewed, label: label.trim(), templateId });
      setVersion(r.version);
      rememberDraft("");
      setStep("approved");
      if (r.version.target?.kind === "tdc_job") findApplication(r.version.target.jobId);
    } catch (e) {
      if (e.code === "SOURCE_CHANGED") setMessage("your resume changed after this draft was made. start a new tailoring to use the latest version.");
      else if (e.code === "STALE_REVISION") { setDraft(await studioApi.draft(draft.id)); setMessage("this draft changed on another device; we reloaded it."); setStep("review"); }
      else setMessage(e.message);
    } finally { setBusy(false); }
  };

  // ---------- F ----------
  const findApplication = async (forJob) => {
    const list = await resumeApi.getMyApplications().catch(() => []);
    const a = (Array.isArray(list) ? list : []).find((x) => String(x.jobId?._id || x.jobId) === String(forJob));
    setApplication(a || null);
    if (a) studioApi.applicationResume(a._id).then(setAttached).catch(() => setAttached(null));
  };
  const attach = async () => {
    setBusy(true);
    try {
      setAttached(await studioApi.attachVersion(application._id, version.id));
    } catch (e) { Alert.alert("not sent", e.message); } finally { setBusy(false); }
  };

  const frame = (children) => (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="resume studio" showBack onBack={() => navigation?.goBack?.()} />
      {children}
    </View>
  );
  if (enabled === null) return frame(<View style={styles.center}><LoadingRing accessibilityLabel="loading" /></View>);
  if (!enabled) return frame(<View style={styles.center}><Text style={styles.muted} maxFontSizeMultiplier={M}>resume studio isn&apos;t available for your account yet.</Text></View>);

  return frame(
    <KeyboardAwareScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: 24 + insets.bottom }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
      <View style={styles.tabs} accessibilityRole="tablist">
        <Tab label="tailor" on={step !== "versions"} onPress={() => setStep(draft ? (draft.status === "approved" ? "approved" : "review") : "start")} />
        <Tab label="my versions" on={step === "versions"} onPress={() => { setStep("versions"); loadVersions(); }} />
      </View>
      {!!message && <Text style={styles.notice} accessibilityLiveRegion="polite" accessibilityRole="alert" maxFontSizeMultiplier={M}>{message}</Text>}
      {canRetry && step === "start" && <View style={styles.actions}><Button primary label="try tailoring again" text="try again" disabled={busy} onPress={startTailoring} /></View>}

      {step === "start" && (
        <View>
          <View style={styles.hero}>
            <View style={styles.heroIcon}><Ionicons name="briefcase-outline" size={21} color={T.ink} /></View>
            <View style={styles.heroCopy}>
              <Text style={styles.heroTitle} accessibilityRole="header" maxFontSizeMultiplier={M}>{jobId ? `Tailor for ${jobTitle || "this job"}` : "Tailor for a job"}</Text>
              <Text style={styles.muted} maxFontSizeMultiplier={M}>Choose a resume and a role, then review the suggested changes before approving a version.</Text>
            </View>
          </View>
          <View style={styles.card}>
            <Text style={styles.panelTitle} maxFontSizeMultiplier={M}>Choose a resume</Text>
            {resumes.length === 0 && <Text style={styles.muted} maxFontSizeMultiplier={M}>build or upload a resume first.</Text>}
            {resumes.map((r) => (
              <TouchableOpacity key={r._id} style={[styles.option, resumeId === r._id && styles.optionOn]} onPress={() => setResumeId(r._id)} accessibilityRole="radio" accessibilityState={{ checked: resumeId === r._id }} accessibilityLabel={`resume ${r.title || r.professionalSummary?.title || "untitled"}`}>
                <Ionicons name={resumeId === r._id ? "radio-button-on" : "radio-button-off"} size={20} color={T.ink} />
                <Text style={styles.body} maxFontSizeMultiplier={M}>{r.title || r.professionalSummary?.title || "untitled resume"}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {!jobId && (
            <View style={styles.card}>
              <Text style={styles.panelTitle} maxFontSizeMultiplier={M}>Job details</Text>
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={M}>Job title</Text>
              <TextInput style={styles.inputLine} value={pasteTitle} onChangeText={setPasteTitle} placeholder="e.g. Marketing intern" placeholderTextColor={T.textFaint} accessibilityLabel="job title" maxFontSizeMultiplier={M} />
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={M}>Company (optional)</Text>
              <TextInput style={styles.inputLine} value={pasteCompany} onChangeText={setPasteCompany} placeholder="e.g. Acme" placeholderTextColor={T.textFaint} accessibilityLabel="company" maxFontSizeMultiplier={M} />
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={M}>Job description</Text>
              <TextInput style={styles.input} value={pasteText} onChangeText={setPasteText} multiline placeholder="Paste the responsibilities and requirements" placeholderTextColor={T.textFaint} accessibilityLabel="job description" maxFontSizeMultiplier={M} />
            </View>
          )}
          <View style={styles.actions}><Button primary label="tailor my resume" disabled={busy || !resumeId} onPress={startTailoring} /></View>
        </View>
      )}

      {step === "verify" && source && (
        <View>
          <Text style={styles.h1} accessibilityRole="header" maxFontSizeMultiplier={M}>check your details first</Text>
          <Text style={styles.muted} maxFontSizeMultiplier={M}>this resume was read from an uploaded file. check that everything below is right; fix anything wrong in the resume builder before you continue.</Text>
          <View style={styles.box}>
            {source.facts.map((f) => <Text key={f.factId} style={styles.body} maxFontSizeMultiplier={M}>• {f.value}</Text>)}
          </View>
          <View style={styles.actions}>
            <Button primary label="these details are correct" disabled={busy} onPress={confirmSource} />
            <Button label="edit my resume" onPress={() => navigation?.navigate?.("ResumeBuilder", { resumeId: source.resumeId })} />
          </View>
        </View>
      )}

      {step === "working" && (
        <View style={styles.center} accessibilityLiveRegion="polite">
          <LoadingRing />
          <Text style={styles.body} maxFontSizeMultiplier={M}>{progress === "running" ? "tailoring your resume…" : "starting…"}</Text>
          <Text style={styles.muted} maxFontSizeMultiplier={M}>you can leave this screen; your draft will be waiting.</Text>
          <Button label="cancel" onPress={() => { cancelled.current.cancelled = true; setStep("start"); }} />
        </View>
      )}

      {step === "review" && draft && (
        <View>
          <Text style={styles.h1} accessibilityRole="header" maxFontSizeMultiplier={M}>review the changes</Text>
          <Text style={styles.muted} maxFontSizeMultiplier={M}>{draft.target?.title ? `for ${draft.target.title} · ` : ""}{draft.unresolved ? `${draft.unresolved} left to review` : "all reviewed"}</Text>
          {queued && <Text style={styles.notice} accessibilityLiveRegion="polite" maxFontSizeMultiplier={M}>saved on your phone; it syncs when you&apos;re back online.</Text>}
          {draft.warnings?.map((w, i) => <Text key={i} style={styles.notice} maxFontSizeMultiplier={M}>{w}</Text>)}

          <Scores draft={draft} />
          <AddedSkills draft={draft} />
          <MissingSkills draft={draft} state={haveSkill} setState={setHaveSkill} busy={busy} onConfirm={confirmSkill} />
          <WhatChanged draft={draft} />
          <Coaching draft={draft} />
          {draft.suggestions.some((s) => s.decision === "pending" && s.status === "ok") && (
            <View style={styles.actions}>
              <Button primary label="accept all checked changes" text="accept all" disabled={busy || queued} onPress={() => decideBulk(null, "accepted")} />
            </View>
          )}

          {draft.suggestions.length === 0 && (
            <Text style={styles.body} maxFontSizeMultiplier={M}>{draft.aiSuggestions === "insufficient_information" ? "no ai suggestions right now: insufficient information. your resume stays as you wrote it; you can still approve it in the ats layout." : "no changes suggested: your resume already fits this job well."}</Text>
          )}
          {groupBySection(draft.suggestions).map(([sec, secLabel, list]) => (
            <View key={`sec-${sec}`} testID={`section-${sec}`}>
              <View style={styles.sectionBar}>
                <Text style={styles.h2} maxFontSizeMultiplier={M}>{secLabel}</Text>
                <View style={styles.row}>
                  <Button label={`accept ${secLabel} section`} text="accept section" disabled={busy || queued || !list.some((s) => s.status === "ok" && s.decision !== "accepted")} onPress={() => decideBulk(sec, "accepted")} />
                  <Button label={`undo ${secLabel} section`} text="undo" disabled={busy || queued || !list.some((s) => s.decision !== "rejected")} onPress={() => decideBulk(sec, "rejected")} />
                </View>
              </View>
          {list.map((s) => {
            const st = STATUS[s.status];
            const isEditing = editing?.suggestionId === s.suggestionId;
            const evidence = (s.sourceFactIds || []).map((id) => draft.facts.find((f) => f.factId === id)?.value).filter(Boolean);
            return (
              <View key={s.suggestionId} style={styles.card} accessible={false}>
                <View style={styles.row}>
                  <Text style={styles.title} maxFontSizeMultiplier={M}>{fieldLabel(s.fieldPath)}</Text>
                  <View style={[styles.pill, { backgroundColor: st.tone }]}><Text style={styles.pillText} maxFontSizeMultiplier={M}>{st.label}</Text></View>
                </View>
                {s.kind === "reword" ? (
                  <View>
                    <Text style={styles.label} maxFontSizeMultiplier={M}>now</Text>
                    <Text style={styles.body} maxFontSizeMultiplier={M}>{s.original}</Text>
                    <Text style={styles.label} maxFontSizeMultiplier={M}>suggested</Text>
                    <Highlighted before={s.original} after={s.decision === "edited" ? s.editedText : s.proposed} />
                  </View>
                ) : s.kind === "condense" ? (
                  <View>
                    <Text style={styles.label} maxFontSizeMultiplier={M}>now</Text>
                    <Text style={styles.body} maxFontSizeMultiplier={M}>{s.original}</Text>
                    <Text style={styles.label} maxFontSizeMultiplier={M}>as one line (less relevant for this job; kept, shorter)</Text>
                    <Text style={styles.body} maxFontSizeMultiplier={M}>{s.decision === "edited" ? s.editedText : s.proposed}</Text>
                  </View>
                ) : (
                  <Text style={styles.body} maxFontSizeMultiplier={M}>{orderText(s, draft)}</Text>
                )}
                {!!s.reason && <Text style={styles.muted} maxFontSizeMultiplier={M}>why: {s.reason}</Text>}
                {evidence.length > 0 && <Text style={styles.muted} maxFontSizeMultiplier={M}>from your resume: {evidence.join(" · ")}</Text>}
                {s.status !== "ok" && <Text style={styles.warn} maxFontSizeMultiplier={M}>{s.status === "blocked" ? "can't be used: " : "check: "}{flagsText(s.riskFlags)}</Text>}

                {isEditing ? (
                  <View>
                    <TextInput style={styles.input} multiline value={editing.text} onChangeText={(text) => setEditing({ ...editing, text })} accessibilityLabel={`edit ${fieldLabel(s.fieldPath)}`} maxFontSizeMultiplier={M} />
                    <TrueSwitch value={!!editing.confirmTrue} onChange={(v) => setEditing({ ...editing, confirmTrue: v })} label="my edit is true" />
                    <View style={styles.actions}>
                      <Button primary label="save edit" disabled={busy} onPress={() => decide(s, "edited", { editedText: editing.text, confirmTrue: !!editing.confirmTrue })} />
                      <Button label="cancel edit" onPress={() => setEditing(null)} />
                    </View>
                  </View>
                ) : (
                  <View>
                    {s.status === "needs_user_confirmation" && s.decision === "pending" && (
                      <TrueSwitch value={!!trueFor[s.suggestionId]} onChange={(v) => setTrueFor({ ...trueFor, [s.suggestionId]: v })} label={`this is true: ${fieldLabel(s.fieldPath)}`} />
                    )}
                    <Text style={styles.decision} maxFontSizeMultiplier={M}>{s.decision === "pending" ? "" : `you ${s.decision === "edited" ? "edited it" : s.decision === "accepted" ? "accepted it" : "kept your original"}`}</Text>
                    <View style={styles.actions}>
                      {s.status !== "blocked" && (
                        <Button primary label={`accept ${fieldLabel(s.fieldPath)}`} text="accept" disabled={busy || (s.status === "needs_user_confirmation" && !trueFor[s.suggestionId])}
                          onPress={() => decide(s, "accepted", s.status === "needs_user_confirmation" ? { confirmTrue: true } : {})} />
                      )}
                      <Button label={`reject ${fieldLabel(s.fieldPath)}`} text={s.status === "blocked" ? "keep my original" : "reject"} disabled={busy} onPress={() => decide(s, "rejected")} />
                      {s.kind !== "reorder" && s.status !== "blocked" && <Button label={`edit ${fieldLabel(s.fieldPath)}`} text="edit" disabled={busy} onPress={() => setEditing({ suggestionId: s.suggestionId, text: s.decision === "edited" ? s.editedText : s.proposed, confirmTrue: false })} />}
                    </View>
                  </View>
                )}
              </View>
            );
          })}
            </View>
          ))}
          {urduWarning(draft.pdf) && <Text style={styles.warn} accessibilityRole="alert" maxFontSizeMultiplier={M}>{urduWarning(draft.pdf)}</Text>}
          <View style={styles.actions}>
            <Button label="preview pdf" disabled={busy || pdfAction.running} onPress={() => confirmExport(draft.pdf, () => pdfAction.run(() => openPdf(`drafts/${draft.id}/preview.pdf`, `DRAFT ${draft.target?.title || "resume"}`)))} />
            <Button primary label="continue to approve" disabled={busy || draft.unresolved > 0 || queued} onPress={() => setStep("approve")} />
          </View>
          {draft.unresolved > 0 && <Text style={styles.muted} maxFontSizeMultiplier={M}>accept or reject every change to continue.</Text>}
          <View style={styles.actions}>
            <Button label="discard this draft" disabled={removeAction.running} onPress={() => Alert.alert("discard this draft?", "your resume stays as it is.", [{ text: "no" }, { text: "yes", onPress: () => removeAction.run(() => studioApi.deleteDraft(draft.id).then(() => { rememberDraft(""); setDraft(null); setStep("start"); })) }])} />
          </View>
        </View>
      )}

      {step === "approve" && draft && (
        <View>
          <Text style={styles.h1} accessibilityRole="header" maxFontSizeMultiplier={M}>approve this version</Text>
          <Text style={styles.muted} maxFontSizeMultiplier={M}>once approved it never changes. employers you send it to see exactly this version.</Text>
          {urduWarning(draft.pdf) && <Text style={styles.warn} accessibilityRole="alert" maxFontSizeMultiplier={M}>{urduWarning(draft.pdf)}</Text>}
          <Button label="preview pdf" disabled={busy || pdfAction.running} onPress={() => confirmExport(draft.pdf, () => pdfAction.run(() => openPdf(`drafts/${draft.id}/preview.pdf`, `DRAFT ${draft.target?.title || "resume"}`)))} />
          <Text style={styles.h2} maxFontSizeMultiplier={M}>template</Text>
          <View style={styles.actions} accessibilityRole="radiogroup">
            {TEMPLATES.map((x) => (
              <TouchableOpacity key={x.id} onPress={() => setTemplateId(x.id)} style={[styles.chip, templateId === x.id && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ checked: templateId === x.id }} accessibilityLabel={`template ${x.name}`}>
                <Text style={[styles.chipText, templateId === x.id && styles.chipTextOn]} maxFontSizeMultiplier={M}>{x.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Button label="preview in this template" onPress={() => setPreviewOpen(true)} />
          <Modal visible={previewOpen} animationType="slide" onRequestClose={() => setPreviewOpen(false)}>
            <View style={[styles.screen, { paddingTop: insets.top }]}>
              <View style={styles.sectionBar}>
                <Text style={styles.h2} maxFontSizeMultiplier={M}>{(TEMPLATES.find((x) => x.id === templateId) || {}).name} · A4</Text>
                <Button label="close preview" text="close" onPress={() => setPreviewOpen(false)} />
              </View>
              <WebView testID="studio-template-preview" originWhitelist={["*"]} source={{ html: renderResumeHTML(asResume(draft.content, templateId), templateId) }} style={{ flex: 1 }} scalesPageToFit setBuiltInZoomControls setDisplayZoomControls={false} />
            </View>
          </Modal>
          <Text style={styles.h2} maxFontSizeMultiplier={M}>name</Text>
          <TextInput style={styles.inputLine} value={label} onChangeText={setLabel} placeholder="e.g. Ayesha Khan – HR Intern (Engro)" placeholderTextColor={T.textFaint} accessibilityLabel="version name" maxFontSizeMultiplier={M} />
          <TrueSwitch value={confirmAccurate} onChange={setConfirmAccurate} label="everything in this resume is true" />
          <TrueSwitch value={confirmReviewed} onChange={setConfirmReviewed} label="i reviewed every change" />
          <View style={styles.actions}>
            <Button label="back to the changes" onPress={() => setStep("review")} />
            <Button primary label="approve" disabled={busy || !confirmAccurate || !confirmReviewed} onPress={approve} />
          </View>
        </View>
      )}

      {step === "approved" && (
        <View>
          <Text style={styles.h1} accessibilityRole="header" maxFontSizeMultiplier={M}>approved</Text>
          {version && <Text style={styles.body} maxFontSizeMultiplier={M}>{version.label}</Text>}
          {version && urduWarning(draft?.pdf) && <Text style={styles.warn} accessibilityRole="alert" maxFontSizeMultiplier={M}>{urduWarning(draft.pdf)}</Text>}
          {version && <Button label="download pdf" disabled={pdfAction.running} onPress={() => (APP_TEMPLATES.includes(version.templateId) && draft?.content
            ? pdfAction.run(() => saveInTemplate(draft.content, version.templateId, version.label))
            : confirmExport(draft?.pdf, () => pdfAction.run(() => openPdf(`versions/${version.id}/export.pdf`, version.label || "resume"))))} />}
          {version?.target?.kind === "tdc_job" && application === null && (
            <View style={styles.box}>
              <Text style={styles.body} maxFontSizeMultiplier={M}>you haven&apos;t applied for this job yet. apply, then send this version with your application.</Text>
              <Button primary label="apply for this job" onPress={() => navigation?.navigate?.("Career", { openJobId: version.target.jobId })} />
            </View>
          )}
          {version?.target?.kind === "tdc_job" && application && !attached && (
            <View style={styles.box}>
              <Text style={styles.body} maxFontSizeMultiplier={M}>send this version with your application? the employer sees exactly this version.</Text>
              <Button primary label="send with my application" disabled={busy} onPress={attach} />
            </View>
          )}
          {attached && (
            <View style={styles.box} accessibilityLiveRegion="polite">
              <Text style={styles.title} maxFontSizeMultiplier={M}>{attached.versionId === version?.id ? "sent with your application" : "another version was already sent with this application"}</Text>
              <Text style={styles.muted} maxFontSizeMultiplier={M}>{attached.label} · snapshot {String(attached.contentHash || "").slice(0, 8)} · {new Date(attached.attachedAt).toLocaleDateString()}</Text>
              <Text style={styles.muted} maxFontSizeMultiplier={M}>it&apos;s kept for 2 years with your application. follow it on your application timeline.</Text>
            </View>
          )}
          {version?.target?.kind === "pasted" && <Text style={styles.muted} maxFontSizeMultiplier={M}>tailored for a pasted job: download the pdf to apply there.</Text>}
          <View style={styles.actions}><Button label="tailor another" onPress={() => { setDraft(null); setVersion(null); setApplication(undefined); setAttached(null); setConfirmAccurate(false); setConfirmReviewed(false); setStep("start"); }} /></View>
        </View>
      )}

      {step === "versions" && (
        <View>
          <View style={styles.hero}>
            <View style={styles.heroIcon}><Ionicons name="layers-outline" size={21} color={T.ink} /></View>
            <View style={styles.heroCopy}>
              <Text style={styles.heroTitle} accessibilityRole="header" maxFontSizeMultiplier={M}>My versions</Text>
              <Text style={styles.muted} maxFontSizeMultiplier={M}>Find your approved resumes and download a PDF for the role you tailored it for.</Text>
            </View>
          </View>
          {versions === null && <View style={styles.card}><LoadingRing accessibilityLabel="loading" /></View>}
          {versions?.length === 0 && !message && (
            <View style={styles.emptyVersions}>
              <Ionicons name="folder-open-outline" size={27} color={T.textMuted} />
              <Text style={styles.panelTitle} maxFontSizeMultiplier={M}>No approved versions yet</Text>
              <Text style={[styles.muted, styles.emptyCopy]} maxFontSizeMultiplier={M}>Tailor and approve a resume to see it here.</Text>
              <Button primary label="tailor for a job" onPress={() => setStep(draft ? (draft.status === "approved" ? "approved" : "review") : "start")} />
            </View>
          )}
          {message && versions?.length === 0 && <View style={styles.actions}><Button label="retry loading versions" text="try again" onPress={loadVersions} /></View>}
          {versions?.map((v) => (
            <View key={v.id} style={styles.card}>
              <View style={styles.versionHeading}>
                <View style={styles.versionIcon}><Ionicons name="document-text-outline" size={18} color={T.ink} /></View>
                <Text style={styles.title} maxFontSizeMultiplier={M}>{v.label || "Tailored resume"}</Text>
              </View>
              <Text style={styles.muted} maxFontSizeMultiplier={M}>{v.target?.kind === "pasted" ? "pasted job" : "tdc job"} · approved {new Date(v.approvedAt).toLocaleDateString()}{v.usedInApplication ? " · sent with an application, kept 2 years" : ""}</Text>
              <View style={styles.actions}>
                <Button primary label={`download ${v.label || "version"}`} text="Download PDF" icon="download-outline" disabled={pdfAction.running} onPress={() => studioApi.version(v.id).catch(() => null).then((full) => (APP_TEMPLATES.includes(full?.templateId) && full?.content
                  ? pdfAction.run(() => saveInTemplate(full.content, full.templateId, v.label))
                  : confirmExport(full?.pdf, () => pdfAction.run(() => openPdf(`versions/${v.id}/export.pdf`, v.label || "resume")))))} />
                {v.deletable && <Button label={`delete ${v.label || "version"}`} text="delete" disabled={removeAction.running} onPress={() => Alert.alert("delete this version?", "you can't undo this.", [{ text: "no" }, { text: "yes", onPress: () => removeAction.run(() => studioApi.deleteVersion(v.id).then(loadVersions)) }])} />}
              </View>
            </View>
          ))}
        </View>
      )}
    </KeyboardAwareScrollView>
  );
}

// the match estimate on your resume and on this tailored version
export function scoreLine(scores) {
  if (!scores || scores.before == null || scores.after == null) return "";
  return scores.after === scores.before ? `match ${scores.after}% (the same skills, better worded)` : `match before ${scores.before}% → after ${scores.after}%`;
}
export function keywordLine(k) {
  if (!k?.after || !k.after.total) return "";
  return k.before && k.before.covered.length !== k.after.covered.length
    ? `keywords covered ${k.before.covered.length} → ${k.after.covered.length} of ${k.after.total}`
    : `keywords covered ${k.after.covered.length} of ${k.after.total}`;
}
export function pagesLine(p) {
  if (!p || p.after == null) return "";
  const n = Math.max(1, Math.round(p.after));
  return `about ${n} page${n === 1 ? "" : "s"}${p.after > (p.budget || 2) + 0.15 ? ` · aim for ${p.budget}: shorten the less relevant parts` : ""}`;
}
function Scores({ draft }) {
  const line = scoreLine(draft.scores);
  const kw = keywordLine(draft.keywords);
  const pages = pagesLine(draft.pages);
  if (!line && !kw) return null;
  return (
    <View style={styles.card} accessible accessibilityLabel={[line, kw, pages].filter(Boolean).join(". ")} testID="studio-scores">
      {!!line && <Text style={styles.h2} maxFontSizeMultiplier={M}>{line}</Text>}
      {!!kw && <Text style={styles.title} maxFontSizeMultiplier={M}>{kw}</Text>}
      {!!draft.keywords?.after?.covered?.length && <Text style={styles.muted} maxFontSizeMultiplier={M}>in your resume: {draft.keywords.after.covered.join(", ")}</Text>}
      {!!draft.keywords?.after?.missing?.length && <Text style={styles.muted} maxFontSizeMultiplier={M}>not in your resume: {draft.keywords.after.missing.join(", ")}</Text>}
      {!!pages && <Text style={styles.muted} maxFontSizeMultiplier={M}>{pages}</Text>}
      <Text style={styles.muted} maxFontSizeMultiplier={M}>skills and words this job lists that your tailored resume shows. it only goes up with what you really have.</Text>
    </View>
  );
}
// the suggested text with the words that are new (not in the original) highlighted
export function changedWords(before, after) {
  const had = new Set(String(before || "").toLowerCase().split(/[^a-z0-9+#.%']+/).filter(Boolean));
  return String(after || "").split(/(\s+)/).map((w) => ({ w, isNew: /\S/.test(w) && !had.has(w.toLowerCase().replace(/^[^a-z0-9+#]+|[^a-z0-9+#%]+$/g, "")) }));
}
function Highlighted({ before, after }) {
  return (
    <Text style={styles.body} maxFontSizeMultiplier={M}>
      {changedWords(before, after).map((x, i) => (x.isNew ? <Text key={i} style={styles.newWord} maxFontSizeMultiplier={M}>{x.w}</Text> : x.w))}
    </Text>
  );
}
// skills the resume already shows in experience / projects, now in the skills section in the job's wording
function AddedSkills({ draft }) {
  const list = draft.surfacedSkills || [];
  if (!list.length) return null;
  return (
    <View style={styles.card} testID="studio-surfaced">
      <Text style={styles.h2} maxFontSizeMultiplier={M}>added to your skills</Text>
      <Text style={styles.muted} maxFontSizeMultiplier={M}>these are already in your experience or projects; now they&apos;re in your skills too.</Text>
      {list.map((s) => <Text key={s.skill} style={styles.body} maxFontSizeMultiplier={M}>{`${s.skill}${s.evidence?.[0] ? ` · from "${s.evidence[0]}"` : ""}`}</Text>)}
    </View>
  );
}
// skills the job asks for that the resume doesn't show: added only when the student says they have it, with proof
function MissingSkills({ draft, state, setState, busy, onConfirm }) {
  const missing = draft.missingSkills || [];
  const confirmed = draft.confirmedSkills || [];
  if (!missing.length && !confirmed.length) return null;
  return (
    <View style={styles.card} testID="studio-missing">
      <Text style={styles.h2} maxFontSizeMultiplier={M}>skills this job asks for that your resume doesn&apos;t show</Text>
      <Text style={styles.muted} maxFontSizeMultiplier={M}>tick only the ones you really have, and say where you used it. we never add a skill for you.</Text>
      {confirmed.map((c) => (
        <View key={c.skill} style={styles.skillRow}>
          <Text style={styles.body} maxFontSizeMultiplier={M}>{`✓ ${c.skill}: ${c.proof}`}</Text>
          <Button label={`remove ${c.skill}`} text="remove" disabled={busy} onPress={() => onConfirm(c.skill, "", true)} />
        </View>
      ))}
      {missing.map((skill) => {
        const st = state[skill] || { on: false, proof: "" };
        return (
          <View key={skill} style={styles.skillRow}>
            <TrueSwitch value={st.on} onChange={(v) => setState({ ...state, [skill]: { ...st, on: v } })} label={`I have ${skill}`} />
            {st.on && (
              <>
                <TextInput style={styles.inputLine} value={st.proof} onChangeText={(t) => setState({ ...state, [skill]: { ...st, proof: t } })} placeholder={`where you used ${skill} (a project or job)`} placeholderTextColor={T.textFaint} accessibilityLabel={`proof for ${skill}`} maxLength={200} maxFontSizeMultiplier={M} />
                <Button primary label={`add ${skill}`} text="add" disabled={busy || st.proof.trim().length < 8} onPress={() => onConfirm(skill, st.proof.trim())} />
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}
// side by side: each changed part before and after
function WhatChanged({ draft }) {
  const list = draft.changes || [];
  if (!list.length) return null;
  return (
    <View style={styles.card} testID="studio-changes">
      <Text style={styles.h2} maxFontSizeMultiplier={M}>what changed</Text>
      {list.map((c, i) => (
        <View key={`${c.section}-${i}`} style={styles.changeRow} accessible accessibilityLabel={`${c.label}. before: ${c.before || "nothing"}. after: ${c.after || "nothing"}`}>
          <Text style={styles.changeLabel} maxFontSizeMultiplier={M}>{c.label}</Text>
          <View style={styles.sideBySide}>
            <View style={styles.side}><Text style={styles.sideHead} maxFontSizeMultiplier={M}>before</Text><Text style={styles.sideText} maxFontSizeMultiplier={M}>{c.before || "—"}</Text></View>
            <View style={styles.side}><Text style={styles.sideHead} maxFontSizeMultiplier={M}>after</Text><Text style={styles.sideText} maxFontSizeMultiplier={M}>{c.after || "—"}</Text></View>
          </View>
        </View>
      ))}
      <Text style={styles.muted} maxFontSizeMultiplier={M}>{`your tailored resume keeps everything: ${draft.sections?.workExperience ?? 0} jobs, ${draft.sections?.education ?? 0} schools, ${draft.sections?.projects ?? 0} projects, ${draft.sections?.skills ?? 0} skills, ${draft.sections?.certifications ?? 0} certifications.`}</Text>
    </View>
  );
}

function Coaching({ draft }) {
  const m = draft.match || {};
  const [open, setOpen] = useState(true);
  return (
    <View style={styles.box}>
      <TouchableOpacity onPress={() => setOpen(!open)} hitSlop={{ top: 6, bottom: 6 }} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel="how your resume matches this job" style={[styles.row, { minHeight: 32 }]}>
        <Text style={styles.title} maxFontSizeMultiplier={M}>how your resume matches</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={T.ink} />
      </TouchableOpacity>
      {open && (
        <View>
          <Text style={styles.muted} maxFontSizeMultiplier={M}>no hiring predictions: just what your resume shows.</Text>
          {(m.matched || []).length > 0 && <Text style={styles.label} maxFontSizeMultiplier={M}>in your resume</Text>}
          {(m.matched || []).map((x) => <Text key={`m-${x.requirement}`} style={styles.body} maxFontSizeMultiplier={M}>✓ {x.requirement}{x.evidenceFactIds?.length ? ` (${x.evidenceFactIds.map((id) => draft.facts.find((f) => f.factId === id)?.value).filter(Boolean).slice(0, 2).join("; ")})` : ""}</Text>)}
          {(m.missing || []).length > 0 && <Text style={styles.label} maxFontSizeMultiplier={M}>not in your resume</Text>}
          {(m.missing || []).map((x) => (
            <View key={`x-${x.requirement}`}>
              <Text style={styles.body} maxFontSizeMultiplier={M}>– {x.requirement}</Text>
              {!!x.coachingNote && <Text style={styles.muted} maxFontSizeMultiplier={M}>{x.coachingNote}</Text>}
            </View>
          ))}
          {(m.unknown || []).length > 0 && <Text style={styles.label} maxFontSizeMultiplier={M}>we can&apos;t tell</Text>}
          {(m.unknown || []).map((x) => <Text key={`u-${x.requirement}`} style={styles.body} maxFontSizeMultiplier={M}>? {x.requirement}</Text>)}
        </View>
      )}
    </View>
  );
}

function TrueSwitch({ value, onChange, label }) {
  return (
    <View style={styles.switchRow}>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} accessibilityRole="switch" trackColor={{ true: T.yellow, false: T.line }} />
      <Text style={styles.body} maxFontSizeMultiplier={M}>{label}</Text>
    </View>
  );
}

function Tab({ label, on, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.tab, on && styles.tabOn]} hitSlop={{ top: 4, bottom: 4 }} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}>
      <Text style={[styles.tabText, on && styles.tabTextOn]} maxFontSizeMultiplier={M}>{label}</Text>
    </TouchableOpacity>
  );
}

function Button({ label, text, onPress, primary, disabled, icon }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={[styles.btn, primary && styles.btnPrimary, disabled && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}>
      {icon && <Ionicons name={icon} size={16} color={T.ink} />}
      <Text style={[styles.btnText, primary && styles.btnTextPrimary]} maxFontSizeMultiplier={M}>{text || label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  newWord: { backgroundColor: T.yellowSoft, fontFamily: F.bodySemi },
  sectionBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6, marginTop: 8 },
  chip: { paddingHorizontal: 12, minHeight: 44, justifyContent: "center", borderRadius: 16, borderWidth: 1, borderColor: T.line, backgroundColor: T.card },
  chipOn: { backgroundColor: T.ink, borderColor: T.ink },
  chipText: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
  chipTextOn: { color: T.white },
  skillRow: { marginTop: 10, gap: 6 },
  changeRow: { marginTop: 10 },
  changeLabel: { fontFamily: F.bodySemi, fontSize: 13.5, color: T.ink },
  sideBySide: { flexDirection: "row", gap: 8, marginTop: 4 },
  side: { flex: 1, padding: 8, borderRadius: 10, backgroundColor: T.sand || T.yellowSoft },
  sideHead: { fontFamily: F.bodyBold, fontSize: 11.5, color: T.textMuted },
  sideText: { fontFamily: F.body, fontSize: 13, color: T.ink, marginTop: 2 },
  screen: { flex: 1, backgroundColor: T.paper },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  content: { paddingHorizontal: 14, paddingTop: 8 },
  hero: { flexDirection: "row", alignItems: "center", gap: 10, padding: 13, borderRadius: 16, backgroundColor: T.yellowSoft },
  heroIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: T.yellow },
  heroCopy: { flex: 1, minWidth: 0 },
  heroTitle: { fontFamily: F.heading, fontSize: 20, color: T.ink },
  panelTitle: { fontFamily: F.headingBold, fontSize: 16, color: T.ink },
  fieldLabel: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink, marginTop: 10 },
  emptyVersions: { alignItems: "center", gap: 8, padding: 18, marginTop: 12, borderWidth: 1, borderColor: T.line, borderRadius: 16, backgroundColor: T.card },
  emptyCopy: { textAlign: "center" },
  tabs: { flexDirection: "row", gap: 5, marginBottom: 12, backgroundColor: T.sand, padding: 4, borderRadius: 14 },
  tab: { flex: 1, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 11, minHeight: 44, alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: T.yellow },
  tabText: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
  tabTextOn: { fontFamily: F.bodyBold },
  h1: { fontFamily: F.heading, fontSize: 20, color: T.ink, marginTop: 4 },
  h2: { fontFamily: F.heading, fontSize: 16, color: T.ink, marginTop: 16, marginBottom: 6 },
  title: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink, flex: 1 },
  body: { fontFamily: F.body, fontSize: 14, color: T.ink, marginTop: 2, flexShrink: 1 },
  label: { fontFamily: F.bodyBold, fontSize: 12, color: T.textMuted, marginTop: 10, textTransform: "uppercase" },
  muted: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted, marginTop: 4 },
  // (fix/app-batch1: `warn` was defined twice; this one always applied and stays)
  warn: { fontFamily: F.bodySemi, fontSize: 12.5, color: T.danger, marginTop: 6 },
  notice: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink, backgroundColor: T.yellowSoft, padding: 10, borderRadius: 12, marginVertical: 6 },
  decision: { fontFamily: F.bodySemi, fontSize: 12.5, color: T.success, marginTop: 6 },
  card: { padding: 14, borderRadius: 18, backgroundColor: T.card, borderWidth: 1, borderColor: T.line, marginTop: 10 },
  box: { padding: 14, borderRadius: 18, backgroundColor: T.card, borderWidth: 1, borderColor: T.line, marginTop: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  pillText: { fontFamily: F.bodyBold, fontSize: 11.5, color: T.ink },
  option: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.card, marginTop: 6, minHeight: 44 },
  optionOn: { borderColor: T.yellow, backgroundColor: T.yellowSoft },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, minHeight: 44 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  versionHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  versionIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: T.yellowSoft },
  btn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.card, minHeight: 44, justifyContent: "center" },
  btnPrimary: { backgroundColor: T.yellow, borderColor: T.yellow },
  btnText: { fontFamily: F.bodySemi, fontSize: 13.5, color: T.ink },
  btnTextPrimary: { fontFamily: F.bodyBold },
  input: { minHeight: 90, borderWidth: 1, borderColor: T.line, borderRadius: 14, padding: 10, fontFamily: F.body, fontSize: 14, color: T.ink, textAlignVertical: "top", marginTop: 6, backgroundColor: T.card },
  inputLine: { minHeight: 44, borderWidth: 1, borderColor: T.line, borderRadius: 14, paddingHorizontal: 10, fontFamily: F.body, fontSize: 14, color: T.ink, marginTop: 6, backgroundColor: T.card },
});
