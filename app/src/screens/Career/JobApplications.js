import LoadingRing from "../../ui/LoadingRing";
import React, { useContext, useEffect, useRef, useState } from "react";
import { Alert, Animated, Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, TouchableWithoutFeedback, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import axios from "axios";
import CareerApplications from "../../components/CareerApplications";
import { BASE_URL } from "../../api/api";
import { careerEnabled } from "../../api/careerApi";
import { AuthContext } from "../../context/AuthContext";
import { color as T, font as F } from "../../theme/tokens";
import { copyToClipboard } from "../../utils/clipboard";

const COLORS = { warning: "#9A6200", info: "#2563A8", success: T.success, purple: "#7451A4", error: "#AA3434", muted: T.textMuted };

// ==================== INTERVIEW DETAILS MODAL ====================
const InterviewDetailsModal = ({ visible, interview, onClose }) => {
  const scaleAnim = useRef(new Animated.Value(0.9)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, { toValue: 1, friction: 5, tension: 40, useNativeDriver: true }),
        Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
    } else {
      scaleAnim.setValue(0.9);
      fadeAnim.setValue(0);
    }
  }, [fadeAnim, scaleAnim, visible]);

  if (!interview) return null;

  const addToCalendar = () => {
    const date = new Date(interview.interviewDate);
    const endDate = new Date(date.getTime() + 3600000);
    const title = encodeURIComponent(`TDC Interview: ${interview.jobId?.title}`);
    const details = encodeURIComponent(interview.interviewNotes || "Interview via TDC Careers");
    const location = encodeURIComponent(interview.meetingLink || "Online");
    Linking.openURL(`https://calendar.google.com/calendar/r/eventedit?text=${title}&dates=${date.toISOString().replace(/-|:|\.\d+/g, '')}/${endDate.toISOString().replace(/-|:|\.\d+/g, '')}&details=${details}&location=${location}`);
  };

  const joinMeeting = () => {
    if (interview.meetingLink) {
      Linking.canOpenURL(interview.meetingLink).then(supported => {
        if (supported) Linking.openURL(interview.meetingLink);
        else Alert.alert("Error", "Cannot open meeting link");
      });
    } else {
      Alert.alert("No Meeting Link", "The interviewer hasn't provided a meeting link yet.");
    }
  };

  const copyMeetingLink = async () => {
    if (interview.meetingLink) {
      await copyToClipboard(interview.meetingLink, { title: "Copied!", message: "Meeting link copied to clipboard" });
    }
  };

  const getMeetingPlatform = () => {
    if (!interview.meetingLink) return "Not specified";
    if (interview.meetingLink.includes("zoom")) return "Zoom";
    if (interview.meetingLink.includes("meet.google")) return "Google Meet";
    if (interview.meetingLink.includes("teams.microsoft")) return "Microsoft Teams";
    if (interview.meetingLink.includes("skype")) return "Skype";
    return "Online Meeting";
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.interviewModalOverlay}>
        <TouchableWithoutFeedback onPress={onClose}><View style={styles.interviewModalBackdrop} /></TouchableWithoutFeedback>
        <Animated.View style={[styles.interviewModalContent, { opacity: fadeAnim, transform: [{ scale: scaleAnim }] }]}>
          <View style={styles.interviewModalHandle} />

          <TouchableOpacity style={styles.closeXButton} onPress={onClose}>
            <Ionicons name="close" size={24} color={T.ink} />
          </TouchableOpacity>

          <View style={styles.interviewModalHeader}>
            <View style={styles.interviewModalIcon}>
              <MaterialCommunityIcons name="calendar-clock" size={28} color={T.yellow} />
            </View>
            <Text style={styles.interviewModalTitle}>interview scheduled</Text>
            <Text style={styles.interviewModalSubtitle}>{interview.jobId?.companyName || interview.jobId?.department}</Text>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.interviewDetailCard}>
              <View style={styles.interviewDetailRow}>
                <View style={styles.interviewDetailIcon}><Ionicons name="briefcase-outline" size={18} color={T.yellow} /></View>
                <View style={{ flex: 1 }}><Text style={styles.interviewDetailLabel}>position</Text><Text style={styles.interviewDetailValue}>{interview.jobId?.title}</Text></View>
              </View>
              <View style={styles.interviewDetailRow}>
                <View style={styles.interviewDetailIcon}><Ionicons name="calendar-outline" size={18} color={T.yellow} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.interviewDetailLabel}>date & time</Text>
                  <Text style={styles.interviewDetailValue}>{new Date(interview.interviewDate).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>
                </View>
              </View>
              <View style={styles.interviewDetailRow}>
                <View style={styles.interviewDetailIcon}><Ionicons name="videocam-outline" size={18} color={T.yellow} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.interviewDetailLabel}>meeting platform</Text>
                  <Text style={styles.interviewDetailValue}>{getMeetingPlatform()}</Text>
                  {interview.meetingLink && (
                    <TouchableOpacity onPress={copyMeetingLink} style={styles.copyLinkBtn}>
                      <Text style={styles.interviewLink} numberOfLines={1}>{interview.meetingLink}</Text>
                      <Ionicons name="copy-outline" size={14} color={T.yellow} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              {interview.interviewNotes && (
                <View style={styles.interviewDetailRow}>
                  <View style={styles.interviewDetailIcon}><Ionicons name="document-text-outline" size={18} color={T.yellow} /></View>
                  <View style={{ flex: 1 }}><Text style={styles.interviewDetailLabel}>notes</Text><Text style={styles.interviewNotes}>{interview.interviewNotes}</Text></View>
                </View>
              )}
            </View>
            <View style={styles.interviewActions}>
              <TouchableOpacity style={styles.interviewActionBtn} onPress={addToCalendar}>
                <View style={styles.interviewActionGradient}>
                  <Ionicons name="calendar" size={18} color={T.yellow} />
                  <Text style={styles.interviewActionText}>calendar</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.interviewJoinBtn, !interview.meetingLink && styles.interviewJoinBtnDisabled]} onPress={joinMeeting}>
                <View style={[styles.interviewJoinGradient, !interview.meetingLink && styles.interviewJoinGradientDisabled]}>
                  <Ionicons name="videocam" size={18} color={interview.meetingLink ? T.white : T.textFaint} />
                  <Text style={[styles.interviewJoinText, !interview.meetingLink && styles.interviewJoinTextDisabled]}>join</Text>
                </View>
              </TouchableOpacity>
            </View>
          </ScrollView>
          <TouchableOpacity style={styles.interviewCloseBtn} onPress={onClose}><Text style={styles.interviewCloseText}>close</Text></TouchableOpacity>
        </Animated.View>
      </View>
    </Modal>
  );
};

// timeline (FLAG_CAREER_TIMELINE): the hiring timeline (CareerApplications: answer interviews and offers, withdraw);
// otherwise the classic list
function ApplicationCards({ applications, onInterviewPress }) {
  const getStatusColor = (status) => {
    switch (status?.toLowerCase()) {
      case "pending": return COLORS.warning;
      case "reviewed": return COLORS.info;
      case "shortlisted": return COLORS.success;
      case "interview": return COLORS.purple;
      case "rejected": return COLORS.error;
      case "hired": return T.success;
      default: return COLORS.muted;
    }
  };

  const getStatusLabel = (status) => {
    switch (status?.toLowerCase()) {
      case "pending": return "Pending";
      case "reviewed": return "Reviewed";
      case "shortlisted": return "Shortlisted";
      case "interview": return "Interview";
      case "rejected": return "Not Selected";
      case "hired": return "Hired";
      default: return status || "Unknown";
    }
  };

  if (!applications.length) {
    return (
      <View style={styles.emptyState}>
        <Ionicons name="document-text-outline" size={32} color={T.textMuted} />
        <Text style={styles.emptyStateText}>No applications yet</Text>
        <Text style={styles.supporting}>Jobs you apply for in tdc will appear here.</Text>
      </View>
    );
  }
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
      {applications.map((app) => (
        <TouchableOpacity key={app._id} activeOpacity={0.9} onPress={() => app.interviewDate ? onInterviewPress(app) : null}>
          <View style={styles.applicationCard}>
            <View style={styles.appHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.appJobTitle}>{app.jobId?.title}</Text>
                <Text style={styles.appCompany}>{app.jobId?.companyName || app.jobId?.department}</Text>
              </View>
              <View style={[styles.appStatus, { backgroundColor: getStatusColor(app.status) + "20" }]}>
                <Text style={[styles.appStatusText, { color: getStatusColor(app.status) }]}>{getStatusLabel(app.status)}</Text>
              </View>
            </View>
            <View style={styles.appDetails}>
              <Text style={styles.appDetail}><Ionicons name="location-outline" size={12} /> {app.jobId?.location}</Text>
              <Text style={styles.appDetail}><Ionicons name="cash-outline" size={12} /> {app.jobId?.salary || "Competitive"}</Text>
              <Text style={styles.appDate}>Applied: {new Date(app.appliedAt).toLocaleDateString()}</Text>
            </View>
            {app.interviewDate && (
              <View style={styles.interviewInfo}>
                <View style={styles.interviewInfoInner}>
                  <Ionicons name="calendar" size={14} color={T.yellow} />
                  <Text style={styles.interviewText}>Interview: {new Date(app.interviewDate).toLocaleDateString()} at {new Date(app.interviewDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                  <Ionicons name="chevron-forward" size={14} color={T.yellow} />
                </View>
              </View>
            )}
          </View>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

export default function JobApplications({ navigation }) {
  const { token } = useContext(AuthContext) || {};
  const [applications, setApplications] = useState([]);
  const [interview, setInterview] = useState(null);
  const [timeline, setTimeline] = useState(false);
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setStatus("loading");
    async function load() {
      try {
        const useTimeline = await careerEnabled();
        if (controller.signal.aborted) return;
        setTimeline(useTimeline);
        if (!useTimeline) {
          const { data } = await axios.get(`${BASE_URL}/jobs/my-applications`, {
            signal: controller.signal,
            headers: { Authorization: `Bearer ${token}` },
          });
          if (controller.signal.aborted) return;
          setApplications(Array.isArray(data) ? data : []);
        }
        setStatus("ready");
      } catch {
        if (!controller.signal.aborted) setStatus("error");
      }
    }
    load();
    return () => controller.abort();
  }, [token, attempt]);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.pageHeader}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" style={styles.back}
          onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate("Career")}>
          <Ionicons name="chevron-back" size={23} color={T.ink} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={styles.title}>My applications</Text>
          <Text style={styles.supporting}>Track your applications and interviews</Text>
        </View>
      </View>
      {status === "loading" ? <LoadingRing style={{ marginTop: 28 }} /> :
        status === "error" ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateText}>Couldn?t load applications</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry" style={styles.back} onPress={() => setAttempt((n) => n + 1)}>
              <Ionicons name="refresh" size={22} color={T.ink} />
            </TouchableOpacity>
          </View>
        ) : timeline ? (
          <ScrollView contentContainerStyle={styles.list}><CareerApplications /></ScrollView>
        ) : <ApplicationCards applications={applications} onInterviewPress={setInterview} />}
      <InterviewDetailsModal visible={!!interview} interview={interview} onClose={() => setInterview(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: T.paper },
  pageHeader: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderBottomWidth: 1, borderBottomColor: T.line },
  back: { width: 44, height: 44, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: T.yellowSoft },
  title: { fontFamily: F.heading, fontSize: 25, color: T.ink },
  supporting: { fontFamily: F.body, fontSize: 13, color: T.textMuted },
  list: { padding: 16, paddingBottom: 28 },
  emptyState: { margin: 16, padding: 24, alignItems: "center", gap: 10, backgroundColor: T.card, borderRadius: 20, borderWidth: 1, borderColor: T.line },
  emptyStateText: { fontFamily: F.bodyBold, fontSize: 16, color: T.ink },
  closeXButton: { position: 'absolute', top: 12, right: 16, zIndex: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: T.sand, justifyContent: 'center', alignItems: 'center' },
  applicationCard: { backgroundColor: T.card, borderRadius: 18, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: T.line },
  appHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  appJobTitle: { fontSize: 14, fontFamily: F.bodyBold, color: T.ink },
  appCompany: { fontSize: 11, fontFamily: F.body, color: T.textFaint, marginTop: 2 },
  appStatus: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  appStatusText: { fontSize: 9, fontFamily: F.bodyBold },
  appDetails: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  appDetail: { fontSize: 11, fontFamily: F.body, color: T.textMuted },
  appDate: { fontSize: 10, fontFamily: F.body, color: T.textFaint },
  interviewInfo: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: T.line },
  interviewInfoInner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: T.yellowSoft, padding: 8, borderRadius: 8 },
  interviewText: { fontSize: 11, color: T.yellow, fontFamily: F.bodySemi, flex: 1 },
  interviewModalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: T.overlay },
  interviewModalBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  interviewModalContent: { backgroundColor: T.card, borderRadius: 24, padding: 20, width: '90%', maxWidth: 400, maxHeight: '80%' },
  interviewModalHandle: { width: 40, height: 5, backgroundColor: T.sand, borderRadius: 3, alignSelf: 'center', marginBottom: 16 },
  interviewModalHeader: { alignItems: 'center', marginBottom: 16 },
  interviewModalIcon: { width: 56, height: 56, borderRadius: 20, backgroundColor: T.yellowSoft, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
  interviewModalTitle: { fontSize: 18, fontFamily: F.heading, color: T.ink },
  interviewModalSubtitle: { fontSize: 12, fontFamily: F.body, color: T.textFaint, marginTop: 2 },
  interviewDetailCard: { backgroundColor: T.sand, borderRadius: 14, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: T.line },
  interviewDetailRow: { flexDirection: 'row', marginBottom: 12, alignItems: 'flex-start' },
  interviewDetailIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: T.yellowSoft, justifyContent: 'center', alignItems: 'center', marginRight: 10 },
  interviewDetailLabel: { fontSize: 10, color: T.textFaint, fontFamily: F.bodySemi, marginBottom: 2 },
  interviewDetailValue: { fontSize: 13, color: T.ink, fontFamily: F.bodyMedium },
  copyLinkBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  interviewLink: { fontSize: 11, fontFamily: F.body, color: T.yellow, textDecorationLine: 'underline', flex: 1 },
  interviewNotes: { fontSize: 12, fontFamily: F.body, color: T.textMuted, lineHeight: 16 },
  interviewActions: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  interviewActionBtn: { flex: 1, borderRadius: 12, overflow: 'hidden' },
  interviewActionGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, backgroundColor: T.yellowSoft, borderRadius: 12, borderWidth: 1, borderColor: T.line },
  interviewActionText: { fontFamily: F.bodySemi, color: T.yellow, fontSize: 12 },
  interviewJoinBtn: { flex: 1, borderRadius: 12, overflow: 'hidden' },
  interviewJoinBtnDisabled: { opacity: 0.5 },
  interviewJoinGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, backgroundColor: T.yellow, borderRadius: 12 },
  interviewJoinGradientDisabled: { backgroundColor: T.sand },
  interviewJoinText: { fontFamily: F.bodySemi, color: T.white, fontSize: 12 },
  interviewJoinTextDisabled: { color: T.textFaint },
  interviewCloseBtn: { paddingVertical: 10, alignItems: 'center', borderTopWidth: 1, borderTopColor: T.line },
  interviewCloseText: { fontFamily: F.bodySemi, color: T.textFaint, fontSize: 13 },
});
