import { useState, useRef, useCallback } from 'react';
import { StyleSheet, View, Text, Image, TouchableOpacity, Alert, ScrollView, ActivityIndicator, Modal } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import StylePicker from '../components/StylePicker';
import StrengthSlider from '../components/StrengthSlider';
import LoadingOverlay from '../components/LoadingOverlay';
import Paywall from '../components/Paywall';
import { pickAndResizeImage } from '../components/imagePicker';
import { generatePortrait } from '../lib/api';
import { setResult } from '../lib/cache';
import { takePhoto } from '../lib/photoCache';
import { saveToHistory } from '../lib/history';
import { STYLES, type Style } from '../lib/styles';
import { Colors, FontSize, Spacing, Radius } from '../lib/theme';
import { getBalance, spendPortrait } from '../lib/wallet';
import { useBalance } from '../lib/useBalance';
import { trackEvent } from '../lib/analytics';

export default function GenerateScreen() {
  const router = useRouter();
  const { style } = useLocalSearchParams<{ style?: string }>();
  const [image, setImage] = useState<{ uri: string; base64: string } | null>(null);
  const [selectedStyle, setSelectedStyle] = useState<Style | null>(() => STYLES.find(s => s.id === style) ?? null);
  const [strength, setStrength] = useState(0.5);
  const [status, setStatus] = useState('');
  const [picking, setPicking] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [consentVisible, setConsentVisible] = useState(false);
  const balance = useBalance();
  const active = useRef<AbortController | null>(null);
  const focused = useRef(false);
  const committing = useRef(false);
  // Consent is bound to the selected photo and parameters, and is consumed once.
  const pendingConsent = useRef<{ image: NonNullable<typeof image>; styleId: string; strength: number } | null>(null);
  const loading = !!status;
  const exhausted = balance && !balance.free && balance.credits === 0;

  useFocusEffect(useCallback(() => {
    focused.current = true;
    const original = takePhoto();
    if (original !== undefined) {
      setImage(original ? { uri: original, base64: original.split(',')[1] } : null);
      setSelectedStyle(null);
      setStrength(0.5);
    }
    return () => {
      focused.current = false;
      pendingConsent.current = null;
      setConsentVisible(false);
      active.current?.abort();
    };
  }, []));

  const closePaywall = useCallback(() => setShowPaywall(false), []);
  const openPaywall = () => {
    setShowPaywall(true);
    void trackEvent('paywall_viewed', { credits: balance?.credits ?? 0, freeRemaining: balance?.free ? 1 : 0 });
  };

  const handlePickImage = async () => {
    if (picking || active.current || pendingConsent.current) return;
    setPicking(true);
    try {
      const result = await pickAndResizeImage();
      if (!result || !focused.current) return;
      setImage(result);
      void trackEvent('photo_selected');
    } catch {
      Alert.alert('Unable to open photo', 'Choose another image and check your photo permissions.');
    } finally {
      setPicking(false);
    }
  };

  const handleCancel = () => {
    if (!committing.current) active.current?.abort();
  };

  const handleGenerate = async () => {
    if (!focused.current || !image || !selectedStyle || active.current || picking) return;
    // 在第一次异步读余额前加锁，防止连点产生两个计费请求。
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setStatus('starting');
    try {
      const available = await getBalance();
      if (signal.aborted) return;
      if (!available.free && !available.credits) {
        openPaywall();
        return;
      }
      void trackEvent('generate_started', { styleId: selectedStyle.id });
      const resultBase64 = await generatePortrait({
        imageBase64: image.base64, styleId: selectedStyle.id, strength, signal,
      }, setStatus);
      if (signal.aborted) return;

      // 进入本地交付后停止响应取消，历史或余额异常都不能让用户丢失已生成的图片。
      committing.current = true;
      setStatus('saving');
      const portrait = { originalBase64: 'data:image/jpeg;base64,' + image.base64, resultBase64 };
      const [history, payment] = await Promise.allSettled([
        saveToHistory({ ...portrait, styleId: selectedStyle.id, styleLabel: selectedStyle.label }),
        spendPortrait(),
      ]);
      const historyFailed = history.status === 'rejected';
      const balanceFailed = payment.status === 'rejected';
      void trackEvent('generate_succeeded', { styleId: selectedStyle.id, historyFailed, balanceFailed });
      if (!focused.current) return;
      setResult({ ...portrait, historyFailed, balanceFailed });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.push('/result');
    } catch (error) {
      if (signal.aborted) return;
      void trackEvent('generate_failed', { styleId: selectedStyle.id });
      Alert.alert('Generation failed', (error instanceof Error ? error.message : 'Please try again.') + ' No credit was used.');
    } finally {
      committing.current = false;
      active.current = null;
      setStatus('');
    }
  };

  const requestPhotoConsent = () => {
    if (!focused.current || !image || !selectedStyle || active.current || picking || pendingConsent.current) return;
    pendingConsent.current = { image, styleId: selectedStyle.id, strength };
    setConsentVisible(true);
  };

  const cancelPhotoConsent = () => {
    pendingConsent.current = null;
    setConsentVisible(false);
  };

  const confirmPhotoConsent = () => {
    const consent = pendingConsent.current;
    cancelPhotoConsent();
    if (!consent || !focused.current || consent.image !== image ||
      consent.styleId !== selectedStyle?.id || consent.strength !== strength) return;
    void handleGenerate();
  };

  const canGenerate = !!image && !!selectedStyle && !loading && !picking && !consentVisible;
  const action = !selectedStyle ? 'Choose a design first' : exhausted
    ? 'View portrait packs' : `Create · ${selectedStyle.label}`;

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {!image ? (
        <TouchableOpacity
          style={styles.pickerArea}
          onPress={handlePickImage}
          disabled={loading || picking}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Upload pet photo from gallery"
        >
          {picking ? <ActivityIndicator color={Colors.primary} /> : <Text style={styles.pickerEmoji}>＋</Text>}
          <Text style={styles.pickerTitle}>Choose a pet photo</Text>
          <Text style={styles.pickerSubtitle}>A clear, well-lit face works best</Text>
        </TouchableOpacity>
      ) : (
        <View>
          <Image
            source={{ uri: image.uri }}
            style={styles.preview}
            resizeMode="cover"
            accessibilityLabel="Your uploaded pet photo"
          />
          <TouchableOpacity
            style={styles.changeBtn}
            onPress={handlePickImage}
            disabled={loading || picking}
            accessibilityRole="button"
            accessibilityLabel="Change photo"
          >
            <Text style={styles.changeText}>{picking ? 'Preparing…' : 'Change photo'}</Text>
          </TouchableOpacity>
        </View>
      )}

      <StylePicker
        styleList={STYLES}
        selectedId={selectedStyle?.id ?? null}
        onSelect={(s) => {
          setSelectedStyle(s);
          void trackEvent('style_selected', { styleId: s.id, category: s.category });
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }}
        disabled={loading}
      />

      {image && selectedStyle && (
        <StrengthSlider value={strength} onChange={setStrength} disabled={loading} />
      )}

      {image && (
        <>
          {balance && <Text style={styles.freeCount}>{balance.free ? 'Your first portrait is free' :
            exhausted ? 'No credits left · Choose a pack to continue' :
            `${balance.credits} credits left · 1 credit per portrait`}</Text>}
          <TouchableOpacity
            style={[styles.generateBtn, !canGenerate && styles.generateBtnDisabled]}
            onPress={exhausted ? openPaywall : requestPhotoConsent}
            disabled={!canGenerate}
            accessibilityRole="button"
          >
            <Text style={canGenerate ? styles.generateText : styles.generateTextDisabled}>{action}</Text>
          </TouchableOpacity>
          <Text style={styles.freeCount}>You’ll be asked to allow sending your photo to Volcengine for AI processing before each portrait.</Text>
          {!exhausted && (
            <TouchableOpacity accessibilityRole="button" style={styles.creditsLink} onPress={openPaywall}>
              <Text style={styles.creditsLinkText}>Get portrait packs</Text>
            </TouchableOpacity>
          )}
        </>
      )}

      <Modal visible={consentVisible} transparent animationType="fade" onRequestClose={cancelPhotoConsent}>
        <View style={styles.consentBackdrop}>
          <View style={styles.consentCard} accessibilityViewIsModal>
            <ScrollView contentContainerStyle={styles.consentContent} bounces={false}>
              <Text style={styles.consentTitle} accessibilityRole="header">Allow photo sharing?</Text>
              <Text style={styles.consentText}>Your selected photo will be uploaded to our server and then sent to Volcengine, a third-party AI provider, to generate your portrait.</Text>
              <Text style={styles.consentText}>Only share photos you have permission to use. Avoid photos containing identifiable people. Cancel to continue without uploading your photo or using a credit.</Text>
              <TouchableOpacity style={styles.generateBtn} accessibilityRole="button" accessibilityLabel="Allow photo sharing and create portrait" onPress={confirmPhotoConsent}>
                <Text style={styles.generateText}>Allow &amp; create</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.consentCancel} accessibilityRole="button" onPress={cancelPhotoConsent}>
                <Text style={styles.creditsLinkText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
      <LoadingOverlay visible={loading} status={status} onCancel={status === 'saving' ? undefined : handleCancel} />
      <Paywall visible={showPaywall} onClose={closePaywall} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: Spacing.xl, paddingBottom: 60, maxWidth: 560, width: '100%', alignSelf: 'center' },
  pickerArea: {
    borderWidth: 2, borderColor: Colors.border, borderStyle: 'dashed',
    borderRadius: Radius.xl, height: 210,
    justifyContent: 'center', alignItems: 'center',
    backgroundColor: Colors.surface, gap: Spacing.sm,
  },
  pickerEmoji: { fontSize: 44, color: Colors.primary },
  pickerTitle: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.text },
  pickerSubtitle: { fontSize: FontSize.sm + 1, color: Colors.textMuted },
  preview: { width: '100%', maxWidth: 280, alignSelf: 'center', aspectRatio: 1, borderRadius: Radius.xl },
  changeBtn: { marginTop: 10, alignSelf: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.lg },
  changeText: { color: Colors.primary, fontSize: FontSize.sm + 1, fontWeight: '600' },
  generateBtn: {
    backgroundColor: Colors.primary, borderRadius: Radius.lg,
    paddingVertical: Spacing.lg + 2, alignItems: 'center', marginTop: Spacing.sm,
  },
  freeCount: { fontSize: FontSize.sm, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.sm },
  creditsLink: { minHeight: 44, justifyContent: 'center', alignItems: 'center', marginTop: Spacing.lg },
  creditsLinkText: { fontSize: FontSize.md, color: Colors.primary },
  generateBtnDisabled: { backgroundColor: Colors.border },
  generateText: { color: Colors.background, fontSize: FontSize.lg, fontWeight: '700' },
  generateTextDisabled: { color: Colors.textMuted, fontSize: FontSize.lg, fontWeight: '600' },
  consentBackdrop: { flex: 1, backgroundColor: 'rgba(41,29,25,0.55)', justifyContent: 'center', alignItems: 'center', padding: Spacing.lg },
  consentCard: { width: '100%', maxWidth: 420, maxHeight: '90%', backgroundColor: Colors.background, borderRadius: Radius.xl },
  consentContent: { padding: Spacing.xl, gap: Spacing.md },
  consentTitle: { fontSize: FontSize.xl, color: Colors.text, fontWeight: '700' },
  consentText: { fontSize: FontSize.md, color: Colors.textSecondary, lineHeight: 22 },
  consentCancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
