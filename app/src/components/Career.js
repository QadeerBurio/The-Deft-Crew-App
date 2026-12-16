import LoadingRing from "../ui/LoadingRing";
import { AuthContext } from "../context/AuthContext";
import { useJobsDeviceCity } from "../services/jobsDeviceCity";
import React, { useState, useEffect, useCallback, useRef, useContext } from "react";
import { useStableCallback } from "../hooks/useStableCallback";
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  TextInput,
  StatusBar,
  Modal,
  Dimensions,
  Alert,
  Platform,
  ScrollView,
  RefreshControl,
  TouchableWithoutFeedback,
  Keyboard,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import axios from "axios";
import { useOpenFromParams } from '../engagement/hooks/useOpenFromParams';
import { WebViewModal, formatUrl, buildLocationUrl } from "./career/JobWebView"; // in-app browser (also used by JobDetails)
import { openJobDetails } from "../utils/careerNav"; // a job opens full screen; Apply is on JobApplicationForm
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { resumeHtmlWithFonts } from '../services/templates/print'; // P3-6: fonts embedded (library templates / chosen pair)
import { ResumeContext } from '../context/ResumeContext';
import { BASE_URL } from '../api/api';

const { width, height } = Dimensions.get("window");
const QUICK_CITIES = [
  { value: "", label: "All cities" },
  { value: "karachi", label: "Karachi" },
  { value: "islamabad", label: "Islamabad" },
  { value: "lahore", label: "Lahore" },
];
const DEFAULT_FILTERS = { type: "", locationType: "", experienceLevel: "", category: "", datePosted: "all", isTdc: false };
const API_URL = `${BASE_URL}/jobs`;

import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { useGuestGate } from '../guest/GuestGate';
import { plainError } from "../utils/plainError";
import { metaEvents } from "../analytics/metaEvents";
// Design system tokens (tdc-full-redesign/DESIGN_SYSTEM.md)



// ==================== URL HELPERS ====================


// ==================== ENHANCED CAREER CARD ====================
const CareerCard = React.memo(({ item, onPress, onLocationPress, hasApplied, isRecommended, onOptimizePress }) => {
  const isTDC =
    String(item.companyName || '').toLowerCase().includes('deft crew') ||
    String(item.companyName || '').toLowerCase().includes('tdc') ||
    String(item.company || '').toLowerCase().includes('deft crew') ||
    String(item.company || '').toLowerCase().includes('tdc') ||
    item.isExternal === false ||
    (typeof item.applyUrl === 'string' && item.applyUrl.includes('/apply/')) ||
    item.createdBy === 'tdc' ||
    item.createdBy === 'admin' ||
    item.source === 'tdc' ||
    item.source === 'internal' ||
    item.applicationType === 'tdc' ||
    item.applicationType === 'internal';

  const isExternal = item.isExternal === true || item.source === 'external' || item.applicationType === 'external';
  const isExpired = item.isExpired || item.active === false || (item.applicationDeadline && new Date(item.applicationDeadline) < new Date());

  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => onPress(item)} accessibilityRole="button">
      {isExpired ? (
        <View style={styles.expiredBanner}>
          <Ionicons name="time-outline" size={12} color={T.danger} />
          <Text style={styles.expiredBannerText}>expired</Text>
        </View>
      ) : hasApplied ? (
        <View style={styles.appliedBanner}>
          <Ionicons name="checkmark-circle" size={14} color={T.success} />
          <Text style={styles.appliedBannerText}>you&apos;ve applied</Text>
        </View>
      ) : null}

      <View style={[styles.cardCompHeader, (hasApplied || isExpired) && { paddingRight: 100 }]}>
        {item.companyName && (
          <View style={styles.companyNameRow}>
            <View style={styles.companyDot} />
            <Text style={styles.companyNameText} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>{String(item.companyName)}</Text>
          </View>
        )}
        <Text style={styles.jobTitle} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.title || "Untitled job"}</Text>
        {item.department && <Text style={styles.departmentText}>{item.department}</Text>}
      </View>

      <View style={styles.badgeRow}>
        {/* Real match score from the jobs API (Career design "86% match") */}
        {typeof item.matchPercentage === "number" && item.matchPercentage > 0 && (
          <View style={styles.matchBadge}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.matchBadgeText}>{Math.round(item.matchPercentage)}% match</Text>
          </View>
        )}
        {isTDC && !isExternal && (
          <View style={styles.tdcBadge}>
            <Ionicons name="sparkles" size={11} color={T.yellow} />
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.tdcBadgeText}>easy apply</Text>
          </View>
        )}
        {isExternal && (
          <View style={styles.externalBadge}>
            <Ionicons name="open-outline" size={11} color={T.ink} />
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.externalBadgeText}>external</Text>
          </View>
        )}
        <View style={styles.typeBadge}>
          <Ionicons name="briefcase-outline" size={11} color={T.yellow} />
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.typeBadgeText}>{item.type || "Full-time"}</Text>
        </View>
        {item.experienceLevel && (
          <View style={styles.expBadge}>
            <Ionicons name="trending-up-outline" size={11} color={T.ink} />
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.expBadgeText}>{item.experienceLevel}</Text>
          </View>
        )}
        {item.locationType && (
          <View style={styles.locTypeBadge}>
            <Ionicons name={item.locationType === "Remote" ? "laptop-outline" : item.locationType === "Hybrid" ? "git-branch-outline" : "business-outline"} size={11} color={T.success} />
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.locTypeBadgeText}>{item.locationType}</Text>
          </View>
        )}
      </View>

      {/* Location row — tappable to open exact location in Google Maps */}
      <View style={styles.infoRow}>
        <TouchableOpacity
          style={styles.metaItem}
          onPress={(e) => {
            e.stopPropagation?.();
            onLocationPress?.(item);
          }}
          activeOpacity={0.6}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
        >
          <Ionicons name="location-sharp" size={14} color={T.yellow} />
          <Text style={[styles.metaText, styles.metaTextLink]} numberOfLines={1}>
            {item.citySlug ? item.citySlug[0].toUpperCase() + item.citySlug.slice(1) : item.locationType === "Remote" ? "Remote" : item.location}
          </Text>
          <Ionicons name="open-outline" size={11} color={T.yellow} />
        </TouchableOpacity>
        <View style={styles.metaItem}>
          <Ionicons name="cash-outline" size={14} color={T.ink} />
          <Text style={styles.metaText} numberOfLines={1}>{item.salary || "Competitive"}</Text>
        </View>
      </View>

      <View style={styles.infoRow}>
        {item.education && (
          <View style={styles.metaItem}>
            <Ionicons name="school-outline" size={14} color={T.ink} />
            <Text style={styles.metaText}>{item.education}</Text>
          </View>
        )}
        {item.minExperience > 0 && (
          <View style={styles.metaItem}>
            <Ionicons name="time-outline" size={14} color={T.textMuted} />
            <Text style={styles.metaText}>{item.minExperience}+ yrs exp</Text>
          </View>
        )}
      </View>

      {item.skills?.length > 0 && (
        <View style={styles.skillsRow}>
          {item.skills.slice(0, 4).map((skill, idx) => (
            <View key={idx} style={styles.skillBadge}>
              <Text style={styles.skillText}>{skill}</Text>
            </View>
          ))}
          {item.skills.length > 4 && (
            <View style={styles.skillBadge}>
              <Text style={styles.skillText}>+{item.skills.length - 4}</Text>
            </View>
          )}
        </View>
      )}

      {(item.urgent || item.featured) && (
        <View style={styles.tagRow}>
          {item.urgent && (
            <View style={styles.urgentBadge}>
              <Ionicons name="flash" size={10} color={T.danger} />
              <Text style={styles.urgentText}>urgent hiring</Text>
            </View>
          )}
          {item.featured && (
            <View style={styles.featuredBadge}>
              <MaterialCommunityIcons name="star" size={10} color={T.yellow} />
              <Text style={styles.featuredText}>featured</Text>
            </View>
          )}
        </View>
      )}

      {isRecommended && isTDC && !isExternal && !isExpired && (
        <TouchableOpacity
          style={styles.optimizeCardBtn}
          onPress={(e) => {
            e.stopPropagation();
            onOptimizePress(item);
          }}
        >
          <Ionicons name="sparkles" size={14} color={T.ink} />
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.optimizeCardBtnText}>optimize resume</Text>
        </TouchableOpacity>
      )}

      <View style={styles.cardFooter}>
        <Text style={[styles.viewDetailsLabel, isExpired && { color: T.danger }]}>
          {isExpired ? "Opportunity Expired" : hasApplied ? "✓ View Details" : isTDC && !isExternal ? "Apply Now" : "Apply on Company Site"}
        </Text>
        <Ionicons
          name={isExpired ? "close-circle-outline" : hasApplied ? "eye-outline" : isTDC && !isExternal ? "arrow-forward-circle" : "open-outline"}
          size={22}
          color={isExpired ? T.danger : hasApplied ? T.success : isTDC && !isExternal ? T.yellow : T.ink}
        />
      </View>
    </TouchableOpacity>
  );
});
CareerCard.displayName = "CareerCard";

// ==================== WEBVIEW MODAL ====================

// ==================== JOB DETAILS MODAL (For Applied Jobs) ====================

// ==================== FILTER MODAL ====================
const FilterModal = React.memo(({ visible, filters, setFilters, onClose, onApply, onClear }) => (
  <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
    <View style={styles.filterModalOverlay}>
      <TouchableWithoutFeedback onPress={onClose}><View style={StyleSheet.absoluteFill} /></TouchableWithoutFeedback>
      <View style={styles.filterModalContent}>
        <View style={styles.modalDragHandle} />

        <TouchableOpacity style={styles.closeXButton} onPress={onClose}>
          <Ionicons name="close" size={24} color={T.ink} />
        </TouchableOpacity>

        <Text style={styles.filterModalTitle}>filter jobs</Text>
        <ScrollView showsVerticalScrollIndicator={false}>
          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>date posted</Text>
            <View style={styles.filterOptions}>
              {[{ label: "Any Time", value: "all" }, { label: "Past 24 Hours", value: "24h" }, { label: "Past Week", value: "week" }, { label: "Past Month", value: "month" }].map(o => (
                <TouchableOpacity key={o.value} style={[styles.filterChip, filters.datePosted === o.value && styles.filterChipActive]} onPress={() => setFilters(p => ({ ...p, datePosted: o.value }))}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.filterChipText, filters.datePosted === o.value && styles.filterChipTextActive]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>job type</Text>
            <View style={styles.filterOptions}>
              <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: filters.isTdc }}
                style={[styles.filterChip, styles.easyApplyChip, filters.isTdc && styles.filterChipActive]}
                onPress={() => setFilters((previous) => ({ ...previous, isTdc: !previous.isTdc }))}>
                <Ionicons name="flash-outline" size={15} color={T.ink} />
                <Text style={[styles.filterChipText, filters.isTdc && styles.filterChipTextActive]}>Easy apply</Text>
              </TouchableOpacity>
              {["Full-time", "Part-time", "Contract", "Internship"].map(t => (
                <TouchableOpacity key={t} style={[styles.filterChip, filters.type === t && styles.filterChipActive]} onPress={() => setFilters(p => ({ ...p, type: p.type === t ? "" : t }))}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.filterChipText, filters.type === t && styles.filterChipTextActive]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>Work arrangement</Text>
            <View style={styles.filterOptions}>
              {["Remote", "On-site", "Hybrid"].map(t => (
                <TouchableOpacity key={t} style={[styles.filterChip, filters.locationType === t && styles.filterChipActive]} onPress={() => setFilters(p => ({ ...p, locationType: p.locationType === t ? "" : t }))}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.filterChipText, filters.locationType === t && styles.filterChipTextActive]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>experience</Text>
            <View style={styles.filterOptions}>
              {["Entry Level", "Mid Level", "Senior Level", "Executive"].map(t => (
                <TouchableOpacity key={t} style={[styles.filterChip, filters.experienceLevel === t && styles.filterChipActive]} onPress={() => setFilters(p => ({ ...p, experienceLevel: p.experienceLevel === t ? "" : t }))}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.filterChipText, filters.experienceLevel === t && styles.filterChipTextActive]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </ScrollView>
        <View style={styles.filterActions}>
          <TouchableOpacity style={styles.clearFiltersBtn} onPress={onClear}><Text style={styles.clearFiltersText}>clear all</Text></TouchableOpacity>
          <TouchableOpacity style={styles.applyFiltersBtn} onPress={onApply}><View style={styles.applyFiltersGradient}><Text style={styles.applyFiltersText}>apply filters</Text></View></TouchableOpacity>
        </View>
      </View>
    </View>
  </Modal>
));
FilterModal.displayName = "FilterModal";

// ==================== MAIN CAREER SCREEN ====================
const Career = ({ navigation, route }) => {
  const { resumes = [], optimizeResume, checkResumeFit } = useContext(ResumeContext);
  const { user, isGuest } = useContext(AuthContext) || {};
  const deviceCity = useJobsDeviceCity(isGuest ? null : (user?._id || user?.id));
  const [cities, setCities] = useState(QUICK_CITIES.slice(1));
  const [manualCity, setManualCity] = useState(null);
  const [showCities, setShowCities] = useState(false);
  const [citySearch, setCitySearch] = useState("");
  const supportedCity = (value) => cities.find((entry) => entry.value === String(value || "").trim().toLowerCase())?.value || "";
  const unconfirmedKarachi = supportedCity(user?.city) === "karachi" && !user?.cityConfirmedAt
    && !(new Date(user?.createdAt).getTime() >= Date.parse("2026-11-24T14:20:54+05:00"));
  const profileCity = isGuest || unconfirmedKarachi ? "" : supportedCity(user?.city);
  const city = manualCity ?? (supportedCity(deviceCity) || profileCity);
  const cityLabel = cities.find((entry) => entry.value === city)?.label || "All cities";
  useEffect(() => {
    const controller = new AbortController();
    axios.get(`${API_URL}/public/cities`, { signal: controller.signal }).then(({ data }) => {
      if (Array.isArray(data?.cities) && data.cities.length) setCities(data.cities);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  const [optimizing, setOptimizing] = useState(false);
  const [skillGapVisible, setSkillGapVisible] = useState(false);
  const [skillGapData, setSkillGapData] = useState({ missingSkills: [], message: "" });
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const scope = 'pakistan';
  const [showFilters, setShowFilters] = useState(false);
  const [draftFilters, setDraftFilters] = useState(DEFAULT_FILTERS);
  const [myApplications, setMyApplications] = useState([]);
  const [token, setToken] = useState(null);
  const { requireAccount } = useGuestGate();
  const [appliedJobIds, setAppliedJobIds] = useState(new Set());

  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [totalJobsCount, setTotalJobsCount] = useState(0);


  // ✅ NEW: WebView state
  const [webViewVisible, setWebViewVisible] = useState(false);
  const [webViewUrl, setWebViewUrl] = useState(null);
  const [webViewTitle, setWebViewTitle] = useState('');

  const jobsRequest = useRef(null);
  const [loadMoreError, setLoadMoreError] = useState(false);

  useEffect(() => { loadAuthData(); }, []);

  const loadAuthData = async () => {
    try {
      const storedToken = await AsyncStorage.getItem("token");
      if (storedToken) setToken(storedToken);
    } catch (err) { console.log("Error loading auth data:", err); }
  };

  const fetchJobs = useCallback(async (pageNum = 1, shouldAppend = false) => {
    const cleanPage = typeof pageNum === 'number' && !isNaN(pageNum) ? pageNum : 1;
    const cleanAppend = typeof shouldAppend === 'boolean' ? shouldAppend : false;
    if (cleanAppend && jobsRequest.current) return;
    jobsRequest.current?.abort();
    const controller = new AbortController();
    jobsRequest.current = controller;

    if (cleanPage === 1) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }
    setError(false);
    setLoadMoreError(false);

    try {
      let queryString = `page=${cleanPage}&limit=30&scope=${scope}`;
      if (city) queryString += `&city=${encodeURIComponent(city)}`;
      if (search) queryString += `&search=${encodeURIComponent(search)}`;
      if (filters.isTdc) queryString += `&isExternal=false`;
      Object.entries(filters).forEach(([key, value]) => {
        if (value && key !== "datePosted" && key !== "isTdc" && (key !== "type" || value !== "All")) {
          queryString += `&${key}=${encodeURIComponent(value)}`;
        }
      });

      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const requestUrl = filters.isTdc
        ? `${API_URL}/public/tdc?${queryString}`
        : `${API_URL}/public/all?${queryString}`;
      const response = await axios.get(requestUrl, { headers, timeout: 10000, signal: controller.signal });
      if (controller.signal.aborted) return;
      const data = response.data;
      let jobsData = Array.isArray(data?.jobs) ? data.jobs.filter((job) => job && typeof job === "object") : [];
      const total = Number(data?.total) || 0;

      if (filters.datePosted && filters.datePosted !== "all") {
        const now = new Date();
        jobsData = jobsData.filter(job => {
          const jobDate = new Date(job.createdAt);
          const diffHours = (now - jobDate) / (1000 * 60 * 60);
          switch (filters.datePosted) {
            case "24h": return diffHours <= 24;
            case "week": return diffHours <= 168;
            case "month": return diffHours <= 720;
            default: return true;
          }
        });
      }

      setJobs(prev => {
        const combined = cleanAppend ? [...prev, ...jobsData] : jobsData;
        const seen = new Set();
        const unique = combined.filter(j => {
          if (!j._id) return true;
          if (seen.has(j._id)) return false;
          seen.add(j._id);
          return true;
        });
        return unique;
      });

      setPage(cleanPage);
      setTotalJobsCount(total);
      setHasMore(cleanPage < (Number(data?.totalPages) || Math.ceil(total / 30)));
    } catch {
      if (controller.signal.aborted) return;
      if (cleanAppend) {
        setLoadMoreError(true);
      } else {
        setError(true);
        setJobs([]);
      }
    } finally {
      if (jobsRequest.current === controller) {
        jobsRequest.current = null;
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    }
  }, [city, filters, search, token]);

  const fetchMyApplications = async () => {
    if (!token) return;
    try {
      const response = await axios.get(`${API_URL}/my-applications`, { headers: { Authorization: `Bearer ${token}` } });
      const applications = Array.isArray(response.data) ? response.data : [];
      setMyApplications(applications);
      setAppliedJobIds(new Set(applications.map(app => app.jobId?._id).filter(Boolean)));
    } catch (err) { console.log("Error fetching applications:", err); }
  };

  useEffect(() => {
    setLoading(true);
    setPage(1);
    setJobs([]);
    setHasMore(true);
    const delayDebounceFn = setTimeout(() => {
      fetchJobs(1, false);
      // a job search (2+ letters): Meta Search, at most once a day, never the words (consent first, in metaEvents)
      if (search.trim().length >= 2) { try { Promise.resolve(metaEvents.searched("job")).catch(() => {}); } catch { /* nothing to do */ } }
    }, search.trim() ? 250 : 0);
    return () => {
      clearTimeout(delayDebounceFn);
      const active = jobsRequest.current;
      jobsRequest.current = null;
      active?.abort();
    };
  }, [search, filters, fetchJobs]);

  useEffect(() => { if (token) fetchMyApplications(); }, [token]);

  // back from JobApplicationForm after the server confirmed the application (utils/careerNav.backToJobsList):
  // the job shows "Applied" at once, then the statuses reload

  // Older job notifications can open the applications screen from this route.
  // the old TDC careers list (TDCCareers) → { tdc: true }: this list, TDC jobs only
  const openApplications = route?.params?.openApplications;
  useEffect(() => {
    if (!openApplications) return;
    navigation.navigate("JobApplications");
    navigation.setParams({ openApplications: undefined });
  }, [openApplications]);
  const tdcOnly = route?.params?.tdc;
  useEffect(() => {
    if (!tdcOnly) return;
    setFilters((f) => ({ ...f, isTdc: true }));
    navigation.setParams({ tdc: undefined });
  }, [tdcOnly]);

  const appliedJobId = route?.params?.appliedJobId;
  useEffect(() => {
    if (!appliedJobId) return;
    setAppliedJobIds((prev) => new Set(prev).add(String(appliedJobId)));
    if (token) fetchMyApplications();
    navigation.setParams({ appliedJobId: undefined });
  }, [appliedJobId]);

  const onRefresh = () => { setRefreshing(true); fetchJobs(1, false); if (token) fetchMyApplications(); };

  // Rows are memoised (CareerCard): stable callbacks and renderItem, so a parent render no
  // longer re-renders every visible job card
  // a job opens full screen (JobDetails: details, "your match", Apply / Applied / Closed)
  const openJob = useStableCallback((job) => openJobDetails(navigation, job));
  const locationPress = useStableCallback((job) => handleLocationPress(job));
  const optimizeJob = useStableCallback((job) => handleOptimizeResumeFlow(job));
  const renderJob = useCallback(({ item }) => (
    <CareerCard
      item={item}
      onPress={openJob}
      onLocationPress={locationPress}
      hasApplied={appliedJobIds.has(item._id)}
      isRecommended={item.isRecommended || item.matchPercentage >= 50}
      onOptimizePress={optimizeJob}
    />
  ), [openJob, locationPress, optimizeJob, appliedJobIds]);

  const handleOptimizeResumeFlow = async (job) => {
    if (!token) {
      requireAccount();
      return;
    }

    const resumeToOptimize = resumes.find(r => r.isPrimary) || resumes[0];
    if (!resumeToOptimize) {
      Alert.alert("No Resume Found", "Please create or upload a resume first in the Resume Dashboard.");
      return;
    }

    try {
      setOptimizing(true);
      const fitResult = await checkResumeFit(resumeToOptimize._id, job._id);

      if (!fitResult.meetsRequirements) {
        setOptimizing(false);
        setSkillGapData({
          missingSkills: fitResult.missingSkills || [],
          message: `your expertise are not that much for this role to apply this role you need to enhance your skills`
        });
        setSkillGapVisible(true);
        return;
      }

      const tailored = await optimizeResume(resumeToOptimize._id, {
        jobId: job._id,
        jobTitle: job.title,
        jobDescription: job.description || `Target role: ${job.title}`
      });

      if (!tailored) throw new Error('AI tailoring returned empty results.');

      const html = await resumeHtmlWithFonts(tailored, tailored.template || 'modern_ats', tailored.customStyles || {});
      const { uri } = await Print.printToFileAsync({ html, base64: false });

      const firstName = (tailored.personalInfo?.firstName || 'User').trim().replace(/[^a-zA-Z0-9]/g, '_');
      const lastName = (tailored.personalInfo?.lastName || 'Resume').trim().replace(/[^a-zA-Z0-9]/g, '_');
      const fileName = `${firstName}_${lastName}_Optimized_Resume.pdf`;
      const fileUri = FileSystem.documentDirectory + fileName;

      await FileSystem.copyAsync({ from: uri, to: fileUri });
      setOptimizing(false);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/pdf',
          dialogTitle: `${firstName} ${lastName} Optimized Resume`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        Alert.alert('✅ Success', `Optimized resume saved as: ${fileName}`);
      }

    } catch (error) {
      console.error('Career optimization flow error:', error);
      setOptimizing(false);
      Alert.alert('❌ Error', plainError(error, "Failed to optimize resume. Please try again."));
    }
  };

  // ✅ NEW: Open external URL in WebView modal
  const openInWebView = (url, title) => {
    const formatted = formatUrl(url);
    if (!formatted) {
      Alert.alert('Invalid Link', 'This job does not have a valid application URL.');
      return;
    }
    setWebViewUrl(formatted);
    setWebViewTitle(title || 'Application');
    setWebViewVisible(true);
  };

  // ✅ NEW: Location tap → open exact map location
  const handleLocationPress = (job) => {
    const mapUrl = buildLocationUrl(job.location);
    if (!mapUrl) {
      Alert.alert('No Location', 'This job does not have a location set.');
      return;
    }
    Linking.canOpenURL(mapUrl)
      .then((supported) => {
        if (supported) {
          Linking.openURL(mapUrl);
        } else {
          // Fallback: open in in-app WebView
          openInWebView(mapUrl, job.location);
        }
      })
      .catch(() => openInWebView(mapUrl, job.location));
  };

  const hasFilters = Object.keys(DEFAULT_FILTERS).some((key) => filters[key] !== DEFAULT_FILTERS[key]);
  const openFilters = () => {
    Keyboard.dismiss();
    setShowCities(false);
    setDraftFilters(filters);
    setShowFilters(true);
  };

  const filteredData = jobs;

  // Daily Drop / push → navigate('Career', { openJobId }) opens that job
  useOpenFromParams('openJobId', async (id) => {
    const job = jobs.find((j) => String(j._id) === String(id));
    openJobDetails(navigation, job || String(id));
    return true;
  }, !loading);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />

      {/* ===== HEADER ===== */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn} accessibilityRole="button" accessibilityLabel="back">
          <Ionicons name="chevron-back" size={22} color={T.ink} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.headerTitle} accessibilityRole="header">jobs<Text style={{ color: T.yellow }}>.</Text></Text>
          <Text style={styles.headerSub}>Discover jobs and internships</Text>
        </View>
        <TouchableOpacity style={[styles.headerBtn, styles.applicationsButton]} accessibilityRole="button" accessibilityLabel="My applications" onPress={() => {
          navigation.navigate("JobApplications");
        }}>
          <Ionicons name="document-text-outline" size={22} color={T.ink} />
          {myApplications.length > 0 && <View style={styles.headerBadge}><Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.headerBadgeText}>{myApplications.length > 99 ? "99+" : myApplications.length}</Text></View>}
        </TouchableOpacity>
      </View>

      {/* ===== SEARCH BAR ===== */}
      <View style={styles.searchWrapper}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={T.textFaint} />
          <TextInput style={styles.searchInput} placeholder="Search job title, company, or skill" placeholderTextColor={T.textFaint} value={search} onChangeText={setSearch} accessibilityLabel="search jobs" returnKeyType="search" />
          {search.length > 0 && <TouchableOpacity onPress={() => setSearch("")} hitSlop={8} accessibilityRole="button" accessibilityLabel="clear search"><Ionicons name="close-circle" size={18} color={T.textFaint} /></TouchableOpacity>}
          <TouchableOpacity onPress={openFilters} style={styles.filterIcon} accessibilityRole="button" accessibilityLabel="job filters">
            <Ionicons name="options-outline" size={20} color={T.ink} />
            {hasFilters && <View style={styles.filterDot} />}
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.browseRow}>
        <Text accessibilityRole="header" style={styles.browseTitle}>{filters.isTdc ? "Easy apply" : "All jobs"}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`City, ${cityLabel}`}
          accessibilityState={{ expanded: showCities }} style={styles.cityTrigger}
          onPress={() => { Keyboard.dismiss(); setCitySearch(""); setShowCities((open) => !open); }}>
          <Ionicons name="location-outline" size={17} color={T.ink} />
          <Text numberOfLines={1} style={styles.cityLabel}>{cityLabel}</Text>
          <Ionicons name={showCities ? "chevron-up" : "chevron-down"} size={16} color={T.textMuted} />
        </TouchableOpacity>
      </View>
      {showCities && (
        <View style={styles.cityDropdown}>
          <View style={styles.citySearch}>
            <Ionicons name="search" size={17} color={T.textMuted} />
            <TextInput style={styles.searchInput} placeholder="Search cities" placeholderTextColor={T.textFaint}
              accessibilityLabel="Search cities" value={citySearch} onChangeText={setCitySearch} />
          </View>
          <FlatList data={[QUICK_CITIES[0], ...cities].filter(({ label }) => label.toLowerCase().includes(citySearch.trim().toLowerCase()))}
            keyExtractor={({ value }) => value} keyboardShouldPersistTaps="handled" style={styles.cityOptions}
            ListEmptyComponent={<Text style={[styles.loadingText, { padding: 16 }]}>No matching cities</Text>}
            renderItem={({ item }) => (
              <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: city === item.value }}
                style={[styles.cityOption, city === item.value && styles.cityOptionSelected]}
                onPress={() => { Keyboard.dismiss(); setManualCity(item.value); setShowCities(false); }}>
                <Text style={styles.cityLabel}>{item.label}</Text>
                {city === item.value && <Ionicons name="checkmark" color={T.ink} size={19} />}
              </TouchableOpacity>
            )} />
        </View>
      )}

      {/* ===== CONTENT ===== */}
      {loading ? (
        <View style={styles.centerSection}><LoadingRing size="large" /><Text style={styles.loadingText}>loading jobs...</Text></View>
      ) : error ? (
        <View style={styles.centerSection}>
          <MaterialCommunityIcons name="wifi-off" size={50} color={T.textFaint} />
          <Text style={styles.errorTitle}>connection error</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => fetchJobs(1, false)}><View style={styles.retryGradient}><Text style={styles.retryText}>retry</Text></View></TouchableOpacity>
        </View>
      ) : (
        <View style={styles.listWrap}>
          <FlatList
            data={filteredData}
            renderItem={renderJob}
            keyExtractor={(item, index) => item._id || `${item.title}-${index}`}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[T.yellow]} tintColor={T.yellow} />}
            initialNumToRender={10}
            maxToRenderPerBatch={15}
            windowSize={5}
            removeClippedSubviews={Platform.OS === 'android'}
            ListFooterComponent={
              loadingMore ? (
                <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                  <LoadingRing size="small" />
                  <Text style={{ marginTop: 8, fontSize: 13, color: T.textMuted, fontFamily: F.bodySemi }}>loading more listings...</Text>
                </View>
              ) : hasMore ? (
                <TouchableOpacity
                  style={styles.showMoreButton}
                  onPress={() => fetchJobs(page + 1, true)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="sparkles" size={16} color={T.ink} />
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.showMoreButtonText}>
                    {loadMoreError ? "Try loading more again" : "Load more jobs"}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={T.ink} />
                </TouchableOpacity>
              ) : null
            }
            ListHeaderComponent={(
              <View>
                {filteredData.length > 0 && (
              <View style={styles.listHeader}>
                <Text style={styles.resultCount}>{totalJobsCount} jobs found</Text>
                {filters.datePosted !== "all" && <View style={styles.activeFilterBadge}><Text style={styles.activeFilterText}>{filters.datePosted === "24h" ? "Past 24h" : filters.datePosted === "week" ? "Past week" : "Past month"}</Text></View>}
              </View>
                )}
              </View>
            )}
            ListEmptyComponent={city && !hasMore ? (
              <View style={styles.topTabsWrapper}>
                <Text style={styles.loadingText}>No matching jobs in {cities.find((entry) => entry.value === city)?.label}.</Text>
                <View style={[styles.topTabsContainer, { marginTop: 10, flexWrap: "wrap" }]}>
                  <TouchableOpacity style={styles.topTabChip} onPress={() => setManualCity("")}><Text style={styles.topTabChipText}>See all cities</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.topTabChip} onPress={() => { setManualCity(""); setFilters((previous) => ({ ...previous, locationType: "Remote" })); }}><Text style={styles.topTabChipText}>Browse remote jobs</Text></TouchableOpacity>
                </View>
              </View>
            ) : <View style={styles.emptyState}><MaterialCommunityIcons name="briefcase-search-outline" size={46} color={T.textFaint} /><Text style={styles.emptyStateText}>No jobs found</Text></View>}
          />
        </View>
      )}

      <FilterModal
        visible={showFilters}
        filters={draftFilters}
        setFilters={setDraftFilters}
        onClose={() => setShowFilters(false)}
        onApply={() => { setFilters(draftFilters); setShowFilters(false); }}
        onClear={() => setDraftFilters(DEFAULT_FILTERS)}
      />
      {/* ✅ NEW: In-app WebView for external job applications */}
      <WebViewModal
        visible={webViewVisible}
        url={webViewUrl}
        title={webViewTitle}
        onClose={() => {
          setWebViewVisible(false);
          setWebViewUrl(null);
          setWebViewTitle('');
        }}
      />

      {/* Optimizing Overlay Modal */}
      {/* progress overlay, no close button: back does nothing while it runs */}
      <Modal visible={optimizing} transparent animationType="fade" onRequestClose={() => {}}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ backgroundColor: T.card, padding: 24, borderRadius: 16, alignItems: 'center', width: width * 0.8 }}>
            <LoadingRing size="large" />
            <Text style={{ marginTop: 16, fontSize: 16, fontFamily: F.bodyBold, color: T.ink }}>optimizing resume...</Text>
            <Text style={{ marginTop: 6, fontSize: 12, color: T.textFaint, textAlign: 'center' }}>AI is customizing your resume achievements & profile for this role.</Text>
          </View>
        </View>
      </Modal>

      {/* Skill Gap Custom Alert Modal */}
      <Modal visible={skillGapVisible} transparent animationType="fade" onRequestClose={() => setSkillGapVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ backgroundColor: T.card, borderRadius: 20, width: '100%', maxWidth: 360, overflow: 'hidden', borderWidth: 1.5, borderColor: T.yellow }}>
            <View style={{ backgroundColor: T.ink, paddingVertical: 20, alignItems: 'center', justifyContent: 'center' }}>
              <MaterialCommunityIcons name="alert-decagram" size={48} color={T.yellow} />
              <Text style={{ color: T.white, fontSize: 18, fontFamily: F.heading, marginTop: 8 }}>skill gap warning</Text>
            </View>
            <View style={{ padding: 24 }}>
              <Text style={{ fontSize: 14, color: T.ink, lineHeight: 22, textAlign: 'center', marginBottom: 16 }}>
                your expertise are not that much for this role to apply this role you need to enhance your skills{' '}
                <Text style={{ fontFamily: F.bodyBold, color: T.ink }}>{skillGapData.missingSkills.join(', ') || 'key required skills'}</Text>
                {' '}and then your chances of selection could increase
              </Text>
              <TouchableOpacity
                style={{ backgroundColor: T.yellow, paddingVertical: 12, borderRadius: 12, alignItems: 'center', marginTop: 8 }}
                onPress={() => setSkillGapVisible(false)}
              >
                <Text style={{ color: T.ink, fontFamily: F.bodyBold, fontSize: 14 }}>i will enhance them!</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>


    </SafeAreaView>
  );
};


// ==================== COMPLETE STYLES ====================
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.paper },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8, backgroundColor: T.paper },
  headerBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: T.card, borderWidth: 1, borderColor: T.line, justifyContent: 'center', alignItems: 'center', position: 'relative' },
  applicationsButton: { backgroundColor: T.yellow, borderColor: T.yellow },
  browseRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginHorizontal: 16, marginTop: 12 },
  browseTitle: { flex: 1, fontSize: 21, fontFamily: F.heading, color: T.ink },
  cityTrigger: { flexDirection: "row", alignItems: "center", gap: 7, maxWidth: "58%", minHeight: 44, borderRadius: 15, paddingHorizontal: 12, backgroundColor: T.yellowSoft, borderWidth: 1, borderColor: T.line },
  cityLabel: { flexShrink: 1, fontSize: 14, fontFamily: F.bodySemi, color: T.ink },
  cityDropdown: { marginHorizontal: 16, marginTop: 8, backgroundColor: T.card, borderRadius: 17, borderWidth: 1, borderColor: T.line, padding: 8 },
  citySearch: { flexDirection: "row", alignItems: "center", backgroundColor: T.sand, borderRadius: 11, minHeight: 42, paddingHorizontal: 10, marginBottom: 5 },
  cityOptions: { maxHeight: 170 },
  cityOption: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 12, borderRadius: 9 },
  cityOptionSelected: { backgroundColor: T.yellowSoft },
  easyApplyChip: { flexDirection: "row", alignItems: "center", gap: 5 },
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontSize: 26, fontFamily: F.heading, letterSpacing: -0.6, color: T.ink },
  headerSub: { fontSize: 12.5, color: T.textMuted, fontFamily: F.body, marginTop: 0 },
  headerBadge: { position: 'absolute', top: -4, right: -4, backgroundColor: T.yellow, width: 18, height: 18, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },
  headerBadgeText: { color: T.ink, fontSize: 9, fontFamily: F.bodyBold },
  searchWrapper: { paddingHorizontal: 14, marginTop: 8, marginBottom: 4 },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: T.card, borderRadius: 14, paddingHorizontal: 12, minHeight: 54, borderWidth: 1, borderColor: T.line },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, fontFamily: F.body, color: T.ink },
  filterIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', position: 'relative', marginLeft: 6, borderRadius: 12, backgroundColor: T.yellowSoft },
  filterDot: { position: 'absolute', top: 3, right: 3, width: 7, height: 7, borderRadius: 4, backgroundColor: T.ink },
  listWrap: { flex: 1 },
  listContainer: { padding: 14, paddingBottom: 30 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingHorizontal: 4 },
  resultCount: { fontSize: 12, color: T.textFaint, fontFamily: F.bodyMedium },
  activeFilterBadge: { backgroundColor: T.yellowSoft, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  activeFilterText: { fontSize: 10, color: T.yellow, fontFamily: F.bodySemi },
  card: { backgroundColor: T.card, borderRadius: 20, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: T.line, position: 'relative' },
  appliedBanner: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.successBg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, zIndex: 1, borderWidth: 1, borderColor: T.success },
  appliedBannerText: { fontSize: 10, fontFamily: F.bodyBold, color: T.success },
  cardCompHeader: { marginBottom: 10, marginTop: 4 },
  companyNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  companyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: T.yellow },
  companyNameText: { flexShrink: 1, fontSize: 13, fontFamily: F.bodyBold, color: T.textMuted },
  jobTitle: { fontSize: 17, fontFamily: F.bodyBold, color: T.ink, lineHeight: 22 },
  departmentText: { fontSize: 12, color: T.textFaint, fontFamily: F.bodySemi, marginTop: 2 },
  badgeRow: { flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  tdcBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: T.ink, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  tdcBadgeText: { fontSize: 9, color: T.yellow, fontFamily: F.bodyBold },
  externalBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: T.sand, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: T.ink },
  externalBadgeText: { fontSize: 9, color: T.ink, fontFamily: F.bodyBold },
  typeBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.yellowSoft, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: T.line },
  typeBadgeText: { fontSize: 10, color: T.ink, fontFamily: F.bodyBold },
  expBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.sand, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: T.sand },
  expBadgeText: { fontSize: 10, color: T.ink, fontFamily: F.bodyBold },
  locTypeBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.successBg, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: T.success },
  locTypeBadgeText: { fontSize: 10, color: T.success, fontFamily: F.bodyBold },
  infoRow: { flexDirection: 'row', marginBottom: 6, flexWrap: 'wrap', gap: 14 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  metaText: { fontSize: 12, color: T.textMuted, fontFamily: F.bodyMedium, flexShrink: 1 },
  metaTextLink: { color: T.yellow, fontFamily: F.bodyBold, textDecorationLine: 'underline' },
  skillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, marginBottom: 8 },
  skillBadge: { backgroundColor: T.sand, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: T.line },
  skillText: { fontSize: 10, color: T.textMuted, fontFamily: F.bodySemi },
  tagRow: { flexDirection: 'row', gap: 6, marginTop: 6 },
  urgentBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.dangerBg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  urgentText: { fontSize: 9, fontFamily: F.bodyBold, color: T.danger },
  featuredBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.yellowSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  featuredText: { fontSize: 9, fontFamily: F.bodyBold, color: T.yellow },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: T.line, paddingTop: 10, marginTop: 8 },
  viewDetailsLabel: { fontSize: 12, fontFamily: F.bodyBold, color: T.ink },
  centerSection: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  loadingText: { marginTop: 10, fontSize: 13, fontFamily: F.body, color: T.textFaint },
  errorTitle: { marginTop: 10, fontSize: 16, fontFamily: F.bodyBold, color: T.ink },
  retryBtn: { marginTop: 16, borderRadius: 12, overflow: 'hidden' },
  retryGradient: { paddingHorizontal: 24, paddingVertical: 10, backgroundColor: T.ink },
  retryText: { color: T.white, fontFamily: F.bodyBold, fontSize: 13 },
  emptyState: { alignItems: 'center', paddingVertical: 40 },
  emptyStateText: { fontSize: 14, fontFamily: F.bodySemi, color: T.ink, marginTop: 8 },
  filterModalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: T.overlay },
  filterModalContent: { backgroundColor: T.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: height * 0.7 },
  modalDragHandle: { width: 40, height: 5, backgroundColor: T.sand, borderRadius: 3, alignSelf: 'center', marginBottom: 16 },
  closeXButton: { position: 'absolute', top: 12, right: 16, zIndex: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: T.sand, justifyContent: 'center', alignItems: 'center' },
  filterModalTitle: { fontSize: 18, fontFamily: F.headingBold, color: T.ink, marginBottom: 16 },
  filterGroup: { marginBottom: 16 },
  filterLabel: { fontSize: 13, fontFamily: F.bodyBold, color: T.ink, marginBottom: 8 },
  filterOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: T.line, backgroundColor: T.sand },
  filterChipActive: { backgroundColor: T.yellow, borderColor: T.yellow },
  filterChipText: { fontSize: 12, color: T.textMuted, fontFamily: F.bodyMedium },
  filterChipTextActive: { color: T.ink, fontFamily: F.bodyBold },
  filterActions: { flexDirection: 'row', gap: 10, marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: T.line },
  clearFiltersBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: T.line },
  clearFiltersText: { fontFamily: F.bodySemi, color: T.textFaint, fontSize: 13 },
  applyFiltersBtn: { flex: 1, borderRadius: 12, overflow: 'hidden' },
  applyFiltersGradient: { paddingVertical: 12, alignItems: 'center', backgroundColor: T.yellow },
  applyFiltersText: { color: T.ink, fontFamily: F.bodyBold, fontSize: 13 },
  applyModalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: T.overlay },
  applyModalContent: { backgroundColor: T.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: height * 0.9, paddingTop: 8 },
  applyModalHeader: { alignItems: 'center', marginBottom: 16, paddingTop: 8 },
  applyModalCompany: { fontSize: 13, fontFamily: F.bodyBold, color: T.yellow, marginBottom: 4 },
  applyModalJobTitle: { fontSize: 20, fontFamily: F.heading, color: T.ink, textAlign: 'center', lineHeight: 26 },
  applyModalJobMeta: { fontSize: 13, color: T.textFaint, fontFamily: F.bodySemi, marginTop: 4 },
  applyModalMetaRow: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' },
  applyModalMetaBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.sand, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, borderWidth: 1, borderColor: T.line },
  applyModalMetaText: { fontSize: 11, color: T.textMuted, fontFamily: F.bodySemi },
  applyModalSalary: { fontSize: 14, color: T.yellow, fontFamily: F.bodyBold, marginTop: 6 },
  applyModalExp: { fontSize: 13, color: T.textMuted, fontFamily: F.bodySemi, marginTop: 6, marginLeft: 12 },
  locTypeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  locTypeText: { fontSize: 12, color: T.yellow, fontFamily: F.bodySemi },
  locationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: T.yellowSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.line,
    marginTop: 10,
    maxWidth: '100%',
  },
  locationChipText: {
    fontSize: 12,
    color: T.ink,
    fontFamily: F.bodyBold,
    flexShrink: 1,
  },
  statusBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14, marginBottom: 12, marginHorizontal: 20, borderWidth: 1, borderColor: T.line },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  statusBannerTitle: { fontSize: 11, color: T.textFaint, fontFamily: F.bodySemi },
  statusBannerStatus: { fontSize: 14, fontFamily: F.bodyBold },
  statusBadgeLarge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  statusBadgeLargeText: { fontSize: 11, fontFamily: F.bodyBold },
  interviewBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: T.yellowSoft, padding: 14, borderRadius: 14, marginBottom: 12, marginHorizontal: 20, borderWidth: 1, borderColor: T.line },
  interviewBannerIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: T.yellowSoft, justifyContent: 'center', alignItems: 'center' },
  interviewBannerTitle: { fontSize: 12, fontFamily: F.bodyBold, color: T.ink },
  interviewBannerDate: { fontSize: 11, color: T.yellow, fontFamily: F.bodySemi, marginTop: 2 },
  applicationInfoBox: { backgroundColor: T.sand, padding: 12, borderRadius: 12, marginTop: 10, width: '100%', borderWidth: 1, borderColor: T.line },
  applicationInfoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 6 },
  applicationInfoText: { fontSize: 12, fontFamily: F.body, color: T.textMuted, flex: 1, lineHeight: 18 },
  detailSection: { marginBottom: 16, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: T.line },
  sectionHeading: { fontSize: 14, fontFamily: F.bodyBold, color: T.ink, marginBottom: 10 },
  descriptionText: { fontSize: 13, fontFamily: F.body, color: T.textMuted, lineHeight: 20 },
  tailorBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 14, borderRadius: 14, backgroundColor: T.yellowSoft, marginTop: 12 },
  tailorBtnText: { fontSize: 13.5, fontFamily: F.bodySemi, color: T.ink },
  detailItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
  detailItemText: { fontSize: 13, fontFamily: F.body, color: T.textMuted, flex: 1, lineHeight: 18 },
  benefitsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  benefitItem: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.yellowSoft, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: T.line },
  benefitItemText: { fontSize: 11, color: T.textMuted, fontFamily: F.bodySemi },
  skillsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  skillBadgeLarge: { backgroundColor: T.sand, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: T.line },
  skillBadgeLargeText: { fontSize: 11, color: T.textMuted, fontFamily: F.bodySemi },
  companyInfoText: { fontSize: 13, color: T.ink, fontFamily: F.bodySemi, marginBottom: 4 },
  companyLink: { fontSize: 12, fontFamily: F.body, color: T.ink, textDecorationLine: 'underline' },
  formSection: { marginTop: 8 },
  formRequiredNote: { fontSize: 11, color: T.danger, fontFamily: F.bodySemi, marginBottom: 12 },
  formLabel: { fontSize: 12, fontFamily: F.bodyBold, color: T.ink, marginBottom: 5, marginTop: 8 },
  formInput: { borderWidth: 1, borderColor: T.line, borderRadius: 12, padding: 12, fontSize: 13, fontFamily: F.body, marginBottom: 4, backgroundColor: T.sand, color: T.ink },
  formInputError: { borderColor: T.danger, backgroundColor: T.dangerBg },
  formTextArea: { height: 100, textAlignVertical: 'top' },
  formRow: { flexDirection: 'row', gap: 10 },
  formHalf: { flex: 1 },
  errorText: { fontSize: 10, color: T.danger, fontFamily: F.bodySemi, marginBottom: 6, marginLeft: 4 },
  resumeBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: T.line, borderStyle: 'dashed', marginBottom: 4, backgroundColor: T.sand },
  resumeBtnError: { borderColor: T.danger, backgroundColor: T.dangerBg },
  resumeBtnText: { fontSize: 13, color: T.textMuted, fontFamily: F.bodyMedium, flex: 1 },
  resumeSize: { fontSize: 10, fontFamily: F.body, color: T.textFaint, marginTop: 2 },
  progressBar: { height: 4, backgroundColor: T.sand, borderRadius: 2, marginBottom: 10, overflow: 'hidden', position: 'relative' },
  progressFill: { height: '100%', backgroundColor: T.yellow, borderRadius: 2 },
  progressText: { position: 'absolute', top: -16, right: 0, fontSize: 10, fontFamily: F.body, color: T.textFaint },
  submitBtn: { borderRadius: 14, overflow: 'hidden', marginBottom: 10, marginTop: 8 },
  submitBtnGradient: { height: 50, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: T.ink },
  submitBtnText: { color: T.white, fontSize: 14, fontFamily: F.bodyBold },
  modalButtonRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  shareBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 44, borderRadius: 12, borderWidth: 1, borderColor: T.line, gap: 6 },
  shareBtnText: { fontFamily: F.bodyBold, color: T.ink, fontSize: 13 },
  cancelBtn: { flex: 1, height: 44, borderRadius: 12, backgroundColor: T.paper, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: T.line },
  cancelBtnText: { fontFamily: F.bodyBold, color: T.textFaint, fontSize: 13 },
  expiredBanner: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: T.dangerBg,
    borderWidth: 1,
    borderColor: T.danger,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    zIndex: 10,
  },
  expiredBannerText: { color: T.danger, fontSize: 10, fontFamily: F.bodyBold },
  optimizeCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.yellowSoft,
    borderWidth: 1,
    borderColor: T.yellow,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 10,
    marginBottom: 4,
    marginHorizontal: 4,
  },
  optimizeCardBtnText: { color: T.ink, fontSize: 12, fontFamily: F.bodyBold, marginLeft: 6 },
  matchBadge: { height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: T.yellowSoft, justifyContent: 'center' },
  matchBadgeText: { fontFamily: F.bodyBold, fontSize: 11.5, color: T.ink },

  // Segmented control (Career design)
  topTabsWrapper: { paddingVertical: 10, paddingHorizontal: 16, backgroundColor: T.paper },
  topTabsContainer: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 24,
    backgroundColor: T.lineSoft,
    alignItems: 'center',
  },
  topTabChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 20,
  },
  topTabChipText: { fontSize: 14, fontFamily: F.bodySemi, color: T.ink },
  showMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: T.yellow,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 14,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 28,
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  showMoreButtonText: { color: T.ink, fontSize: 14, fontFamily: F.bodyBold, letterSpacing: 0.3 },
});

export default Career;