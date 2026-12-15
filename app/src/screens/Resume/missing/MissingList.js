// app/src/screens/Resume/missing/MissingList.js
// The missing list (resume/missing.js): sections with a count, one card per entry, "see example" once per kind (the
// student's own track's example only), "help me write this", "I really don't have this" (the fresher alternatives),
// "fit on one page" for the page. Items tick off live as the resume changes: a card that is no longer needed shows
// "done ✓" for a moment, then goes.
//   <MissingList report={strengthOf(resume, page)} track onHelp(key, gap) onWaive(gap) onFit() onRemove(remove)? advisory? withPage? />
//   onRemove: coach v3 round 2, an empty entry's card offers "remove this empty entry" (one tap; it never blocks)
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Button from '../../../ui/Button';
import { missingView } from '../../../resume/missing';
import { color as T, font as F, MAX_FONT_SCALE as M } from '../../../theme/tokens';

export const DONE_MS = 2500;

function Card({ card, numbers, track, onHelp, onWaive, onFit, onRemove, advisory }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.card} testID={`missing-card-${card.id}`}>
      {card.gaps.length > 1 && <Text style={s.cardTitle} maxFontSizeMultiplier={M}>{card.entry}</Text>}
      {card.gaps.map((gap) => (
        <View key={gap.key} style={s.gap}>
          <View style={s.cardHead}>
            <Text style={s.number} maxFontSizeMultiplier={M}>{numbers.get(gap)}.</Text>
            <Text style={s.cardTitle} maxFontSizeMultiplier={M}>{card.gaps.length > 1 ? gap.short || gap.text : card.label}</Text>
          </View>
          {card.help && gap.key !== 'experience_trim' && onHelp ? (
            <Button title="help me write this" size="small" variant="accent" full={false} onPress={() => onHelp(gap.key, gap)} accessibilityLabel={`help me write this: ${gap.text}`} />
          ) : null}
        </View>
      ))}
      {card.showExample ? (
        <Pressable onPress={() => setOpen((v) => !v)} style={s.exToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${open ? 'hide' : 'see'} example: ${card.label}`}>
          <Text style={s.exToggleText} maxFontSizeMultiplier={M}>{open ? 'hide example' : 'see example'}</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={T.textMuted} />
        </Pressable>
      ) : null}
      {open && card.showExample ? (
        <View style={s.exBox} testID={`missing-example-${card.key}`}>
          {!!card.why && <Text style={s.why} maxFontSizeMultiplier={M}>why: {card.why}</Text>}
          {!!card.example && <Text style={s.ex} maxFontSizeMultiplier={M}><Text style={s.exLabel}>{track === 'fresher' ? 'student example: ' : 'example: '}</Text>{card.example}</Text>}
        </View>
      ) : null}
      <View style={s.btnRow}>
        {card.remove && onRemove ? <Button title="remove this empty entry" size="small" variant="secondary" full={false} onPress={() => onRemove(card.remove)} accessibilityLabel={`remove this empty entry: ${card.entry || card.label}`} testID={`missing-remove-${card.remove.entryId}`} /> : null}
        {card.fit && onFit ? <Button title="fit on one page" size="small" variant="accent" full={false} onPress={onFit} accessibilityLabel="fit on one page: tighter spacing first, shown before it is used" /> : null}
        {card.waivable && onWaive && !advisory ? <Button title="I really don't have this" size="small" variant="ghost" full={false} onPress={() => onWaive(card.waivable)} accessibilityLabel={`I really don't have this: ${card.label}. the coach suggests what students use instead`} /> : null}
      </View>
    </View>
  );
}

export default function MissingList({ report, track = 'experienced', onHelp, onWaive, onFit, onRemove, advisory = false, withPage = true }) {
  const view = useMemo(() => missingView(report, { track, withPage }), [report, track, withPage]);
  const numbers = new Map(view.required.flatMap((section) => section.cards.flatMap((card) => card.gaps)).map((gap, i) => [gap, i + 1]));
  const optionalNumbers = new Map(view.niceToHave.flatMap((section) => section.cards.flatMap((card) => card.gaps)).map((gap, i) => [gap, i + 1]));
  const [nice, setNice] = useState(false);
  // live tick-off: what was on the list a moment ago and isn't any more
  const prev = useRef(null);
  const timers = useRef([]); // each "done ✓" clears itself, even when the list changes again meanwhile
  const [done, setDone] = useState([]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); timers.current = []; }, []);
  useEffect(() => {
    // the page's own items aren't the student's work (they change as soon as the page is measured): never "done ✓"
    const now = new Map(view.required.filter((sec) => sec.key !== 'page').flatMap((sec) => sec.cards.map((c) => [c.id, c.label])));
    if (prev.current) {
      const gone = [...prev.current.entries()].filter(([id]) => !now.has(id)).map(([id, label]) => ({ id, label }));
      if (gone.length) {
        setDone((d) => [...d.filter((x) => !gone.some((g) => g.id === x.id)), ...gone]);
        timers.current.push(setTimeout(() => setDone((d) => d.filter((x) => !gone.some((g) => g.id === x.id))), DONE_MS));
      }
    }
    prev.current = now;
  }, [view]);

  return (
    <View testID="missing-list">
      {done.map((d) => (
        <View key={`done:${d.id}`} style={s.done} testID={`missing-done-${d.id}`} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle" size={16} color={T.success} />
          <Text style={s.doneText} maxFontSizeMultiplier={M} numberOfLines={1}>done ✓ {d.label}</Text>
        </View>
      ))}
      {!view.count ? <Text style={s.ready} maxFontSizeMultiplier={M} testID="missing-ready">ready ✓ every required item is done</Text> : null}
      {view.required.map((sec) => (
        <View key={sec.key} style={s.section} testID={`missing-section-${sec.key}`}>
          <Text style={s.secTitle} maxFontSizeMultiplier={M} accessibilityRole="header">{sec.label} · {sec.count}</Text>
          {sec.cards.map((c) => <Card key={c.id} card={c} numbers={numbers} track={track} onHelp={onHelp} onWaive={onWaive} onFit={onFit} onRemove={onRemove} advisory={advisory} />)}
        </View>
      ))}
      {view.niceToHave.length ? (
        <Pressable onPress={() => setNice((v) => !v)} style={s.niceHead} accessibilityRole="button" accessibilityState={{ expanded: nice }} testID="missing-nice">
          <Text style={s.niceTitle} maxFontSizeMultiplier={M}>nice to have · {view.niceToHave.reduce((a, x) => a + x.count, 0)} (optional, never block)</Text>
          <Ionicons name={nice ? 'chevron-up' : 'chevron-down'} size={18} color={T.ink} />
        </Pressable>
      ) : null}
      {nice && view.niceToHave.map((sec) => (
        <View key={`nice:${sec.key}`} style={s.section}>
          <Text style={s.secTitleMuted} maxFontSizeMultiplier={M}>{sec.label} · {sec.count}</Text>
          {sec.cards.map((c) => <Card key={c.id} card={c} numbers={optionalNumbers} track={track} onHelp={onHelp} advisory />)}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  section: { marginBottom: 14 },
  secTitle: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink, marginBottom: 6, textTransform: 'none' },
  secTitleMuted: { fontFamily: F.bodySemi, fontSize: 14, color: T.textMuted, marginBottom: 6 },
  card: { backgroundColor: T.card, borderRadius: 14, borderWidth: 1, borderColor: T.line, padding: 12, marginBottom: 8 },
  gap: { gap: 6, marginTop: 6, marginBottom: 4 },
  number: { fontFamily: F.bodyBold, fontSize: 14, color: T.ink, minWidth: 20 },
  cardHead: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  cardTitle: { flex: 1, fontFamily: F.bodySemi, fontSize: 14.5, color: T.ink, lineHeight: 20 },
  exToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
  exToggleText: { fontFamily: F.bodySemi, fontSize: 13, color: T.textMuted, textDecorationLine: 'underline' },
  exBox: { backgroundColor: T.paper, borderRadius: 10, padding: 10, marginBottom: 4 },
  why: { fontFamily: F.body, fontSize: 13, color: T.textMuted },
  ex: { fontFamily: F.body, fontSize: 13, color: T.ink, marginTop: 4 },
  exLabel: { fontFamily: F.bodySemi, color: T.textMuted },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6, alignItems: 'center' },
  done: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  doneText: { flex: 1, fontFamily: F.bodyMedium, fontSize: 13, color: T.success },
  ready: { fontFamily: F.bodyBold, fontSize: 15, color: T.success, paddingVertical: 10 },
  niceHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, minHeight: 44 },
  niceTitle: { fontFamily: F.bodySemi, fontSize: 14, color: T.ink },
});
