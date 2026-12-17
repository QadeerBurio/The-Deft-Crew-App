// app/src/screens/Resume/missing/MissingBlock.js
// The one place a resume waits for its required items (owner, 29 Nov): finish, download PDF, share, apply with it. A
// resume made or edited with the gap check (settings.gate) and still missing required items gets this sheet: it names
// the top item and opens the template step's "missing" tab. Editing, saving, choosing and previewing templates are
// never blocked. Older finished resumes (no gate) are never blocked.
//   blockFor(resume, page?, { v3 }?) → the report when the action must wait, else null (v3: resumeCoachV3 on, the V3
//                             minimums, the same as the gap check and the chat; coach v3 round 2)
//   <MissingBlock block={report|null} action="download" resume onClose navigation onContinue? />
// owner (17 Dec): download and share never wait: with onContinue the sheet only advises (what's missing, then "save
// anyway" / "share anyway"). Finish and apply keep waiting.
import React from 'react';
import { Modal, View, Text, StyleSheet, Pressable } from 'react-native';
import Button from '../../../ui/Button';
import { gated, strengthOf } from '../../../resume/strength';
import { topItem } from '../../../resume/missing';
import { trackOf } from '../../../utils/resumeRules';
import { color as T, font as F, MAX_FONT_SCALE as M } from '../../../theme/tokens';

export function blockFor(resume, page, opts) {
  if (!resume || !gated(resume)) return null;
  const r = strengthOf(resume, page, opts);
  return r.gaps.length ? r : null;
}
const VERB = { download: 'download it', share: 'share it', finish: 'finish', apply: 'apply with it' };
export function blockTitle(report, action) {
  const n = report.gaps.length;
  return `${n} ${n === 1 ? 'thing' : 'things'} to add before you ${VERB[action] || 'continue'}`;
}

const ANYWAY = { download: 'save anyway', share: 'share anyway' };
export function adviseTitle(report) {
  const n = report.gaps.length;
  return `${n} ${n === 1 ? 'thing' : 'things'} still missing`;
}

export default function MissingBlock({ block, action = 'download', resume, onClose, navigation, onContinue }) {
  if (!block) return null;
  const top = topItem(block, { track: trackOf(resume || {}) });
  const more = block.gaps.length - 1;
  const open = () => { onClose?.(); navigation?.navigate('ResumeTemplate', { resumeId: resume?._id, tab: 'missing' }); };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.overlay} onPress={onClose} accessibilityLabel="close">
        <Pressable style={s.sheet} onPress={() => {}} testID="missing-block">
          <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={M}>{onContinue ? adviseTitle(block) : blockTitle(block, action)}</Text>
          <Text style={s.top} maxFontSizeMultiplier={M}>first: {top}</Text>
          {more > 0 ? <Text style={s.more} maxFontSizeMultiplier={M}>{onContinue ? `and ${more} more on the list.` : `and ${more} more on the list. you can still edit, save and pick templates.`}</Text> : null}
          {onContinue ? <Text style={s.more} maxFontSizeMultiplier={M}>you can save it now and add them later.</Text> : null}
          <Button title="see what's missing" variant="accent" onPress={open} style={{ marginTop: 14 }} accessibilityLabel="see what's missing" testID="missing-block-open" />
          {onContinue
            ? <Button title={ANYWAY[action] || 'continue anyway'} variant="secondary" onPress={() => { onClose?.(); onContinue(); }} style={{ marginTop: 8 }} accessibilityLabel={ANYWAY[action] || 'continue anyway'} testID="missing-block-continue" />
            : <Button title="not now" variant="ghost" onPress={onClose} style={{ marginTop: 6 }} />}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: T.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: T.paper, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 34 },
  title: { fontFamily: F.heading, fontSize: 20, color: T.ink },
  top: { fontFamily: F.bodySemi, fontSize: 15, color: T.ink, marginTop: 10, lineHeight: 21 },
  more: { fontFamily: F.body, fontSize: 13.5, color: T.textMuted, marginTop: 6 },
});
