// app/src/navigation/ResumeStack.js
import React from "react";
import { campusScreen } from "./campusGate"; // fix/app-batch1: a crash stays on its screen; feat/university-rules: and a switched-off feature shows "not available"
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenHeader } from "../ui";
import { accountOnly } from "../guest";
import { color as T } from "../theme/tokens";

// Import Screens
import ResumeBuilderScreen from "../screens/Resume/ResumeBuilder";
import ResumeDashboardScreen from "../screens/Resume/ResumeDashboard";
import ResumeViewScreen from "../screens/Resume/ViewResume";
import ResumeTemplateScreen from "../screens/Resume/ResumeTemplate";
import ResumeSettingsScreen from "../screens/Resume/ResumeSetting";
import ResumeAnalyticsScreen from "../screens/Resume/ResumeAnalytics";
import ResumeShareScreenBase from "../screens/Resume/ResumeShare";
import ResumeStudioScreenBase from "../screens/Resume/ResumeStudio";
import ResumeImportReviewScreen from "../screens/Resume/ResumeImportReview";
import ResumeStartScreen from "../screens/Resume/ResumeStart"; // P3-1 (resumeV2): how a new resume starts
import ResumeCoachChatScreen from "../screens/Resume/ResumeCoachChat"; // P3b (resumeCoach): build it by chatting
import ResumeFeedbackScreen from "../screens/Resume/ResumeFeedback"; // P3d (resumeFeedback): recruiter-style feedback
// The cover letter + LinkedIn screen (r7, screens/Resume/ResumeWriter.js) is not registered: nothing opens it since
// its dashboard shortcut was removed (13 Dec). The file is kept. To bring it back: import it here, register it in this
// stack (no header, as the screens around it), give it ResumeDashboard as its parent in routes.js, add a button that
// opens it, and take it off the parked list in tests/app/app-cleanup.test.js.
import ResumeFinishScreen from "../screens/Resume/ResumeFinish"; // P3d (resumeFinish): the finish moment
import ResumeGapCheckScreen from "../screens/Resume/ResumeGapCheck"; // resume full fix (resumeV2): the gap check
const ResumeShareScreen = accountOnly(ResumeShareScreenBase, { title: "share resume" });
const ResumeStudioScreen = accountOnly(ResumeStudioScreenBase, { title: "resume studio" }); // FLAG_RESUME_STUDIO_V2

const Stack = createNativeStackNavigator();

// Stack header: the design-system ScreenHeader, below the status bar
const CustomHeader = ({ title, showBack, onBack }) => {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.headerContainer, { paddingTop: insets.top }]}>
      <ScreenHeader title={title || 'resume'} showBack={showBack} onBack={onBack} />
    </View>
  );
};

export default function ResumeStack() {
  return (
    <Stack.Navigator screenLayout={campusScreen} 
      screenOptions={{ 
        headerShown: true,
        header: ({ route, options }) => (
          <CustomHeader 
            title={options.title || route.name} 
            showBack 
          />
        ),
        cardStyle: { backgroundColor: T.paper }
      }}
    >
      <Stack.Screen 
        name="ResumeDashboard" 
        component={ResumeDashboardScreen}
        options={{ title: 'build resume' }}
      />
      
      <Stack.Screen 
        name="ResumeBuilder" 
        component={ResumeBuilderScreen}
        options={{headerShown: false}}
        
      />
      
      <Stack.Screen 
        name="ResumeView" 
        component={ResumeViewScreen}
        options={{ 
          headerShown: false,  // Full screen view — no header
        }}
      />
      
      <Stack.Screen
        name="ResumeStart"
        component={ResumeStartScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="ResumeCoachChat"
        component={ResumeCoachChatScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="ResumeFinish"
        component={ResumeFinishScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="ResumeGapCheck"
        component={ResumeGapCheckScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="ResumeFeedback"
        component={ResumeFeedbackScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen
        name="ResumeImportReview"
        component={ResumeImportReviewScreen}
        options={{ headerShown: false }}
      />

      <Stack.Screen 
        name="ResumeTemplate" 
        component={ResumeTemplateScreen}
         options={{headerShown: false}}
      />
      
      <Stack.Screen 
        name="ResumeShare" 
        component={ResumeShareScreen}
         options={{headerShown: false}}
      />
      
      <Stack.Screen 
        name="ResumeAnalytics" 
        component={ResumeAnalyticsScreen}
         options={{headerShown: false}}
      />
      
      <Stack.Screen 
        name="ResumeSettings" 
        component={ResumeSettingsScreen}
         options={{headerShown: false}}
      />

      <Stack.Screen
        name="ResumeStudio"
        component={ResumeStudioScreen}
        options={{ headerShown: false }}
      />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  headerContainer: { backgroundColor: T.paper },
});
