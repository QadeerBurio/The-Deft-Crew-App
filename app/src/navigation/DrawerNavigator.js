// The-Deft-Crew-App/app/src/navigation/DrawerNavigator.js

import React, {
  useState,
  useRef,
  useContext,
  useEffect,
  useCallback,
  memo,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  TouchableOpacity,
  TextInput,
  Animated,
  Easing,
  Dimensions,
  StatusBar,
  ActivityIndicator,
  BackHandler,
  Platform,
} from 'react-native';
import {
  createDrawerNavigator,
  DrawerContentScrollView,
} from '@react-navigation/drawer';
import { createStackNavigator } from '@react-navigation/stack';
import { screenBoundary } from "../ui/ErrorBoundary"; // fix/app-batch1: a crash stays on its screen
import { createNativeStackNavigator } from '@react-navigation/native-stack'; // Q-3a (nativeStackDrawer)
import { knownFlag } from '../api/appFlags';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import {
  CommonActions,
  useNavigation,
  useFocusEffect,
  useNavigationState,
} from '@react-navigation/native';
import * as Haptics from 'expo-haptics';

// ---------- CONTEXT ----------
import { AuthContext } from '../context/AuthContext';
import { useGuestGate } from '../guest/GuestGate';
import { accountOnly } from '../guest';
import TabNavigator from './TabNavigator';
import { useHeaderVisibility } from './useHeaderVisibility';
import { useEngagement } from '../engagement/hooks/useEngagement';
import { color as T, font as F, MAX_FONT_SCALE } from '../theme/tokens';

// ---------- SCREENS ----------
import EventTicket from '../screens/Events/EventTicket';
import BrandOffersScreen from '../screens/BrandOffersScreen';
import ProfileScreenBase from '../screens/ProfileScreen';
const ProfileScreen = accountOnly(ProfileScreenBase, { title: "profile", line: "sign up for your student card, discounts and points.", showBack: false });
import University from '../screens/University';
import ProfileDetailsBase from '../screens/ProfileDetailsScreen';
const ProfileDetails = accountOnly(ProfileDetailsBase, { title: "profile" });
import Brands from '../screens/Brands';
import SurpriseBoxesBase from '../screens/SurpriseBoxes';
const SurpriseBoxes = accountOnly(SurpriseBoxesBase, { title: "surprise boxes" }); // FLAG_SURPLUS_BOXES, from the Discounts area
import ContactUs from '../components/ContactUs';
import PointsScreen from '../components/Points';
import WhyPointsScreen from '../components/WhyPoints';
import HowItWorksScreen from '../components/HowItsWorks';
import AboutScreen from '../components/AboutScreen';
import TermsScreen from '../components/Terms';
import PrivacyScreen from '../components/Privacy';
import DisclaimerScreen from '../components/Disclaimer';
import FAQScreen from '../components/FAQ';
import CardBase from '../components/Card';
const Card = accountOnly(CardBase, { title: "membership card" });
import NotificationModal from '../components/NotificationModal';
import Career from '../components/Career';
// a job, full screen, and its apply form ("ApplicationForm" is the scholarship form): utils/careerNav.js
import JobDetails from '../screens/Career/JobDetails';
import JobApplicationFormBase from '../screens/Career/JobApplicationForm';
import ResumeStudioBase from '../screens/Resume/ResumeStudio';
const ResumeStudio = accountOnly(ResumeStudioBase, { title: "resume studio" }); // FLAG_RESUME_STUDIO_V2, from a job's details
// old job route names (pushes already sent, installed-app notifications): replaced by the jobs list / JobDetails
import JobRouteRedirect from '../screens/Career/JobRouteRedirect';
import ExchangeScreen from '../components/ExchangeScreen';
// feat/admissions (flag admissionsV1): one admission call; saved admissions + scholarships by deadline
import AdmissionDetailScreen from '../admissions/AdmissionDetailScreen';
import SavedDeadlinesScreen from '../admissions/SavedDeadlinesScreen';
import ApplicationFormBase from '../components/ApplicationForm';
const ApplicationForm = accountOnly(ApplicationFormBase, { title: "apply" });
const JobApplicationForm = accountOnly(JobApplicationFormBase, { title: "apply" });
import BookingScreenBase from '../components/BookingScreen';
const BookingScreen = accountOnly(BookingScreenBase, { title: "booking" });
import PaymentScreenBase from '../components/PaymentScreen';
const PaymentScreen = accountOnly(PaymentScreenBase, { title: "payment" });
import Social from '../screens/Social/Social';
import ChatDetailScreenBase from '../screens/Social/ChatDetails';
const ChatDetailScreen = accountOnly(ChatDetailScreenBase, { title: "chat" });
import MessagesScreenBase from '../screens/Social/MessageScreen';
const MessagesScreen = accountOnly(MessagesScreenBase, { title: "messages" });
import NotificationScreenBase from '../screens/Social/NotificationScreen';
// N-4: "Notifications" is the one inbox with the unifiedInbox flag, the social list without it (NotificationsRoute)
import NotificationsRouteBase from '../notifications/NotificationsRoute';
const NotificationScreen = accountOnly(NotificationsRouteBase, { title: "notifications" });
const SocialNotificationScreen = accountOnly(NotificationScreenBase, { title: "notifications" });
import UserProfileBase from '../screens/Social/UserProfile';
const UserProfile = accountOnly(UserProfileBase, { title: "profile" });
import TravelingScreen from '../components/TravellingScreen';
import SettingsScreenBase from '../screens/Social/SettingItem';
const SettingsScreen = accountOnly(SettingsScreenBase, { title: "settings" });
import EditProfileScreenBase from '../screens/Social/EditProfileScreen';
const EditProfileScreen = accountOnly(EditProfileScreenBase, { title: "edit profile" });
import Events from '../screens/Events/Events';
import YourAccountBase from '../screens/Social/YourAccount';
const YourAccount = accountOnly(YourAccountBase, { title: "your account" });
import SecurityAndAccessBase from '../screens/Social/SecurityAnd Access';
const SecurityAndAccess = accountOnly(SecurityAndAccessBase, { title: "security" });
import PrivacyAndSafety from '../screens/Social/PrivacyAndSafety';
import HelpCenter from '../screens/Social/HelpCenter';
import PostDetailScreenBase from '../screens/Social/PostDetailScreen';
const PostDetailScreen = accountOnly(PostDetailScreenBase, { title: "post" });
import MyDiscountScreenBase from '../screens/MyDiscountScreen';
const MyDiscountScreen = accountOnly(MyDiscountScreenBase, { title: "my discounts" });
import ProfileStack from './ProfileStack';
import { drawerSwipeOff } from './routes';
import Home from '../screens/Home';
import Explore from '../screens/Explore';
import DashboardBase from '../screens/skillshare/Dashboard';
const Dashboard = accountOnly(DashboardBase, { title: "my skillshare" });
import CreateListingScreenBase from '../screens/skillshare/CreateListingScreen';
const CreateListingScreen = accountOnly(CreateListingScreenBase, { title: "new listing" });
import ListingDetailScreen from '../screens/skillshare/ListingDetailScreen';
import SelectListingTypeScreenBase from '../screens/skillshare/SelectListingTypeScreen';
const SelectListingTypeScreen = accountOnly(SelectListingTypeScreenBase, { title: "new listing" });
import CreateOfferScreenBase from '../screens/skillshare/CreateOfferScreen';
const CreateOfferScreen = accountOnly(CreateOfferScreenBase, { title: "make an offer" });
import ManageOffersScreenBase from '../screens/skillshare/ManageOffersScreen';
const ManageOffersScreen = accountOnly(ManageOffersScreenBase, { title: "offers" });
import MyOffersScreenBase from '../screens/skillshare/MyOffersScreen';
const MyOffersScreen = accountOnly(MyOffersScreenBase, { title: "my offers" });
import MyListingsScreenBase from '../screens/skillshare/MyListingDetails';
const MyListingsScreen = accountOnly(MyListingsScreenBase, { title: "my listings" });
import MatchChatScreenBase from '../screens/skillshare/MatchChatScreen';
const MatchChatScreen = accountOnly(MatchChatScreenBase, { title: "chat" });
import InquiryChatScreenBase from '../screens/skillshare/InquiryChatScreen';
const InquiryChatScreen = accountOnly(InquiryChatScreenBase, { title: "chat" });
import SkillProfileBase from '../screens/skillshare/SkillProfile';
const SkillProfile = accountOnly(SkillProfileBase, { title: "my skillshare profile" });
import ActivityScreenBase from '../screens/skillshare/ActivityScreen';
const ActivityScreen = accountOnly(ActivityScreenBase, { title: "activity" });
import MyInquiriesScreenBase from '../screens/skillshare/MyInquiryScreen';
const MyInquiriesScreen = accountOnly(MyInquiriesScreenBase, { title: "my questions" });
import MyMatchesBase from '../screens/skillshare/MyMatches';
const MyMatches = accountOnly(MyMatchesBase, { title: "my matches" });
import ChatMatchBase from '../screens/skillshare/ChatMatch';
const ChatMatch = accountOnly(ChatMatchBase, { title: "chat" });
import DigitalBadgeScreenBase from '../components/DigitalBadgeScreen';
const DigitalBadgeScreen = accountOnly(DigitalBadgeScreenBase, { title: "digital badge" });
import MainCharacterScreen from '../components/MainCharacterScreen';
import DeftProScreen from '../components/DeftProScreen';
import FounderCircleScreen from '../components/FounderCircleScreen';
// P2 (flag ambassadorV2): the ambassador programme's screens (reached only from flagged entry points)
import AmbassadorIntro from '../screens/Crew/AmbassadorIntro';
import AmbassadorApply from '../screens/Crew/AmbassadorApply';
import AmbassadorHub from '../screens/Crew/AmbassadorHub';
import useFlag from '../hooks/useFlag';
import { FLAGS } from '../api/upgradeFlags';
import CreatePostScreenBase from '../screens/Social/CreatePostScreen';
const CreatePostScreen = accountOnly(CreatePostScreenBase, { title: "new post" });
import ChangePasswordBase from '../screens/Social/ChangePassword';
const ChangePassword = accountOnly(ChangePasswordBase, { title: "change password" });
import FeedScreen from '../screens/Social/FeedScreen';
import BlockedUsersScreenBase from '../screens/Social/BlockedUserScreen';
const BlockedUsersScreen = accountOnly(BlockedUsersScreenBase, { title: "blocked" });
import Terrms from '../screens/Social/Terrms';
import Guideline from '../screens/Social/Guideline';
import ProfileWelcomeScreenBase from '../screens/skillshare/profile/ProfileWelcomeScreen';
const ProfileWelcomeScreen = accountOnly(ProfileWelcomeScreenBase, { title: "skillshare profile" });
import ProfileSetupScreenBase from '../screens/skillshare/profile/ProfileSetupScreen';
const ProfileSetupScreen = accountOnly(ProfileSetupScreenBase, { title: "skillshare profile" });
import ProfileSuccessScreenBase from '../screens/skillshare/profile/ProfileSuccessScreen';
const ProfileSuccessScreen = accountOnly(ProfileSuccessScreenBase, { title: "skillshare profile" });
import ProfessionalProfileScreenBase from '../screens/skillshare/profile/ProfessionalProfileScreen';
const ProfessionalProfileScreen = accountOnly(ProfessionalProfileScreenBase, { title: "profile" });
import { getMyProfessionalProfile } from '../api/profileApi';
import SkillShareExplore from '../screens/skillshare/Explore';
import MyPostsByTypeBase from '../screens/skillshare/MyPostByType';
const MyPostsByType = accountOnly(MyPostsByTypeBase, { title: "my posts" });
import OfferScreen from '../screens/OfferScreen';

// ---------- ENGAGEMENT ----------
import StreakChip from '../engagement/components/StreakChip';
import StreakSheet from '../engagement/components/StreakSheet';
import RewardsScreenBase from '../engagement/screens/RewardsScreen';
const RewardsScreen = accountOnly(RewardsScreenBase, { title: "rewards" });
import NotificationSettingsScreenBase from '../engagement/screens/NotificationSettingsScreen';
const NotificationSettingsScreen = accountOnly(NotificationSettingsScreenBase, { title: "notifications" });
import BadgesScreenBase from '../engagement/screens/BadgesScreen';
const BadgesScreen = accountOnly(BadgesScreenBase, { title: "badges" });
import NotificationSkillshareBase from '../components/NotificationSkillshare';
const NotificationSkillshare = accountOnly(NotificationSkillshareBase, { title: "notifications" });

const { width } = Dimensions.get('window');
const Drawer = createDrawerNavigator();
const Stack = createStackNavigator();
// Q-3a: the home stack on the native side (flag nativeStackDrawer); options matching the JS stack's: no header, paper
// background, a fade between screens, swipe back on
const NativeStack = createNativeStackNavigator();
const NATIVE_HOME_OPTIONS = { headerShown: false, contentStyle: { backgroundColor: T.paper }, animation: 'fade', gestureEnabled: true };

// ============================================================
// MODULE-LEVEL CACHE — SkillShare gate runs once per session
// ============================================================
let SKILLSHARE_GATE_RESOLVED = false;
let SKILLSHARE_GATE_TARGET = null;

// ============================================================
// RECURSIVE HELPER — finds the deepest active route name
// ============================================================
const getDeepestRouteName = (route) => {
  if (!route) return null;
  if (route.state && route.state.routes && route.state.routes.length > 0) {
    const index = route.state.index ?? route.state.routes.length - 1;
    const activeChild = route.state.routes[index];
    const deepest = getDeepestRouteName(activeChild);
    return deepest || activeChild?.name || route.name;
  }
  return route.name;
};

// ============================================================
// FULLSCREEN SCREENS (hide drawer/header/tab)
// ============================================================
const FULLSCREEN_SCREENS = [
  'Resume',
  'ResumeDashboard',
  'ResumeBuilder',
  'ResumeTemplate',
  'ResumeShare',
  'ResumeAnalytics',
  'ResumeSettings',
  'ResumeView',
  'ResumeImportReview',
  'ResumeStart',
  'ResumeCoachChat',
  'ResumeGapCheck', // resume full fix
  'ResumeFeedback', // P3d
  'ResumeWriter', // r7 (P3-9)
  'ResumeFinish', // P3d
  'ResumeStudio',
  'JobDetails',
  'JobApplicationForm',
  'SurpriseBoxes',
  'Social',
  'SocialStack',
  'Messages',
  'MessagesScreen',
  'ChatDetailScreen',
  'PostDetailScreen',
  'CreatePostScreen',
  'FeedScreen',
  'UserProfile',
  'Brands',
  'OfferScreen',
  'BrandOffers',
  'ChatHistory',
  'Booking',
  'Payment',
];

const SKILLSHARE_CHAT_SCREENS = ['MatchChat', 'InquiryChat', 'ChatMatch'];

// ============================================================
// DRAWER ITEMS
// ============================================================
const DRAWER_ITEMS = [
  {
    label: 'Home',
    icon: (size, color) => <Ionicons name="home-outline" color={color} size={size} />,
    route: 'HomeTabs',
    resetNavigation: true,
  },
  {
    label: 'Privilege Benefits',
    icon: (size, color) => (
      <MaterialCommunityIcons name="trophy-outline" size={size} color={color} />
    ),
    route: 'WhyPoints',
    resetNavigation: false,
  },
  {
    label: 'Rewards',
    icon: (size, color) => (
      <MaterialCommunityIcons name="gift-outline" size={size} color={color} />
    ),
    route: 'Rewards',
    resetNavigation: false,
  },
  // {
  //   label: 'SkillShare',
  //   icon: (size, color) => (
  //     <MaterialCommunityIcons name="swap-horizontal" size={size} color={color} />
  //   ),
  //   route: 'Dashboard',
  //   resetNavigation: false,
  // },
  {
    label: 'the crew',
    icon: (size, color) => (
      <MaterialCommunityIcons
        name="account-multiple-plus-outline"
        size={size}
        color={color}
      />
    ),
    route: 'Points',
    resetNavigation: false,
  },
  {
    label: 'About tdc',
    icon: (size, color) => (
      <Ionicons name="information-circle-outline" color={color} size={size} />
    ),
    route: 'About',
    resetNavigation: false,
  },
  {
    label: 'Contact Us',
    icon: (size, color) => (
      <Ionicons name="information-circle-outline" color={color} size={size} />
    ),
    route: 'ContactUs',
    resetNavigation: false,
  },
  {
    label: 'How it Works',
    icon: (size, color) => <Ionicons name="cog-outline" color={color} size={size} />,
    route: 'How It Works',
    resetNavigation: false,
  },
  {
    label: 'Terms & Conditions',
    icon: (size, color) => (
      <MaterialCommunityIcons name="file-document-outline" color={color} size={size} />
    ),
    route: 'Terms & Conditions',
    resetNavigation: false,
  },
  {
    label: 'Privacy Policy',
    icon: (size, color) => (
      <MaterialCommunityIcons name="shield-lock-outline" color={color} size={size} />
    ),
    route: 'Privacy Policy',
    resetNavigation: false,
  },
  {
    label: 'Disclaimer',
    icon: (size, color) => (
      <Ionicons name="alert-circle-outline" color={color} size={size} />
    ),
    route: 'Disclaimer',
    resetNavigation: false,
  },
];

// ============================================================
// ANIMATED DRAWER ITEM
// ============================================================
const AnimatedDrawerItem = ({ label, icon, onPress, delay = 0, isActive = false }) => {
  const translateX = useRef(new Animated.Value(-30)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.95)).current;
  const [isPressed, setIsPressed] = useState(false);

  // quick, light entrance (was 450ms with a bounce per item)
  useEffect(() => {
    Animated.parallel([
      Animated.timing(translateX, {
        toValue: 0,
        duration: 220,
        delay: Math.min(delay, 160),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 220,
        delay: Math.min(delay, 160),
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: 220,
        delay: Math.min(delay, 160),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [delay]);

  return (
    <Animated.View style={{ opacity, transform: [{ translateX }, { scale }] }}>
      <TouchableOpacity
        activeOpacity={0.8}
        onPressIn={() => {
          setIsPressed(true);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }}
        onPressOut={() => setIsPressed(false)}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: isActive }}
        style={[
          styles.drawerItemContainer,
          isPressed && styles.drawerItemPressed,
        ]}
      >
        {icon(20, isActive ? T.yellow : T.onInkMuted)}
        <Text
          style={[styles.drawerItemLabel, isActive && styles.drawerItemLabelActive]}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {label}
        </Text>
        {isActive && <View style={styles.drawerItemActiveIndicator} />}
      </TouchableOpacity>
    </Animated.View>
  );
};

// Footer-style text links in the menu (about, terms, privacy, disclaimer)
const SMALL_DRAWER_ROUTES = ['About', 'Terms & Conditions', 'Privacy Policy', 'Disclaimer'];

// ============================================================
// DRAWER HEADER
// ============================================================
const DrawerHeader = ({ isGuest, onClose }) => {
  const { user } = useContext(AuthContext);
  const { me } = useEngagement();
  const displayName = String(user?.name || user?.fullName || user?.username || '').trim();
  const initial = (displayName[0] || 't').toUpperCase();
  const rawPoints = me?.points?.balance;
  const points = typeof rawPoints === 'number' ? rawPoints : null;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(-30)).current;
  const scaleAnim = useRef(new Animated.Value(0.9)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  return (
    <Animated.View
      style={[
        styles.drawerHeader,
        {
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }, { scale: scaleAnim }],
        },
      ]}
    >
      <View style={styles.drawerTopRow}>
        <Text style={styles.drawerLogo} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          tdc<Text style={{ color: T.yellow}}>.</Text>
        </Text>
        <TouchableOpacity
          onPress={onClose}
          style={styles.drawerCloseBtn}
          accessibilityRole="button"
          accessibilityLabel="close menu"
          activeOpacity={0.7}
        >
          <Ionicons name="close" size={18} color={T.white} />
        </TouchableOpacity>
      </View>

      <View style={styles.drawerUserCard}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {isGuest ? 'g' : initial}
          </Text>
        </View>
        <View style={styles.headerTextContainer}>
          <Text style={styles.headerTitle} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {isGuest ? 'browsing as guest' : displayName || 'the deft crew'}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {isGuest
              ? 'sign in for student discounts'
              : points != null
              ? `${points.toLocaleString()} points`
              : 'student benefits'}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
};

// ============================================================
// CUSTOM DRAWER CONTENT
// ============================================================
function CustomDrawerContent(props) {
  const { logout, isGuest } = useContext(AuthContext);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const [activeRoute, setActiveRoute] = useState('HomeTabs');
  // P2 (ambassadorV2): the crew row reads "the crew · ambassador" (same route, same key)
  const ambassadorOn = useFlag(FLAGS.ambassadorV2) === true;
  const labelOf = (item) => (ambassadorOn && item.route === 'Points' ? 'the crew · ambassador' : item.label).toLowerCase();

  // Highlight the item for the screen that is really open
  // (Points, About, etc. live inside the HomeTabs stack, so the drawer's own
  // route name alone was always "HomeTabs")
  useEffect(() => {
    const pick = (state) => {
      if (!state) return;
      const top = state.routes[state.index];
      if (!top) return;
      const deepest = getDeepestRouteName(top);
      const match = DRAWER_ITEMS.find((i) => i.route === deepest || i.route === top.name && top.name !== 'HomeTabs');
      setActiveRoute(match ? match.route : deepest === 'HomeTabs' || top.name === 'HomeTabs' ? 'HomeTabs' : deepest);
    };
    pick(props.state);
    const unsubscribe = props.navigation.addListener('state', (e) => pick(e.data.state));
    return unsubscribe;
  }, [props.navigation]);

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 500,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();
  }, []);

  const navigateToAuth = (screenName) => {
    props.navigation.closeDrawer();
    setTimeout(() => {
      props.navigation.getParent()?.navigate(screenName);
    }, 350);
  };

  // sign in / sign up open over the app, so the guest comes back to where they were
  const handleGuestSignIn = () => {
    navigateToAuth('Login');
  };

  const handleGuestSignUp = () => {
    navigateToAuth('Signup');
  };

  const handleLogout = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Logout',
      'Are you sure you want to sign out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            props.navigation.closeDrawer();
            SKILLSHARE_GATE_RESOLVED = false;
            SKILLSHARE_GATE_TARGET = null;
            try {
              await logout();
            } catch (e) {
              console.error('Logout failed:', e);
            }
          },
        },
      ],
      { cancelable: true }
    );
  };

  const handleNavigation = (route, resetNavigation = false) => {
    setActiveRoute(route);
    props.navigation.closeDrawer();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // wait for the drawer to finish closing (no jump mid-animation)
    setTimeout(() => {
      try {
        // Home: hard reset
        if (resetNavigation && route === 'HomeTabs') {
          props.navigation.dispatch(
            CommonActions.reset({
              index: 0,
              routes: [{ name: 'HomeTabs' }],
            })
          );
          return;
        }

        // SkillShare: just navigate — React Navigation resumes the
        // existing Dashboard stack (including whatever screen is on top).
        if (route === 'Dashboard') {
          props.navigation.navigate('Dashboard');
          return;
        }

        // Screens that live inside the HomeTabs stack (Points, About, Terms…):
        // React Navigation 7 needs the parent named, otherwise nothing opens
        const drawerRoutes = props.state?.routeNames || [];
        if (drawerRoutes.includes(route)) {
          props.navigation.navigate(route);
        } else {
          props.navigation.navigate('HomeTabs', { screen: route });
        }
      } catch (error) {
        console.error('Navigation error:', error);
        props.navigation.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [{ name: 'HomeTabs' }],
          })
        );
      }
    }, 350);
  };

  let delay = 50;

  return (
    <SafeAreaView style={styles.drawerContainer} edges={['top', 'bottom']}>
      <DrawerHeader isGuest={isGuest} onClose={() => props.navigation.closeDrawer()} />

      <DrawerContentScrollView
        {...props}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.drawerScrollContent}
      >
        <Animated.View style={{ opacity: fadeAnim, paddingTop: 4 }}>
          {DRAWER_ITEMS.filter((i) => !SMALL_DRAWER_ROUTES.includes(i.route)).map((item) => {
            delay += 20;
            const isActive = activeRoute === item.route;
            return (
              <AnimatedDrawerItem
                key={item.label}
                label={labelOf(item)}
                icon={item.icon}
                delay={delay}
                isActive={isActive}
                onPress={() =>
                  handleNavigation(item.route, item.resetNavigation || false)
                }
              />
            );
          })}

          <View style={styles.drawerDivider} />
          <View style={styles.drawerSmallLinks}>
            {DRAWER_ITEMS.filter((i) => SMALL_DRAWER_ROUTES.includes(i.route)).map((item) => {
              const isActive = activeRoute === item.route;
              return (
                <TouchableOpacity
                  key={item.label}
                  onPressIn={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}
                  onPress={() => handleNavigation(item.route, item.resetNavigation || false)}
                  accessibilityRole="button"
                  accessibilityLabel={item.label.toLowerCase()}
                  hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[styles.drawerSmallLink, isActive && { color: T.yellow }]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                  >
                    {item.label.toLowerCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      </DrawerContentScrollView>

      <Animated.View
        style={[
          styles.footer,
          {
            opacity: fadeAnim,
            transform: [
              {
                translateY: fadeAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [20, 0],
                }),
              },
            ],
          },
        ]}
      >
        {isGuest ? (
          <View style={styles.guestDrawerFooter}>
            <TouchableOpacity
              style={styles.signInDrawerBtn}
              onPress={handleGuestSignIn}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="sign in"
            >
              <Ionicons name="log-in-outline" size={18} color={T.ink} />
              <Text style={styles.signInDrawerText} maxFontSizeMultiplier={MAX_FONT_SCALE}>sign in</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.createAccountDrawerBtn}
              onPress={handleGuestSignUp}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="create account"
            >
              <Ionicons name="person-add-outline" size={18} color={T.white} />
              <Text style={styles.createAccountDrawerText} maxFontSizeMultiplier={MAX_FONT_SCALE}>create account</Text>
            </TouchableOpacity>
            <Text style={styles.guestBenefitText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              unlock exclusive student discounts.
            </Text>
          </View>
        ) : (
          <View style={styles.drawerFooterRow}>
            <TouchableOpacity
              style={styles.logoutBtn}
              onPress={handleLogout}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="log out"
            >
              <Ionicons name="log-out-outline" size={18} color={T.white} />
              <Text style={styles.logoutText} maxFontSizeMultiplier={MAX_FONT_SCALE}>log out</Text>
            </TouchableOpacity>
            <Text style={styles.drawerSorted} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              sorted<Text style={{ color: T.yellow }}>.</Text>
            </Text>
          </View>
        )}
      </Animated.View>
    </SafeAreaView>
  );
}

// ============================================================
// CUSTOM HEADER
// ============================================================
function CustomHeader({ navigation }) {
  const headerSearchOn = useFlag('headerSearch') === true; // P5-6: the search button (off: no button, as before)
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchWidth = useRef(new Animated.Value(0)).current;
  const headerOpacity = useRef(new Animated.Value(0)).current;
  const headerTranslateY = useRef(new Animated.Value(-20)).current;
  const { unreadCount, updateUnreadCount, token, isGuest } = useContext(AuthContext);
  const { requireAccount } = useGuestGate();
  const [notifVisible, setNotifVisible] = useState(false);
  const [streakSheetVisible, setStreakSheetVisible] = useState(false);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const searchScale = useRef(new Animated.Value(0.8)).current;
  const { me } = useEngagement();
  const pointsBalance = typeof me?.points?.balance === 'number' ? me.points.balance : null;

  const openRewards = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    navigation.navigate('Rewards');
  };

  useEffect(() => {
    if (token && !isGuest) {
      updateUnreadCount(token);
      const interval = setInterval(() => {
        if (token && !isGuest) {
          updateUnreadCount(token);
        }
      }, 30000);
      return () => clearInterval(interval);
    }
  }, [token, isGuest, updateUnreadCount]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(headerOpacity, {
        toValue: 1,
        duration: 400,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
      Animated.timing(headerTranslateY, {
        toValue: 0,
        duration: 400,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
    ]).start();
  }, [headerOpacity, headerTranslateY]);

  // Badge pulse: only while the badge shows, stopped when it hides or the header unmounts
  // (was started once and never stopped)
  const showUnreadBadge = !isGuest && unreadCount > 0;
  useEffect(() => {
    if (!showUnreadBadge) return undefined;
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.15,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => {
      pulse.stop();
      pulseAnim.setValue(1);
    };
  }, [showUnreadBadge, pulseAnim]);

  const toggleSearch = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (searchVisible) {
      Animated.parallel([
        Animated.timing(searchWidth, {
          toValue: 0,
          duration: 250,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          useNativeDriver: false,
        }),
        Animated.timing(searchScale, {
          toValue: 0.8,
          duration: 250,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          useNativeDriver: true,
        }),
      ]).start(() => {
        setSearchVisible(false);
        setSearchQuery('');
        searchScale.setValue(0.8);
      });
    } else {
      setSearchVisible(true);
      Animated.parallel([
        Animated.timing(searchWidth, {
          toValue: width * 0.55,
          duration: 250,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          useNativeDriver: false,
        }),
        Animated.timing(searchScale, {
          toValue: 1,
          duration: 250,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [searchVisible, searchWidth, searchScale]);

  const submitSearch = () => {
    const trimmedQuery = searchQuery.trim();
    if (!trimmedQuery) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    navigation.navigate('Brands', {
      query: trimmedQuery,
      timestamp: Date.now(),
    });
    toggleSearch();
  };

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      if (token && !isGuest) {
        updateUnreadCount(token);
      }
    });
    return unsubscribe;
  }, [navigation, token, isGuest, updateUnreadCount]);

  const handleNotificationPress = () => {
    if (!requireAccount()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setNotifVisible(true);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.headerSafe}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />

      <Animated.View
        style={[
          styles.headerMain,
          {
            opacity: headerOpacity,
            transform: [{ translateY: headerTranslateY }],
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            navigation.toggleDrawer();
          }}
          style={styles.headerCircleBtn}
          accessibilityRole="button"
          accessibilityLabel="open menu"
        >
          <Ionicons name="menu-outline" size={21} color={T.ink} />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          {searchVisible ? (
            <Animated.View
              style={[
                styles.headerSearchWrap,
                {
                  width: searchWidth,
                  transform: [{ scale: searchScale }],
                },
              ]}
            >
              <Ionicons name="search-outline" size={18} color={T.textFaint} style={styles.searchIcon} />
              <TextInput
                style={styles.headerInput}
                placeholder="search brands"
                placeholderTextColor={T.textFaint}
                autoFocus
                value={searchQuery}
                onChangeText={setSearchQuery}
                onSubmitEditing={submitSearch}
                returnKeyType="search"
              />
            </Animated.View>
          ) : (
            <View style={styles.logoContainer} accessibilityRole="header" accessibilityLabel="tdc">
              <Text style={styles.headerAppTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                tdc<Text style={{ color: T.yellow }}>.</Text>
              </Text>
            </View>
          )}
        </View>

        <View style={styles.headerRight}>
          {/* P5-6 (flag headerSearch, off): close the brand search without searching */}
          {searchVisible && headerSearchOn && (
            <TouchableOpacity
              onPress={toggleSearch}
              style={styles.headerCircleBtn}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel="close search"
            >
              <Ionicons name="close" size={19} color={T.ink} />
            </TouchableOpacity>
          )}
          {!searchVisible && (
            <>
              {/* P5-6 (flag headerSearch, off): the header's brand search (owner: add the button). fix/app-batch1:
                  restored (377e3e5 had removed it, leaving only the close button: search couldn't be opened) */}
              {headerSearchOn && (
                <TouchableOpacity
                  onPress={toggleSearch}
                  style={styles.headerCircleBtn}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel="search brands"
                >
                  <Ionicons name="search-outline" size={19} color={T.ink} />
                </TouchableOpacity>
              )}
              {!isGuest && (
                <StreakChip onPress={() => setStreakSheetVisible(true)} />
              )}
              <TouchableOpacity
                onPress={handleNotificationPress}
                style={styles.headerCircleBtn}
                accessibilityRole="button"
                accessibilityLabel={
                  isGuest
                    ? 'notifications, sign in required'
                    : unreadCount > 0
                    ? `notifications, ${unreadCount} new`
                    : 'notifications'
                }
              >
                <Ionicons name="notifications-outline" size={19} color={T.ink} />
                {!isGuest && unreadCount > 0 && (
                  <Animated.View style={[styles.badges, { transform: [{ scale: pulseAnim }] }]} />
                )}
                {isGuest && (
                  <View style={styles.guestLockBadge}>
                    <Ionicons name="lock-closed" size={8} color={T.white} />
                  </View>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
      </Animated.View>

      <NotificationModal visible={notifVisible} onClose={() => setNotifVisible(false)} />
      <StreakSheet
        visible={streakSheetVisible}
        onClose={() => setStreakSheetVisible(false)}
      />
    </SafeAreaView>
  );
}

// ============================================================
// ANIMATION WRAPPER
// ============================================================
// Only a short fade. The old version also scaled the whole app from 0.96 and
// slid it up; right after login/sign-up that animation could get stuck, which
// left Home looking "zoomed out" with a white border.
const AnimatedScreenWrapper = ({ children }) => {
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  return <Animated.View style={{ flex: 1, opacity: fadeAnim }}>{children}</Animated.View>;
};

// ============================================================
// HOME TABS WRAPPER
// ============================================================
// Re-render only when their own props change (the route prop of HomeTabsScreen changes on
// every nested navigation; neither of these needs it).
const CustomHeaderMemo = memo(CustomHeader);
const TabNavigatorMemo = memo(TabNavigator);
const HEADER_HIDDEN = { display: 'none' };

const HomeTabsScreen = ({ navigation }) => {
  // One value that changes only when the header shows or hides (useHeaderVisibility).
  const { hidden, onTabChange, onRouteChange } = useHeaderVisibility(FULLSCREEN_SCREENS);

  return (
    <View style={{ flex: 1, backgroundColor: T.paper }}>
      {/* Kept mounted and hidden with display: none. Unmounting it for Social meant a full
          remount (unread fetch, timer, animations, two modals) every time Social was left. */}
      <View style={hidden ? HEADER_HIDDEN : null}>
        <CustomHeaderMemo navigation={navigation} />
      </View>
      <AnimatedScreenWrapper>
        <TabNavigatorMemo onTabChange={onTabChange} onRouteChange={onRouteChange} />
      </AnimatedScreenWrapper>
    </View>
  );
};

// ============================================================
// SKILLSHARE GATE
// ============================================================
function SkillShareGate({ navigation }) {
  const { isGuest } = useContext(AuthContext);
  const resolvedRef = useRef(SKILLSHARE_GATE_RESOLVED);

  useEffect(() => {
    // guest: browse listings (the dashboard is the student's own listings).
    // Not cached, so after sign in the gate resolves normally.
    if (isGuest) {
      navigation.replace('BrowseListings');
      return;
    }

    if (resolvedRef.current) {
      const target = SKILLSHARE_GATE_TARGET || 'DashboardMain';
      navigation.replace(target);
      return;
    }

    if (isGuest) {
      SKILLSHARE_GATE_RESOLVED = true;
      SKILLSHARE_GATE_TARGET = 'DashboardMain';
      resolvedRef.current = true;
      navigation.replace('DashboardMain');
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const { profile, hasProfile } = await getMyProfessionalProfile();
        if (cancelled) return;
        const isComplete = hasProfile && profile?.isComplete;
        const target = isComplete ? 'DashboardMain' : 'ProfileWelcome';
        SKILLSHARE_GATE_RESOLVED = true;
        SKILLSHARE_GATE_TARGET = target;
        resolvedRef.current = true;
        navigation.replace(target);
      } catch (err) {
        if (cancelled) return;
        SKILLSHARE_GATE_RESOLVED = true;
        SKILLSHARE_GATE_TARGET = 'ProfileWelcome';
        resolvedRef.current = true;
        navigation.replace('ProfileWelcome');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isGuest, navigation]);

  return (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: T.paper,
      }}
    >
      <ActivityIndicator size="large" color={T.ink} />
    </View>
  );
}

// ============================================================
// SKILLSHARE BACK HANDLER
// A single, universal handler that:
//   - If the stack can go back → goBack()
//   - Else → navigate to HomeTabs
// It's attached ONCE at the stack wrapper level, so it covers
// EVERY screen in the SkillShare stack (DashboardMain, MyMatches,
// MatchChat, ListingDetail, MyOffers, etc.).
// ============================================================
function SkillShareStackWrapper({ children }) {
  const navigation = useNavigation();

  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        // Let the stack's internal handler deal with it if it can go back
        if (navigation.canGoBack()) {
          return false;
        }

        // At the root → go to HomeTabs (Home)
        const drawerNav = navigation.getParent();
        if (drawerNav) {
          drawerNav.navigate('HomeTabs');
          return true;
        }
        return false;
      };

      const sub = BackHandler.addEventListener(
        'hardwareBackPress',
        onBackPress
      );
      return () => sub.remove();
    }, [navigation])
  );

  return children;
}

// ============================================================
// DASHBOARD STACK (SkillShare)
// ============================================================
function DashboardStackNavigator() {
  return (
    <SkillShareStackWrapper>
      <Stack.Navigator screenLayout={screenBoundary}
        initialRouteName="SkillShareGate"
        screenOptions={{
          headerShown: false,
          cardStyle: { backgroundColor: T.paper },
          // Keep previous screens mounted so state survives
          detachPreviousScreen: false,
          // Enable iOS swipe-back
          gestureEnabled: true,
          gestureDirection: 'horizontal',
        }}
      >
        <Stack.Screen name="SkillShareGate" component={SkillShareGate} />
        <Stack.Screen name="ProfileWelcome" component={ProfileWelcomeScreen} />
        <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
        <Stack.Screen name="ProfileSuccess" component={ProfileSuccessScreen} />
        <Stack.Screen
          name="ProfessionalProfile"
          component={ProfessionalProfileScreen}
        />
        <Stack.Screen name="DashboardMain" component={Dashboard} />
        <Stack.Screen name="BrowseListings" component={SkillShareExplore} />
        <Stack.Screen name="CreateListing" component={CreateListingScreen} />
        <Stack.Screen name="ListingDetail" component={ListingDetailScreen} />
        <Stack.Screen name="NotificationSkillshare" component={NotificationSkillshare} />
        <Stack.Screen
          name="SelectListingTypeScreen"
          component={SelectListingTypeScreen}
        />
        <Stack.Screen name="CreateOffer" component={CreateOfferScreen} />
        <Stack.Screen name="ManageOffers" component={ManageOffersScreen} />
        <Stack.Screen name="MyOffers" component={MyOffersScreen} />
        <Stack.Screen name="MyListings" component={MyListingsScreen} />

        {/* Chat screens — unique identity per thread */}
        <Stack.Screen
          name="MatchChat"
          component={MatchChatScreen}
          getId={({ params }) =>
            `matchchat-${params?.matchId ?? params?.id ?? 'default'}`
          }
        />
        <Stack.Screen
          name="InquiryChat"
          component={InquiryChatScreen}
          getId={({ params }) =>
            `inquirychat-${params?.threadId ?? params?.inquiryId ?? params?.id ?? 'default'}`
          }
        />
        <Stack.Screen
          name="ChatMatch"
          component={ChatMatch}
          getId={({ params }) =>
            `chatmatch-${params?.matchId ?? params?.id ?? 'default'}`
          }
        />

        <Stack.Screen name="SkillProfile" component={ProfessionalProfileScreen} />
        <Stack.Screen name="MyPostsByType" component={MyPostsByType} />
        <Stack.Screen name="MyInquiries" component={MyInquiriesScreen} />
        <Stack.Screen name="MyMatches" component={MyMatches} />
        <Stack.Screen name="Activity" component={ActivityScreen} />
        <Stack.Screen name="SkillProfileEdit" component={SkillProfile} />
      </Stack.Navigator>
    </SkillShareStackWrapper>
  );
}

// ============================================================
// SOCIAL STACK
// ============================================================
function SocialStackNavigator() {
  return (
    <Stack.Navigator screenLayout={screenBoundary}
      initialRouteName="Social"
      screenOptions={{
        headerShown: false,
        cardStyle: { backgroundColor: T.paper },
        detachPreviousScreen: false,
        gestureEnabled: true,
      }}
    >
      <Stack.Screen name="Social" component={Social} />
      <Stack.Screen name="Messages" component={Social} />
      <Stack.Screen name="MessagesScreen" component={MessagesScreen} />
      <Stack.Screen
        name="ChatDetailScreen"
        component={ChatDetailScreen}
        getId={({ params }) =>
          `socialchat-${params?.chatId ?? params?.id ?? 'default'}`
        }
      />
      <Stack.Screen name="UserProfile" component={UserProfile} />
      <Stack.Screen name="PostDetailScreen" component={PostDetailScreen} />
      <Stack.Screen name="CreatePostScreen" component={CreatePostScreen} />
      <Stack.Screen name="FeedScreen" component={FeedScreen} />
      <Stack.Screen name="Notifications" component={NotificationScreen} />
      <Stack.Screen name="SocialNotifications" component={SocialNotificationScreen} />
      <Stack.Screen name="SettingsScreen" component={SettingsScreen} />
      <Stack.Screen name="YourAccount" component={YourAccount} />
      <Stack.Screen name="SecurityAndAccess" component={SecurityAndAccess} />
      <Stack.Screen name="PrivacyAndSafety" component={PrivacyAndSafety} />
      <Stack.Screen name="HelpCenter" component={HelpCenter} />
      <Stack.Screen name="EditProfileScreen" component={EditProfileScreen} />
      <Stack.Screen name="ChangePassword" component={ChangePassword} />
      <Stack.Screen name="BlockedUsers" component={BlockedUsersScreen} />
      <Stack.Screen name="Terrms" component={Terrms} />
      <Stack.Screen name="Guideline" component={Guideline} />
    </Stack.Navigator>
  );
}

// ============================================================
// HOME STACK
// ============================================================
function HomeStackNavigator() {
  // Q-3a (flag nativeStackDrawer, off by default): the native stack (transitions run on the native side, smooth even
  // when JS is busy), chosen once per app start from the flags known then (switching navigators while the app is open
  // would reset the screens). Off, or flags not known yet: the JS stack exactly as before. Same 65 screens either way.
  const [native] = useState(() => knownFlag('nativeStackDrawer') === true);
  const HS = native ? NativeStack : Stack;
  return (
    <HS.Navigator screenLayout={screenBoundary}
      initialRouteName="HomeTabs"
      screenOptions={native ? NATIVE_HOME_OPTIONS : {
        headerShown: false,
        cardStyle: { backgroundColor: T.paper },
        cardStyleInterpolator: ({ current: { progress } }) => ({
          cardStyle: { opacity: progress },
        }),
      }}
    >
      <HS.Screen name="HomeTabs" component={HomeTabsScreen} />
      <HS.Screen name="University" component={University} />
      <HS.Screen name="ContactUs" component={ContactUs} />
      <HS.Screen name="Home" component={Home} />
      <HS.Screen name="BrandOffers" component={BrandOffersScreen} />
      <HS.Screen name="Points" component={PointsScreen} />
      <HS.Screen name="WhyPoints" component={WhyPointsScreen} />
      <HS.Screen name="How It Works" component={HowItWorksScreen} />
      <HS.Screen name="About" component={AboutScreen} />
      <HS.Screen name="Terms & Conditions" component={TermsScreen} />
      <HS.Screen name="Privacy Policy" component={PrivacyScreen} />
      <HS.Screen name="Disclaimer" component={DisclaimerScreen} />
      <HS.Screen name="FAQ" component={FAQScreen} />
      <HS.Screen name="Career" component={Career} />
      <HS.Screen name="JobDetails" component={JobDetails} options={{ gestureEnabled: true }} />
      <HS.Screen name="JobApplicationForm" component={JobApplicationForm} options={{ gestureEnabled: true }} />
      <HS.Screen name="ResumeStudio" component={ResumeStudio} />
      <HS.Screen name="TDCCareers" component={JobRouteRedirect} />
      <HS.Screen name="MyApplications" component={JobRouteRedirect} />
      <HS.Screen name="Booking" component={BookingScreen} />
      <HS.Screen name="Exchange" component={ExchangeScreen} />
      <HS.Screen name="AdmissionDetail" component={AdmissionDetailScreen} />
      <HS.Screen name="SavedDeadlines" component={SavedDeadlinesScreen} />
      <HS.Screen name="ApplicationForm" component={ApplicationForm} />
      <HS.Screen name="Payment" component={PaymentScreen} />
      <HS.Screen name="Card" component={Card} />
      <HS.Screen name="DigitalBadge" component={DigitalBadgeScreen} />
      <HS.Screen name="MainCharacter" component={MainCharacterScreen} />
      <HS.Screen name="DeftPro" component={DeftProScreen} />
      <HS.Screen name="FounderCircle" component={FounderCircleScreen} />
      <HS.Screen name="AmbassadorIntro" component={AmbassadorIntro} />
      <HS.Screen name="AmbassadorApply" component={AmbassadorApply} />
      <HS.Screen name="AmbassadorHub" component={AmbassadorHub} />
      <HS.Screen name="SocialStack" component={SocialStackNavigator} />
      <HS.Screen name="Social" component={Social} />
      <HS.Screen name="Messages" component={Social} />
      <HS.Screen name="MessagesScreen" component={MessagesScreen} />
      <HS.Screen name="ChatDetailScreen" component={ChatDetailScreen} />
      <HS.Screen name="UserProfile" component={UserProfile} />
      <HS.Screen name="PostDetailScreen" component={PostDetailScreen} />
      <HS.Screen name="CreatePostScreen" component={CreatePostScreen} />
      <HS.Screen name="FeedScreen" component={FeedScreen} />
      <HS.Screen name="Notifications" component={NotificationScreen} />
      <HS.Screen name="SocialNotifications" component={SocialNotificationScreen} />
      <HS.Screen name="SettingsScreen" component={SettingsScreen} />
      <HS.Screen name="YourAccount" component={YourAccount} />
      <HS.Screen name="SecurityAndAccess" component={SecurityAndAccess} />
      <HS.Screen name="PrivacyAndSafety" component={PrivacyAndSafety} />
      <HS.Screen name="HelpCenter" component={HelpCenter} />
      <HS.Screen name="EditProfileScreen" component={EditProfileScreen} />
      <HS.Screen name="ChangePassword" component={ChangePassword} />
      <HS.Screen name="BlockedUsers" component={BlockedUsersScreen} />
      <HS.Screen name="Terrms" component={Terrms} />
      <HS.Screen name="Guideline" component={Guideline} />
      <HS.Screen name="Events" component={Events} />
      <HS.Screen name="EventTicket" component={EventTicket} />
      <HS.Screen name="ProfileScreen" component={ProfileScreen} />
      <HS.Screen name="ProfileDetails" component={ProfileDetails} />
      <HS.Screen name="MyDiscountScreen" component={MyDiscountScreen} />
      <HS.Screen name="Explore" component={Explore} />
      <HS.Screen name="Brands" component={Brands} />
      <HS.Screen name="SurpriseBoxes" component={SurpriseBoxes} />
      <HS.Screen name="Badges" component={BadgesScreen} />
      {/* were drawer pages (no iOS swipe back there); the menu opens them here */}
      <HS.Screen name="Travelling" component={TravelingScreen} options={{ gestureEnabled: true }} />
      <HS.Screen name="Rewards" component={RewardsScreen} />
      <HS.Screen name="NotificationSettings" component={NotificationSettingsScreen} />
      <HS.Screen
        name="OfferScreen"
        component={OfferScreen}
        options={{ animation: 'slide_from_right' }}
        getId={({ params }) => params?.brand?._id}
      />
    </HS.Navigator>
  );
}

// ============================================================
// ROOT DRAWER NAVIGATOR
// ============================================================
export default function DrawerNavigator() {
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Drawer.Navigator screenLayout={screenBoundary}
        drawerContent={(props) => <CustomDrawerContent {...props} />}
        screenOptions={({ route }) => {
          // off whenever a stack inside has somewhere to go back to, a full-screen section is
          // open, or the travel chat is open (the edge swipe would open the menu instead of back)
          const shouldDisableDrawer = drawerSwipeOff(route, FULLSCREEN_SCREENS);

          return {
            drawerStyle: styles.drawerStyle,
            sceneContainerStyle: { backgroundColor: T.paper },
            swipeEnabled: !shouldDisableDrawer,
            swipeEdgeWidth: shouldDisableDrawer ? 0 : 50,
            headerShown: false,
            cardStyleInterpolator: ({ current: { progress } }) => ({
              cardStyle: { opacity: progress },
            }),
          };
        }}
      >
        <Drawer.Screen
          name="HomeTabs"
          component={HomeStackNavigator}
          options={({ route }) => {
            const shouldDisableDrawer = drawerSwipeOff(route, FULLSCREEN_SCREENS);

            return {
              headerShown: false,
              swipeEnabled: !shouldDisableDrawer,
            };
          }}
        />

        <Drawer.Screen
          name="Profile"
          component={ProfileStack}
          options={{ headerShown: false }}
        />

        <Drawer.Screen
          name="Dashboard"
          component={DashboardStackNavigator}
          options={{ headerShown: false }}
        />
      </Drawer.Navigator>
    </SafeAreaView>
  );
}

// ============================================================
// STYLES
// ============================================================
const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: T.paper,
  },
  drawerContainer: {
    flex: 1,
    backgroundColor: T.ink,
  },
  drawerStyle: {
    width: Math.min(width * 0.85, 330),
    borderTopRightRadius: 32,
    borderBottomRightRadius: 32,
    overflow: "hidden",
    backgroundColor: T.ink,
  },
  drawerScrollContent: {
    paddingTop: 0,
    paddingBottom: 10,
    paddingHorizontal: 20,
  },
  drawerHeader: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  drawerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  drawerLogo: {
    fontFamily: 'Latobold',
    fontWeight:900,
    fontSize: 30,
    color: T.white,
  },
  drawerCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: T.inkSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  drawerUserCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 18,
    marginBottom: 6,
    padding: 12,
    borderRadius: 20,
    backgroundColor: T.inkSoft,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: T.yellow,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    fontFamily: F.heading,
    fontSize: 18,
    color: T.ink,
  },
  headerTextContainer: {
    flex: 1,
  },
  headerTitle: {
    fontFamily: F.bodyBold,
    fontSize: 15,
    color: T.white,
  },
  headerSub: {
    fontFamily: F.body,
    fontSize: 12,
    color: T.onInkMuted,
    marginTop: 2,
  },
  drawerItemContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 50,
  },
  drawerItemPressed: {
    transform: [{ scale: 0.96 }],
  },
  drawerItemLabel: {
    fontFamily: F.bodySemi,
    fontSize: 15,
    color: T.white,
    flex: 1,
  },
  drawerItemLabelActive: {
    fontFamily: F.bodyBold,
    color: T.yellow,
  },
  drawerItemActiveIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: T.yellow,
  },
  drawerDivider: {
    height: 1,
    backgroundColor: T.inkLine,
    marginVertical: 8,
  },
  drawerSmallLinks: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 14,
    rowGap: 10,
    paddingVertical: 6,
  },
  drawerSmallLink: {
    fontFamily: F.body,
    fontSize: 13,
    color: T.onInkMuted,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: T.ink,
  },
  drawerFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: T.inkLine,
  },
  logoutText: {
    fontFamily: F.bodyBold,
    fontSize: 14,
    color: T.white,
  },
  drawerSorted: {
    fontFamily: F.bodySemi,
    fontSize: 13,
    color: T.onInkMuted,
  },
  guestDrawerFooter: {
    alignItems: "stretch",
    gap: 10,
  },
  signInDrawerBtn: {
    height: 52,
    borderRadius: 26,
    backgroundColor: T.white,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  signInDrawerText: {
    fontFamily: F.bodyBold,
    fontSize: 15,
    color: T.ink,
  },
  createAccountDrawerBtn: {
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: T.inkLine,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  createAccountDrawerText: {
    fontFamily: F.bodyBold,
    fontSize: 15,
    color: T.white,
  },
  guestBenefitText: {
    fontFamily: F.body,
    fontSize: 12,
    color: T.onInkMuted,
    textAlign: "center",
  },
  headerSafe: {
    backgroundColor: T.paper,
  },
  headerMain: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 6,
    backgroundColor: T.paper,
  },
  headerCenter: {
    flex: 1,
    justifyContent: "center",
  },
  logoContainer: {
    alignSelf: "flex-start",
  },
  headerAppTitle: {
    fontFamily: 'LatoBlack',
    fontWeight:900,
    fontSize: 28,
    color: T.ink,
    alignItems:'center',
    justifyContent:'center',
    paddingLeft:92,
   textShadowOffset: { width: 0.4, height: 0.4 },
  textShadowRadius: 0.4,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: T.line,
    justifyContent: "center",
    alignItems: "center",
  },
  pointsPill: {
    height: 40,
    paddingLeft: 10,
    paddingRight: 12,
    borderRadius: 20,
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: T.line,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  pointsDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: T.yellow,
  },
  pointsText: {
    fontFamily: F.bodyBold,
    fontSize: 14,
    color: T.ink,
  },
  headerSearchWrap: {
    height: 40,
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 20,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  searchIcon: {
    marginRight: 8,
  },
  headerInput: {
    flex: 1,
    fontFamily: F.body,
    fontSize: 14,
    color: T.ink,
    padding: 0,
    margin: 0,
  },
  // Unread notifications: a yellow dot (no number)
  badges: {
    position: "absolute",
    top: 8,
    right: 9,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: T.yellow,
    borderWidth: 2,
    borderColor: T.white,
  },
  guestLockBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    backgroundColor: T.textFaint,
    borderRadius: 8,
    width: 16,
    height: 16,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: T.white,
  },
});
