// app/src/screens/Resume/ResumeImportReview.js — after "upload my cv" or "build from my tdc profile":
// "here's what we found", section by section, with the content itself: each value can be confirmed or edited in place
// (saved per section), anything uncertain is highlighted with the reason (a year without a month, a role without a
// title…: resume.importReport.uncertain from the server). Nothing missing is ever filled in: empty sections are listed
// as not found. Then "what's missing" → the gap check (the same one every start ends in), then the builder.
// The report comes from the server (resume.importReport) or, for the profile, from the start screen.
import React, { useContext, useMemo, useState } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ResumeContext } from '../../context/ResumeContext';
import ScreenHeader from '../../ui/ScreenHeader';
import Button from '../../ui/Button';
import useAction from '../../hooks/useAction';
import { formatDateRange } from '../../services/templateService';
import { color as T, font as F, MAX_FONT_SCALE as M } from '../../theme/tokens';

const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const lines = (v) => (Array.isArray(v) ? v : []).map(str).filter((x) => x.trim());
// each section: where it lives, its fields (text, multi-line lines, comma list), and the report's key
export const SECTIONS = [
  { key: 'personal', label: 'contact', single: true, get: (r) => [r.personalInfo || {}], set: (items) => ({ personalInfo: items[0] }),
    fields: [['firstName', 'first name'], ['lastName', 'last name'], ['email', 'email'], ['phone', 'phone'], ['city', 'city'], ['linkedin', 'LinkedIn']], uncertain: 'personal' },
  { key: 'summary', label: 'summary', single: true, get: (r) => [{ summary: str(r.professionalSummary?.summary) }], set: (items) => ({ professionalSummary: { summary: items[0].summary } }), fields: [['summary', 'summary', 'para']] },
  { key: 'experience', label: 'experience', field: 'workExperience', fields: [['position', 'job title'], ['company', 'company'], ['achievements', 'what you did (one line each)', 'lines']], dates: true, uncertain: 'experience' },
  { key: 'education', label: 'education', field: 'education', fields: [['degree', 'degree'], ['institution', 'institute'], ['fieldOfStudy', 'field'], ['grade', 'CGPA / marks'], ['description', 'achievements / courses', 'para']], dates: true, uncertain: 'education' },
  { key: 'projects', label: 'projects', field: 'projects', fields: [['name', 'name'], ['description', 'what it is and what came of it', 'para'], ['technologies', 'tools (commas)', 'csv']] },
  { key: 'skills', label: 'skills', single: true, get: (r) => [{ skills: (r.skills || []).map((x) => str(x?.name || x)).filter(Boolean) }], set: (items, r) => ({ skills: items[0].skills.map((name) => ({ ...((r.skills || []).find((x) => str(x?.name) === name) || {}), name })) }), fields: [['skills', 'skills (commas)', 'csv']] },
  { key: 'activities', label: 'activities', field: 'activities', fields: [['role', 'role'], ['organisation', 'society / club / team'], ['bullets', 'what you did (one line each)', 'lines']], dates: true, uncertain: 'activities' },
  { key: 'volunteering', label: 'volunteering', field: 'volunteering', fields: [['role', 'role'], ['organisation', 'organisation'], ['bullets', 'what you did (one line each)', 'lines']], dates: true, uncertain: 'volunteering' },
  { key: 'certifications', label: 'certifications', field: 'certifications', fields: [['name', 'certificate'], ['organization', 'from']] },
  { key: 'awards', label: 'awards', field: 'awards', fields: [['title', 'award'], ['issuer', 'from']] },
  { key: 'languages', label: 'languages', field: 'languages', fields: [['name', 'language'], ['proficiency', 'how well (only if you want to say)']] },
];
const itemsOf = (sec, r) => (sec.single ? sec.get(r) : (r[sec.field] || []).filter(Boolean));
const valueOf = (item, [k, , kind]) => (kind === 'lines' ? lines(item[k]).join('\n') : kind === 'csv' ? (Array.isArray(item[k]) ? item[k].join(', ') : str(item[k])) : str(item[k]));
const parse = (text, kind) => (kind === 'lines' ? str(text).split('\n').map((x) => x.trim()).filter(Boolean) : kind === 'csv' ? str(text).split(',').map((x) => x.trim()).filter(Boolean) : str(text).trim());
/** has this section anything in it? */
export const filled = (sec, r) => itemsOf(sec, r).some((it) => sec.fields.some((f) => valueOf(it, f).trim()));

export default function ResumeImportReview() {
  const navigation = useNavigation();
  const route = useRoute();
  const { resumeId, from } = route.params || {};
  const { resumes = [], currentResume, updateResume } = useContext(ResumeContext);
  const resume = resumes.find((r) => r._id === resumeId) || (currentResume?._id === resumeId ? currentResume : null);
  const report = resume?.importReport || route.params?.report || {};
  const partial = report.status === 'partial';
  const fromProfile = from === 'profile' || report.source === 'profile';
  const uncertain = Array.isArray(report.uncertain) ? report.uncertain : [];
  const [edits, setEdits] = useState({}); // `${section}:${index}:${field}` → text
  const [saved, setSaved] = useState({});
  const r = resume || {};
  const found = useMemo(() => SECTIONS.filter((x) => filled(x, r)), [r]);
  const missing = SECTIONS.filter((x) => !filled(x, r));

  const save = useAction(async (_c, sec) => {
    const items = itemsOf(sec, r).map((it, i) => {
      const next = { ...it };
      for (const f of sec.fields) { const k = `${sec.key}:${i}:${f[0]}`; if (k in edits) next[f[0]] = parse(edits[k], f[2]); }
      return next;
    });
    await updateResume(resumeId, sec.single ? sec.set(items, r) : { [sec.field]: items });
    setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith(`${sec.key}:`))));
    setSaved((x) => ({ ...x, [sec.key]: true }));
  }, { errorTitle: 'not saved', fallback: 'please try again.' });

  const unsure = (sec, i, field) => uncertain.find((u) => u.section === sec.uncertain && (u.index == null || u.index === i) && (u.field === field || (u.field === 'dates' && field === '_dates') || (u.field === 'name' && (field === 'firstName' || field === 'lastName'))));

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="here's what we found" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={M} testID="import-headline">
          {partial ? 'we read part of your resume' : `we found ${found.length} section${found.length === 1 ? '' : 's'}: check each one`}
        </Text>
        <Text style={styles.line} maxFontSizeMultiplier={M}>
          {partial ? report.message || 'we couldn\'t read all of it, so we kept what we found. please fill in the rest.'
            : fromProfile ? 'we only copied what is on your tdc account and profile. nothing was added or guessed.'
              : 'we only copied what is in your file. nothing was added or rewritten.'}
          {uncertain.length ? ` ${uncertain.length} ${uncertain.length === 1 ? 'value is' : 'values are'} marked: please check ${uncertain.length === 1 ? 'it' : 'them'}.` : ''}
        </Text>

        {found.map((sec) => {
          const items = itemsOf(sec, r);
          const dirty = Object.keys(edits).some((k) => k.startsWith(`${sec.key}:`));
          return (
            <View key={sec.key} style={styles.card} testID={`import-${sec.key}`}>
              <View style={styles.cardHead}>
                <Ionicons name={saved[sec.key] ? 'checkmark-circle' : 'document-text-outline'} size={20} color={saved[sec.key] ? T.success : T.ink} />
                <Text style={styles.cardTitle} maxFontSizeMultiplier={M}>{sec.label}{items.length > 1 ? ` · ${items.length}` : ''}</Text>
              </View>
              {items.map((it, i) => (
                <View key={i} style={i ? styles.entrySep : null}>
                  {sec.dates && (it.startDate || it.endDate || it.current || unsure(sec, i, '_dates')) ? (
                    <Text style={[styles.dates, unsure(sec, i, '_dates') && styles.unsureText]} maxFontSizeMultiplier={M}>{formatDateRange(it.startDate, it.endDate, it.current) || 'no dates'}{unsure(sec, i, '_dates') ? `  ⚠ ${unsure(sec, i, '_dates').reason}` : ''}</Text>
                  ) : null}
                  {sec.fields.map((f) => {
                    const k = `${sec.key}:${i}:${f[0]}`;
                    const u = unsure(sec, i, f[0]);
                    const val = k in edits ? edits[k] : valueOf(it, f);
                    if (!val && !u && sec.key === 'personal' && f[0] === 'linkedin') return null;
                    return (
                      <View key={k} style={styles.field}>
                        <Text style={styles.label} maxFontSizeMultiplier={M}>{f[1]}</Text>
                        <TextInput value={val} onChangeText={(t) => setEdits((e) => ({ ...e, [k]: t }))} multiline={f[2] === 'lines' || f[2] === 'para'} style={[styles.input, (f[2] === 'lines' || f[2] === 'para') && styles.multi, u && styles.unsure]} accessibilityLabel={`${sec.label}: ${f[1]}${u ? `. check this: ${u.reason}` : ''}`} placeholder={u ? 'not found: type it' : ''} placeholderTextColor={T.textMuted} />
                        {u ? <Text style={styles.unsureText} maxFontSizeMultiplier={M}>⚠ {u.reason}</Text> : null}
                      </View>
                    );
                  })}
                </View>
              ))}
              {dirty ? <Button title="save this section" size="small" variant="secondary" full={false} onPress={() => save.run(sec)} loading={save.running} style={{ marginTop: 8 }} /> : null}
            </View>
          );
        })}

        {!!missing.length && (
          <View style={styles.card} testID="import-missing">
            <Text style={styles.cardTitle} maxFontSizeMultiplier={M}>not found{fromProfile ? ' on your profile' : ' in your file'}</Text>
            <Text style={styles.line} maxFontSizeMultiplier={M}>{missing.map((x) => x.label).join(', ')}. we never fill these in for you: the next step shows what a strong resume needs.</Text>
          </View>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Button title="what's missing" variant="accent" onPress={() => navigation.replace('ResumeGapCheck', { resumeId, next: 'builder' })} accessibilityLabel="what's missing: the checklist of what a strong resume needs" testID="import-continue" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.paper },
  body: { padding: 16, paddingBottom: 24 },
  title: { fontFamily: F.heading, fontSize: 22, color: T.ink, marginBottom: 6 },
  line: { fontFamily: F.body, fontSize: 14, color: T.textMuted, marginBottom: 12, lineHeight: 20 },
  card: { backgroundColor: T.card, borderRadius: 14, borderWidth: 1, borderColor: T.line, padding: 12, marginBottom: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  cardTitle: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
  entrySep: { borderTopWidth: 1, borderTopColor: T.line, marginTop: 8, paddingTop: 8 },
  dates: { fontFamily: F.bodyMedium, fontSize: 12.5, color: T.textMuted, marginBottom: 4 },
  field: { marginBottom: 6 },
  label: { fontFamily: F.bodySemi, fontSize: 12, color: T.textMuted, marginBottom: 2 },
  input: { fontFamily: F.body, fontSize: 14.5, color: T.ink, borderWidth: 1, borderColor: T.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, minHeight: 44, backgroundColor: T.paper },
  multi: { minHeight: 64, textAlignVertical: 'top' },
  unsure: { borderColor: '#B7791F', backgroundColor: '#FFF8E6' },
  unsureText: { fontFamily: F.bodyMedium, fontSize: 12, color: '#8A5A00', marginTop: 2 },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: T.line, backgroundColor: T.paper },
});
