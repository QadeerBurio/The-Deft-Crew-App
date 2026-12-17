// app/src/hooks/useFeatureAccess.js (feat/university-rules): may this student use a feature group (social, messages,
// skillshare, ai: app/src/utils/featureGroups.js)? The server sends campusOff_<group>: true in /api/app/flags/me only
// when a university rule switches the group off for this student's campus. Missing, still loading, a guest or an
// older server: available (never hides anything by mistake).
//   const socialOn = useFeatureAccess("social");
import useFlag from "./useFlag";

export const campusKey = (group) => `campusOff_${group}`;

export default function useFeatureAccess(group) {
  const off = useFlag(group ? campusKey(group) : "campusOff__none");
  return !group || off !== true;
}
