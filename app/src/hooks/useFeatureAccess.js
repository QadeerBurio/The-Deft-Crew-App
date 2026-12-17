// app/src/hooks/useFeatureAccess.js (feat/university-rules): may this student use a feature group (social, messages,
// skillshare, ai: app/src/utils/featureGroups.js)? The server sends campusOff_<group>: true in /api/app/flags/me only
// when a university rule switches the group off for this student's campus. Missing, still loading, a guest or an
// older server: available (never hides anything by mistake).
//   const socialOn = useFeatureAccess("social");
import useFlag from "./useFlag";
import { useEffect, useState } from "react";
import { knownFlag, subscribeFlags } from "../api/appFlags";
import { GROUP_KEYS } from "../utils/featureGroups";

export const campusKey = (group) => `campusOff_${group}`;

export default function useFeatureAccess(group) {
  const off = useFlag(group ? campusKey(group) : "campusOff__none");
  return !group || off !== true;
}

// every group at once ({ social: true, discounts: false, ... }), for screens with several groups' entry points (Home tools,
// Explore, Campus). Same rule: only campusOff_<group>: true switches a group off.

const readGroups = (get) => Object.fromEntries(GROUP_KEYS.map((g) => [g, get(campusKey(g)) !== true]));

export function useCampusGroups() {
  const [groups, setGroups] = useState(() => readGroups((k) => knownFlag(k)));
  useEffect(() => {
    let live = true;
    setGroups(readGroups((k) => knownFlag(k)));
    const off = subscribeFlags((flags) => { if (live) setGroups(readGroups((k) => !!(flags && flags[k]))); });
    return () => { live = false; off(); };
  }, []);
  return groups;
}
