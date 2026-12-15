import LoadingRing from "../../ui/LoadingRing";
import React, { useState, useContext, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ResumeContext } from '../../context/ResumeContext';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import ScreenHeader from "../../ui/ScreenHeader";
import Button from "../../ui/Button";
import Sheet from "../../ui/Sheet";
import useFlag from "../../hooks/useFlag";
function SettingSection({ title, icon, children }) {
  return (
    <View style={styles.settingSection}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionIcon}><Ionicons name={icon} size={19} color={T.ink} /></View>
        <Text accessibilityRole="header" style={styles.sectionTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{title}</Text>
      </View>
      <View style={styles.sectionContent}>{children}</View>
    </View>
  );
}

function SettingRow({ label, description, value, onValueChange, type = "switch", options = [], onOpen }) {
  const selected = options.find((option) => option.value === value)?.label ?? value;
  return (
    <View style={styles.settingRow}>
      <View style={styles.settingRowLeft}>
        <Text style={styles.settingLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
        {!!description && <Text style={styles.settingDescription} maxFontSizeMultiplier={MAX_FONT_SCALE}>{description}</Text>}
      </View>
      {type === "switch" ? (
        <Switch value={value} onValueChange={onValueChange} accessibilityLabel={label} trackColor={{ false: T.handle, true: T.yellow }} thumbColor={T.white} />
      ) : (
        <TouchableOpacity
          style={styles.selectButton}
          onPress={() => onOpen({ label, value, options, onValueChange })}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${selected ?? "choose"}`}
        >
          <Text style={styles.selectText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{selected ?? "Choose"}</Text>
          <Ionicons name="chevron-down" size={15} color={T.textMuted} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const ResumeSettingsScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const { resumeId } = route.params || {};
  const studioOn = useFlag("resumeStudioV2") === true;
  const { resumes, updateResume, loading } = useContext(ResumeContext);

  const [settings, setSettings] = useState({
    visibility: 'public',
    allowDownload: true,
    allowSharing: true,
    showContactInfo: true,
    showSocialLinks: true,
    showSkills: true,
    showExperience: true,
    showEducation: true,
    showCertifications: true,
    showProjects: true,
    showLanguages: true,
    showInterests: true,
    showReferences: true,
    fontSize: 'medium',
    colorScheme: 'blue',
    language: 'en',
    autoSave: true,
    saveInterval: 30,
    maxResumes: 5,
    defaultTemplate: 'modern',
  });

  const [resume, setResume] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [picker, setPicker] = useState(null);

  useEffect(() => {
    if (resumeId) {
      const found = resumes.find(r => r._id === resumeId);
      if (found) {
        setResume(found);
        // Load saved settings if any
        loadSettings(found._id);
      }
    } else if (resumes.length > 0) {
      setResume(resumes[0]);
      loadSettings(resumes[0]._id);
    }
  }, [resumeId, resumes]);

  const loadSettings = async (id) => {
    try {
      const savedSettings = await AsyncStorage.getItem(`resume_settings_${id}`);
      if (savedSettings) {
        setSettings(JSON.parse(savedSettings));
      }
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  };

  const saveSettings = async () => {
    try {
      setIsLoading(true);
      if (resume) {
        await AsyncStorage.setItem(
          `resume_settings_${resume._id}`,
          JSON.stringify(settings)
        );
        
        // Update resume with settings
        await updateResume(resume._id, {
          settings: settings
        });
        
        Alert.alert('Saved', 'Your resume settings are saved.');
      }
    } catch {
      Alert.alert('Error', 'Failed to save settings');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetDefaults = () => {
    Alert.alert(
      'Reset Settings',
      'Are you sure you want to reset all settings to default values?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            setSettings({
              visibility: 'public',
              allowDownload: true,
              allowSharing: true,
              showContactInfo: true,
              showSocialLinks: true,
              showSkills: true,
              showExperience: true,
              showEducation: true,
              showCertifications: true,
              showProjects: true,
              showLanguages: true,
              showInterests: true,
              showReferences: true,
              fontSize: 'medium',
              colorScheme: 'blue',
              language: 'en',
              autoSave: true,
              saveInterval: 30,
              maxResumes: 5,
              defaultTemplate: 'modern',
            });
            Alert.alert('Success', 'Settings reset to defaults');
          }
        }
      ]
    );
  };

  if (loading && !resume) {
    return (
      <View style={styles.loadingContainer}>
        <LoadingRing size="large" />
        <Text style={styles.loadingText}>loading settings...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="resume settings" onBack={() => navigation.goBack()} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.intro}>
          <View style={styles.sectionIcon}><Ionicons name="document-text-outline" size={19} color={T.ink} /></View>
          <Text style={styles.introText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Manage who can view your resume, what it shows, and how it looks.</Text>
        </View>

        {studioOn && resume && (
          <SettingSection title="Resume Studio" icon="sparkles-outline">
            <TouchableOpacity style={styles.settingRow} accessibilityRole="button" onPress={() => navigation.navigate("ResumeStudio", { resumeId: resume._id, fresh: true })}>
              <View style={styles.sectionIcon}><Ionicons name="briefcase-outline" size={18} color={T.ink} /></View>
              <View style={styles.settingRowLeft}>
                <Text style={styles.settingLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Tailor for a job</Text>
                <Text style={styles.settingDescription} maxFontSizeMultiplier={MAX_FONT_SCALE}>Review suggested changes for a specific role.</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={T.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.settingRow} accessibilityRole="button" onPress={() => navigation.navigate("ResumeStudio", { view: "versions" })}>
              <View style={styles.sectionIcon}><Ionicons name="layers-outline" size={18} color={T.ink} /></View>
              <View style={styles.settingRowLeft}>
                <Text style={styles.settingLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>My versions</Text>
                <Text style={styles.settingDescription} maxFontSizeMultiplier={MAX_FONT_SCALE}>Find and download your approved versions.</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={T.textMuted} />
            </TouchableOpacity>
          </SettingSection>
        )}

        {/* Visibility Settings */}
        <SettingSection title="Visibility & Privacy" icon="eye-outline">
          <SettingRow
            label="Resume Visibility"
            description="Who can view your resume"
            value={settings.visibility}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, visibility: val }))}
            type="select"
            onOpen={setPicker}
            options={[
              { label: 'Public', value: 'public' },
              { label: 'Private', value: 'private' },
              { label: 'Unlisted', value: 'unlisted' },
            ]}
          />
          <SettingRow
            label="Allow Download"
            description="Allow others to download your resume"
            value={settings.allowDownload}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, allowDownload: val }))}
          />
          <SettingRow
            label="Allow Sharing"
            description="Allow others to share your resume"
            value={settings.allowSharing}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, allowSharing: val }))}
          />
        </SettingSection>

        {/* Display Settings */}
        <SettingSection title="Display Options" icon="options-outline">
          <SettingRow
            label="Show Contact Info"
            value={settings.showContactInfo}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, showContactInfo: val }))}
          />
          <SettingRow
            label="Show Social Links"
            value={settings.showSocialLinks}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, showSocialLinks: val }))}
          />
          <SettingRow
            label="Show Skills"
            value={settings.showSkills}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, showSkills: val }))}
          />
          <SettingRow
            label="Show Experience"
            value={settings.showExperience}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, showExperience: val }))}
          />
          <SettingRow
            label="Show Education"
            value={settings.showEducation}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, showEducation: val }))}
          />
          <SettingRow
            label="Show Certifications"
            value={settings.showCertifications}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, showCertifications: val }))}
          />
          <SettingRow
            label="Show Projects"
            value={settings.showProjects}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, showProjects: val }))}
          />
          <SettingRow
            label="Show Languages"
            value={settings.showLanguages}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, showLanguages: val }))}
          />
          <SettingRow
            label="Show Interests"
            value={settings.showInterests}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, showInterests: val }))}
          />
          <SettingRow
            label="Show References"
            value={settings.showReferences}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, showReferences: val }))}
          />
        </SettingSection>

        {/* Appearance Settings */}
        <SettingSection title="Appearance" icon="color-palette-outline">
          <SettingRow
            label="Font Size"
            value={settings.fontSize}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, fontSize: val }))}
            type="select"
            onOpen={setPicker}
            options={[
              { label: 'Small', value: 'small' },
              { label: 'Medium', value: 'medium' },
              { label: 'Large', value: 'large' },
            ]}
          />
          <SettingRow
            label="Color Scheme"
            value={settings.colorScheme}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, colorScheme: val }))}
            type="select"
            onOpen={setPicker}
            options={[
              { label: 'Blue', value: 'blue' },
              { label: 'Green', value: 'green' },
              { label: 'Purple', value: 'purple' },
              { label: 'Red', value: 'red' },
              { label: 'Orange', value: 'orange' },
            ]}
          />
          <SettingRow
            label="Default Template"
            value={settings.defaultTemplate}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, defaultTemplate: val }))}
            type="select"
            onOpen={setPicker}
            options={[
              { label: 'Modern', value: 'modern' },
              { label: 'Classic', value: 'classic' },
              { label: 'Creative', value: 'creative' },
              { label: 'Minimal', value: 'minimal' },
              { label: 'Professional', value: 'professional' },
            ]}
          />
          <SettingRow
            label="Language"
            value={settings.language}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, language: val }))}
            type="select"
            onOpen={setPicker}
            options={[
              { label: 'English', value: 'en' },
              { label: 'Spanish', value: 'es' },
              { label: 'French', value: 'fr' },
              { label: 'German', value: 'de' },
            ]}
          />
        </SettingSection>

        {/* Auto-save Settings */}
        <SettingSection title="Auto-Save" icon="save-outline">
          <SettingRow
            label="Auto-Save"
            description="Automatically save changes"
            value={settings.autoSave}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, autoSave: val }))}
          />
          {settings.autoSave && (
            <SettingRow
              label="Save Interval (seconds)"
              value={settings.saveInterval}
              onValueChange={(val) => setSettings((previous) => ({ ...previous, saveInterval: val }))}
              type="select"
              onOpen={setPicker}
              options={[
                { label: '15 seconds', value: 15 },
                { label: '30 seconds', value: 30 },
                { label: '60 seconds', value: 60 },
                { label: '120 seconds', value: 120 },
              ]}
            />
          )}
        </SettingSection>

        {/* Account Settings */}
        <SettingSection title="Account" icon="person-outline">
          <SettingRow
            label="Maximum Resumes"
            value={settings.maxResumes}
            onValueChange={(val) => setSettings((previous) => ({ ...previous, maxResumes: val }))}
            type="select"
            onOpen={setPicker}
            options={[
              { label: '3', value: 3 },
              { label: '5', value: 5 },
              { label: '10', value: 10 },
              { label: 'Unlimited', value: -1 },
            ]}
          />
          {/* fix/app-batch1: "delete all resumes" removed: it had no handler and the server has no delete-all
              endpoint (only DELETE /resume/:id); a resume is deleted from its own menu */}
        </SettingSection>

      </ScrollView>
      <View style={styles.actionContainer}>
        <Button accessibilityLabel="Reset defaults" variant="secondary" full={false} style={styles.resetButton} icon={<Ionicons name="refresh-outline" size={16} color={T.ink} />} onPress={handleResetDefaults} disabled={isLoading || !resume} />
        <View style={styles.saveSlot}>
          <Button title="Save settings" variant="accent" icon={<Ionicons name="checkmark-outline" size={18} color={T.ink} />} onPress={saveSettings} loading={isLoading} disabled={!resume} />
        </View>
      </View>
      <Sheet visible={!!picker} title={picker?.label} onClose={() => setPicker(null)}>
        {picker?.options.map((option) => {
          const selected = option.value === picker.value;
          return (
            <TouchableOpacity
              key={option.value}
              style={[styles.option, selected && styles.selectedOption]}
              onPress={() => { picker.onValueChange(option.value); setPicker(null); }}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
            >
              <Text style={styles.optionLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{option.label}</Text>
              {selected && <Ionicons name="checkmark-circle" size={20} color={T.ink} />}
            </TouchableOpacity>
          );
        })}
      </Sheet>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.paper },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: T.paper },
  loadingText: { marginTop: 12, color: T.textMuted, fontSize: 14, fontFamily: F.body },
  scrollContent: { paddingHorizontal: 14, paddingBottom: 16, gap: 12 },
  intro: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, backgroundColor: T.yellowSoft, borderRadius: 14 },
  introText: { flex: 1, fontFamily: F.body, fontSize: 14, color: T.ink },
  settingSection: { backgroundColor: T.card, borderRadius: 16, borderWidth: 1, borderColor: T.line },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 9, padding: 12 },
  sectionIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: T.yellowSoft, alignItems: "center", justifyContent: "center" },
  sectionTitle: { flex: 1, fontSize: 16, fontFamily: F.headingBold, color: T.ink },
  sectionContent: { paddingHorizontal: 12 },
  settingRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, minHeight: 52, borderTopWidth: 1, borderTopColor: T.lineSoft },
  settingRowLeft: { flex: 1, minWidth: 0 },
  settingLabel: { fontSize: 14, fontFamily: F.bodySemi, color: T.ink },
  settingDescription: { fontSize: 12, fontFamily: F.body, color: T.textMuted, marginTop: 2 },
  selectButton: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, maxWidth: "50%", paddingHorizontal: 9, paddingVertical: 6, backgroundColor: T.sand, borderRadius: 10 },
  selectText: { flexShrink: 1, fontSize: 13, fontFamily: F.bodyBold, color: T.ink },
  actionContainer: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, backgroundColor: T.card, borderTopWidth: 1, borderTopColor: T.line },
  resetButton: { width: 52, paddingHorizontal: 0 },
  saveSlot: { flex: 1, minWidth: 0 },
  option: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, padding: 10, marginBottom: 6, borderRadius: 12, borderWidth: 1, borderColor: T.line },
  selectedOption: { backgroundColor: T.yellowSoft, borderColor: T.yellow },
  optionLabel: { flex: 1, fontSize: 14, fontFamily: F.bodySemi, color: T.ink },
});

export default ResumeSettingsScreen;
