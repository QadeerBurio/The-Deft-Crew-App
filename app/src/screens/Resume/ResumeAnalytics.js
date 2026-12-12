// app/src/screens/Resume/ResumeAnalyticsScreen.js
import LoadingRing from "../../ui/LoadingRing";
import React, { useState, useContext, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  Alert,
  Share,
  StatusBar,
  Animated,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ResumeContext } from '../../context/ResumeContext';
import { AuthContext } from '../../context/AuthContext';
import { useGuestGate } from '../../guest/GuestGate';
import { LinearGradient } from "../../ui/FlatGradient"; // flat fills, no gradients (design system)
import { LineChart, PieChart } from 'react-native-chart-kit';

import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import ScreenHeader from "../../ui/ScreenHeader";
const { width } = Dimensions.get('window');

const ResumeAnalyticsScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const { resumeId } = route.params || {};
  const { user, isGuest } = useContext(AuthContext);
  const { requireAccount } = useGuestGate();
  const { resumes, currentResume, loading, getAnalytics, updateResume } = useContext(ResumeContext);

  const [resume, setResume] = useState(null);
  const [analytics, setAnalytics] = useState({
    views: 0,
    downloads: 0,
    shares: 0,
    applications: 0,
    viewHistory: [],
    skillMatch: 0,
    completeness: 0,
    strength: 0,
    improvements: [],
  });
  const [selectedPeriod, setSelectedPeriod] = useState('week');
  const [isLoading, setIsLoading] = useState(true);
  
  // Animation values
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;

  // Entrance animation
  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  useEffect(() => {
    if (resumeId) {
      const found = resumes.find(r => r._id === resumeId);
      if (found) {
        setResume(found);
        loadAnalytics(found._id);
      }
    } else if (resumes.length > 0) {
      setResume(resumes[0]);
      loadAnalytics(resumes[0]._id);
    }
  }, [resumeId, resumes]);

  const loadAnalytics = async (id) => {
    try {
      setIsLoading(true);
      const data = await getAnalytics(id);
      if (data) {
        setAnalytics(data);
      }
    } catch (error) {
      console.error('Load analytics error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const getPeriodData = () => {
    const periods = {
      week: analytics.viewHistory?.slice(-7) || [],
      month: analytics.viewHistory?.slice(-30) || [],
      year: analytics.viewHistory?.slice(-365) || [],
    };
    return periods[selectedPeriod] || periods.month;
  };

  const chartConfig = {
    backgroundColor: T.card,
    backgroundGradientFrom: T.ink,
    backgroundGradientTo: T.ink,
    decimalPlaces: 0,
    color: (opacity = 1) => `rgba(249, 195, 73, ${opacity})`,
    labelColor: (opacity = 1) => `rgba(255, 255, 255, ${opacity})`,
    style: {
      borderRadius: 16,
    },
    propsForDots: {
      r: '6',
      strokeWidth: '2',
      stroke: T.yellow,
    },
    propsForLabels: {
      fontSize: 10,
    },
  };

  const renderLineChart = () => {
    const data = getPeriodData();
    if (data.length === 0) {
      return (
        <View style={styles.noDataContainer}>
          <Ionicons name="bar-chart-outline" size={40} color={T.textFaint} />
          <Text style={styles.noDataText}>no view data available</Text>
          <Text style={styles.noDataSubtext}>Views will appear here once your resume gets traffic</Text>
        </View>
      );
    }

    const chartData = {
      labels: data.map((_, i) => {
        if (i % Math.max(1, Math.floor(data.length / 5)) === 0 || i === data.length - 1) {
          const d = new Date(_.date);
          return `${d.getMonth() + 1}/${d.getDate()}`;
        }
        return '';
      }),
      datasets: [{
        data: data.map(d => d.views || 0),
        color: (opacity = 1) => `rgba(249, 195, 73, ${opacity})`,
        strokeWidth: 2,
      }],
    };

    return (
      <LineChart
        data={chartData}
        width={width - 48}
        height={200}
        chartConfig={chartConfig}
        bezier
        style={styles.chart}
        withInnerLines={false}
        withOuterLines={false}
        withVerticalLabels={true}
        withHorizontalLabels={true}
      />
    );
  };

  const renderPieChart = () => {
    const pieData = [
      {
        name: 'Views',
        population: analytics.views || 1,
        color: T.yellow,
        legendFontColor: T.ink,
        legendFontSize: 12,
      },
      {
        name: 'Downloads',
        population: analytics.downloads || 1,
        color: T.success,
        legendFontColor: T.ink,
        legendFontSize: 12,
      },
      {
        name: 'Shares',
        population: analytics.shares || 1,
        color: '#4A90D9',
        legendFontColor: T.ink,
        legendFontSize: 12,
      },
      {
        name: 'Applications',
        population: analytics.applications || 1,
        color: '#9B59B6',
        legendFontColor: T.ink,
        legendFontSize: 12,
      },
    ];

    const hasData = pieData.some(item => item.population > 1);
    if (!hasData) {
      return (
        <View style={styles.noDataContainer}>
          <Ionicons name="pie-chart-outline" size={40} color={T.textFaint} />
          <Text style={styles.noDataText}>no engagement data yet</Text>
          <Text style={styles.noDataSubtext}>Start sharing your resume to see engagement</Text>
        </View>
      );
    }

    return (
      <PieChart
        data={pieData}
        width={width - 48}
        height={200}
        chartConfig={{
          color: (opacity = 1) => `rgba(0, 0, 0, ${opacity})`,
        }}
        accessor="population"
        backgroundColor="transparent"
        paddingLeft="15"
        absolute
        hasLegend={true}
      />
    );
  };

  const StatCard = ({ icon, title, value, color, subtitle }) => (
    <View style={[styles.statCard, { borderLeftColor: color }]}>
      <View style={styles.statHeader}>
        <View style={[styles.statIconContainer, { backgroundColor: color + '20' }]}>
          <Ionicons name={icon} size={18} color={color} />
        </View>
        <Text style={styles.statTitle}>{title}</Text>
      </View>
      <Text style={styles.statValue}>{value}</Text>
      {subtitle && <Text style={styles.statSubtitle}>{subtitle}</Text>}
    </View>
  );

  const ImprovementCard = ({ improvement }) => (
    <View style={[
      styles.improvementCard,
      { 
        borderLeftColor: improvement.priority === 'high' ? T.danger : 
                         improvement.priority === 'medium' ? T.yellow: T.ink 
      }
    ]}>
      <View style={styles.improvementHeader}>
        <Text style={styles.improvementTitle}>{improvement.title}</Text>
        <View style={[
          styles.priorityBadge,
          { 
            backgroundColor: improvement.priority === 'high' ? T.danger : 
                             improvement.priority === 'medium' ? T.yellow: T.ink 
          }
        ]}>
          <Text style={styles.priorityText}>{improvement.priority}</Text>
        </View>
      </View>
      <Text style={styles.improvementDescription}>{improvement.description}</Text>
    </View>
  );

  const handleExportReport = async () => {
    if (!requireAccount()) return;
    try {
      const reportData = `
📊 Resume Analytics Report
===========================

Resume: ${resume?.personalInfo?.firstName || ''} ${resume?.personalInfo?.lastName || ''}
Completeness: ${analytics.completeness || 0}%
Strength Score: ${analytics.strength || 0}%

📈 Engagement Stats:
- Views: ${analytics.views || 0}
- Downloads: ${analytics.downloads || 0}
- Shares: ${analytics.shares || 0}
- Applications: ${analytics.applications || 0}

🎯 Skills Match: ${analytics.skillMatch || 0}%

📝 Improvements Needed:
${analytics.improvements?.map(i => `- ${i.title}: ${i.description}`).join('\n') || 'None - Your resume looks great!'}
      `;

      const result = await Share.share({
        message: reportData,
        title: `Analytics Report - ${resume?.personalInfo?.firstName || ''}`,
      });

      if (result.action === Share.sharedAction) {
        Alert.alert('Success', 'Report shared successfully!');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to export report');
    }
  };

  if (isLoading || loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <View style={styles.loadingContainer}>
          <LoadingRing size="large" />
          <Text style={styles.loadingText}>loading analytics...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
      
      <Animated.View 
        style={[
          styles.container,
          {
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }]
          }
        ]}
      >
        <ScrollView 
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Header */}
          <ScreenHeader title="analytics" onBack={() => navigation.goBack()} right={
              <>
                <TouchableOpacity onPress={handleExportReport} style={styles.shareButton}>
                              <Ionicons name="share-outline" size={22} color={T.yellow} />
                            </TouchableOpacity>
              </>
            } />

          {/* Resume Info */}
          <View style={styles.resumeInfoCard}>
            <LinearGradient
              colors={[T.ink, T.ink, T.yellow]}
              style={styles.resumeInfoGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            >
              <Text style={styles.resumeInfoName}>
                {resume?.personalInfo?.firstName || 'Your'} Resume
              </Text>
              <Text style={styles.resumeInfoTitle}>
                performance overview
              </Text>
              <View style={styles.resumeInfoBadges}>
                <View style={styles.resumeInfoBadge}>
                  <Ionicons name="calendar-outline" size={12} color={T.yellow} />
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.resumeInfoBadgeText}>
                    Last 30 days
                  </Text>
                </View>
                <View style={[styles.resumeInfoBadge, styles.resumeInfoBadgeGold]}>
                  <Ionicons name="stats-chart-outline" size={12} color={T.ink} />
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.resumeInfoBadgeText, styles.resumeInfoBadgeTextGold]}>
                    live
                  </Text>
                </View>
              </View>
            </LinearGradient>
          </View>

          {/* Quick Stats */}
          <View style={styles.quickStats}>
            <View style={styles.quickStat}>
              <Text style={styles.quickStatValue}>{analytics.completeness || 0}%</Text>
              <Text style={styles.quickStatLabel}>completeness</Text>
              <View style={styles.quickStatBar}>
                <View 
                  style={[
                    styles.quickStatBarFill, 
                    { width: `${Math.min(analytics.completeness || 0, 100)}%` }
                  ]} 
                />
              </View>
            </View>
            <View style={styles.quickStatDivider} />
            <View style={styles.quickStat}>
              <Text style={[styles.quickStatValue, { color: T.success }]}>
                {analytics.strength || 0}%
              </Text>
              <Text style={styles.quickStatLabel}>strength</Text>
              <View style={styles.quickStatBar}>
                <View 
                  style={[
                    styles.quickStatBarFill, 
                    { width: `${Math.min(analytics.strength || 0, 100)}%`, backgroundColor: T.success }
                  ]} 
                />
              </View>
            </View>
            <View style={styles.quickStatDivider} />
            <View style={styles.quickStat}>
              <Text style={[styles.quickStatValue, { color: T.ink }]}>
                {analytics.skillMatch || 0}%
              </Text>
              <Text style={styles.quickStatLabel}>skill match</Text>
              <View style={styles.quickStatBar}>
                <View 
                  style={[
                    styles.quickStatBarFill, 
                    { width: `${Math.min(analytics.skillMatch || 0, 100)}%`, backgroundColor: T.ink }
                  ]} 
                />
              </View>
            </View>
          </View>

          {/* Stats Grid */}
          <View style={styles.statsGrid}>
            <StatCard
              icon="eye-outline"
              title="Views"
              value={analytics.views || 0}
              color={T.yellow}
              subtitle="Total views"
            />
            <StatCard
              icon="download-outline"
              title="Downloads"
              value={analytics.downloads || 0}
              color={T.success}
              subtitle="PDF downloads"
            />
            <StatCard
              icon="share-outline"
              title="Shares"
              value={analytics.shares || 0}
              color={T.ink}
              subtitle="Times shared"
            />
            <StatCard
              icon="briefcase-outline"
              title="Applications"
              value={analytics.applications || 0}
              color={T.ink}
              subtitle="Jobs applied"
            />
          </View>

          {/* Views Chart */}
          <View style={styles.chartContainer}>
            <View style={styles.chartHeader}>
              <View style={styles.chartTitleContainer}>
                <Ionicons name="trending-up-outline" size={18} color={T.yellow} />
                <Text style={styles.chartTitle}>views over time</Text>
              </View>
              <View style={styles.periodSelector}>
                {['week', 'month', 'year'].map((period) => (
                  <TouchableOpacity
                    key={period}
                    style={[
                      styles.periodButton,
                      selectedPeriod === period && styles.periodButtonActive,
                    ]}
                    onPress={() => setSelectedPeriod(period)}
                  >
                    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[
                      styles.periodButtonText,
                      selectedPeriod === period && styles.periodButtonTextActive,
                    ]}>
                      {period.charAt(0).toUpperCase() + period.slice(1)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={styles.chartWrapper}>
              {renderLineChart()}
            </View>
          </View>

          {/* Distribution Chart */}
          <View style={styles.pieChartContainer}>
            <View style={styles.pieChartHeader}>
              <Ionicons name="pie-chart-outline" size={18} color={T.yellow} />
              <Text style={styles.chartTitle}>engagement distribution</Text>
            </View>
            <View style={styles.pieChartWrapper}>
              {renderPieChart()}
            </View>
          </View>

          {/* Improvements */}
          <View style={styles.improvementsContainer}>
            <View style={styles.improvementsHeader}>
              <View style={styles.improvementsTitleContainer}>
                <Ionicons name="bulb-outline" size={18} color={T.yellow} />
                <Text style={styles.improvementsTitle}>suggested improvements</Text>
              </View>
              <View style={styles.improvementsCountBadge}>
                <Text style={styles.improvementsCount}>
                  {analytics.improvements?.length || 0}
                </Text>
              </View>
            </View>
            {analytics.improvements && analytics.improvements.length > 0 ? (
              analytics.improvements.map((improvement, index) => (
                <ImprovementCard key={index} improvement={improvement} />
              ))
            ) : (
              <View style={styles.noImprovements}>
                <LinearGradient
                  colors={[T.yellow, T.success]}
                  style={styles.noImprovementsIcon}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                >
                  <Ionicons name="checkmark-circle" size={40} color={T.white} />
                </LinearGradient>
                <Text style={styles.noImprovementsText}>
                  your resume looks great!
                </Text>
                <Text style={styles.noImprovementsSubtext}>
                  No improvements needed at this time
                </Text>
              </View>
            )}
          </View>

          <View style={styles.bottomSpacer} />
        </ScrollView>
      </Animated.View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: T.sand,
  },
  container: {
    flex: 1,
    backgroundColor: T.sand,
    marginTop:40
  },
  scrollContent: {
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
  },
  bottomSpacer: {
    height: Platform.OS === 'ios' ? 20 : 10,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: T.textMuted,
    fontSize: 14, fontFamily: F.body,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 4 : 8,
    paddingBottom: 12,
    backgroundColor: T.card,
    borderBottomWidth: 1,
    borderBottomColor: T.line,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: F.headingBold,
    color: T.ink,
  },
  shareButton: {
    backgroundColor: T.ink,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  resumeInfoCard: {
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  resumeInfoGradient: {
    padding: 20,
  },
  resumeInfoName: {
    fontSize: 20,
    fontFamily: F.headingBold,
    color: T.white,
  },
  resumeInfoTitle: {
    fontSize: 14, fontFamily: F.body,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 2,
  },
  resumeInfoBadges: {
    flexDirection: 'row',
    marginTop: 10,
  },
  resumeInfoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginRight: 8,
  },
  resumeInfoBadgeGold: {
    backgroundColor: T.yellow,
  },
  resumeInfoBadgeText: {
    fontSize: 11, fontFamily: F.body,
    color: T.white,
    marginLeft: 4,
  },
  resumeInfoBadgeTextGold: {
    color: T.ink,
  },
  quickStats: {
    flexDirection: 'row',
    backgroundColor: T.card,
    marginHorizontal: 16,
    marginVertical: 16,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: T.line,
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  quickStat: {
    flex: 1,
    alignItems: 'center',
  },
  quickStatValue: {
    fontSize: 22,
    fontFamily: F.heading,
    color: T.yellow,
  },
  quickStatLabel: {
    fontSize: 12, fontFamily: F.body,
    color: T.textMuted,
    marginTop: 2,
  },
  quickStatBar: {
    width: '80%',
    height: 3,
    backgroundColor: T.sand,
    borderRadius: 2,
    marginTop: 6,
    overflow: 'hidden',
  },
  quickStatBarFill: {
    height: '100%',
    backgroundColor: T.yellow,
    borderRadius: 2,
  },
  quickStatDivider: {
    width: 1,
    backgroundColor: T.sand,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 14,
  },
  statCard: {
    width: '48%',
    backgroundColor: T.card,
    borderRadius: 16,
    padding: 14,
    margin: '1%',
    borderLeftWidth: 3,
    borderWidth: 1,
    borderColor: T.line,
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  statHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  statIconContainer: {
    width: 28,
    height: 28,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 6,
  },
  statTitle: {
    fontSize: 12, fontFamily: F.body,
    color: T.textMuted,
  },
  statValue: {
    fontSize: 24,
    fontFamily: F.heading,
    color: T.ink,
  },
  statSubtitle: {
    fontSize: 11, fontFamily: F.body,
    color: T.textFaint,
    marginTop: 2,
  },
  chartContainer: {
    backgroundColor: T.ink,
    marginHorizontal: 16,
    marginVertical: 8,
    borderRadius: 16,
    padding: 16,
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  chartTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  chartTitle: {
    fontSize: 15,
    fontFamily: F.bodySemi,
    color: T.white,
    marginLeft: 8,
  },
  chartWrapper: {
    alignItems: 'center',
  },
  periodSelector: {
    flexDirection: 'row',
  },
  periodButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginLeft: 4,
  },
  periodButtonActive: {
    backgroundColor: T.yellow,
  },
  periodButtonText: {
    fontSize: 11, fontFamily: F.body,
    color: 'rgba(255,255,255,0.6)',
  },
  periodButtonTextActive: {
    color: T.ink,
    fontFamily: F.bodySemi,
  },
  chart: {
    borderRadius: 12,
    marginVertical: 8,
  },
  pieChartContainer: {
    backgroundColor: T.card,
    marginHorizontal: 16,
    marginVertical: 8,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: T.line,
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  pieChartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  pieChartWrapper: {
    alignItems: 'center',
  },
  improvementsContainer: {
    backgroundColor: T.card,
    marginHorizontal: 16,
    marginVertical: 8,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: T.line,
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  improvementsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  improvementsTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  improvementsTitle: {
    fontSize: 16,
    fontFamily: F.bodySemi,
    color: T.ink,
    marginLeft: 8,
  },
  improvementsCountBadge: {
    backgroundColor: T.sand,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  improvementsCount: {
    fontSize: 12,
    color: T.textMuted,
    fontFamily: F.bodyMedium,
  },
  improvementCard: {
    padding: 12,
    backgroundColor: T.sand,
    borderRadius: 12,
    marginBottom: 8,
    borderLeftWidth: 3,
    borderWidth: 1,
    borderColor: T.line,
  },
  improvementHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  improvementTitle: {
    fontSize: 14,
    fontFamily: F.bodyMedium,
    color: T.ink,
  },
  priorityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  priorityText: {
    fontSize: 10,
    color: T.white,
    fontFamily: F.bodySemi,
    textTransform: 'none',
  },
  improvementDescription: {
    fontSize: 13, fontFamily: F.body,
    color: T.textMuted,
    lineHeight: 18,
  },
  noImprovements: {
    alignItems: 'center',
    paddingVertical: 30,
  },
  noImprovementsIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  noImprovementsText: {
    fontSize: 18,
    fontFamily: F.headingBold,
    color: T.ink,
    marginTop: 12,
  },
  noImprovementsSubtext: {
    fontSize: 13, fontFamily: F.body,
    color: T.textFaint,
    marginTop: 4,
  },
  noDataContainer: {
    height: 150,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  noDataText: {
    fontSize: 14, fontFamily: F.body,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 8,
  },
  noDataSubtext: {
    fontSize: 12, fontFamily: F.body,
    color: 'rgba(255,255,255,0.4)',
    marginTop: 4,
    textAlign: 'center',
  },
});

export default ResumeAnalyticsScreen;