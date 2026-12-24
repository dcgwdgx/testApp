import { useState } from 'react';
import { StyleSheet, View, Text, Image, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { STYLES } from '../lib/styles';
import { Colors, FontSize, Spacing, Radius } from '../lib/theme';
import { trackEvent } from '../lib/analytics';
import { useBalance } from '../lib/useBalance';

const examples = [
  { id: 'royal', title: 'Royal', image: require('../assets/royal.jpg') },
  { id: 'memorial_sunrise', title: 'Memory', image: require('../assets/memorial.jpg') },
  { id: 'christmas', title: 'Holiday', image: require('../assets/christmas.jpg') },
];

export default function LandingScreen() {
  const router = useRouter();
  const balance = useBalance();
  const [selected, setSelected] = useState(examples[0]);
  const start = () => {
    void trackEvent('landing_cta', { styleId: selected.id });
    router.push({ pathname: '/generate', params: { style: selected.id } });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <Text style={styles.brand}>Pet Portrait AI</Text>
          <TouchableOpacity style={styles.historyBtn} onPress={() => router.push('/history')}
            accessibilityRole="button" accessibilityLabel="View generation history">
            <Text style={styles.historyText}>History</Text>
          </TouchableOpacity>
        </View>

        <Text accessibilityRole="header" style={styles.hero}>Your pet, in art.</Text>
        <Text style={styles.subtitle}>One photo. {STYLES.length} ways to remember them.</Text>
        <View style={styles.frame}>
          <Image source={selected.image} style={styles.art} accessibilityLabel={`${selected.title} portrait of a golden retriever`} />
          <View style={styles.inset}>
            <Image source={require('../assets/original.jpg')} style={styles.original} accessibilityLabel="Original pet photo" />
            <Text style={styles.caption}>Before</Text>
          </View>
        </View>
        <View style={styles.choices}>
          {examples.map(item => (
            <TouchableOpacity key={item.id} onPress={() => setSelected(item)} accessibilityRole="button"
              accessibilityState={{ selected: selected === item }}
              style={[styles.option, selected === item && styles.chosen]}>
              <Text style={[styles.optionText, selected === item && styles.chosenText]}>{item.title}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={styles.cta} onPress={start} accessibilityRole="button" activeOpacity={0.85}>
          <Text style={styles.ctaText}>{balance?.free ? 'Create my free portrait' : 'Create a portrait'}  →</Text>
        </TouchableOpacity>
        <Text style={styles.note}>{balance?.free ? 'No account or payment needed' :
          balance?.credits ? `${balance.credits} credit${balance.credits === 1 ? '' : 's'} remaining` :
          'One-time packs · No subscription'}</Text>
        <TouchableOpacity style={styles.privacyLink} onPress={() => router.push('/privacy')} accessibilityRole="link">
          <Text style={styles.privacyText}>Privacy Policy</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.sm, width: '100%', maxWidth: 500, alignSelf: 'center' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md },
  brand: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.primary, flexShrink: 1 },
  historyBtn: { justifyContent: 'center', paddingHorizontal: Spacing.md, minHeight: 44 },
  historyText: { fontSize: FontSize.md, fontWeight: '600', color: Colors.text },
  hero: {
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }),
    fontSize: 38, letterSpacing: -1, fontWeight: '700', color: Colors.text,
  },
  subtitle: { fontSize: FontSize.md, color: Colors.textMuted, marginTop: Spacing.xs, marginBottom: Spacing.lg },
  frame: { width: '100%', aspectRatio: 1, borderRadius: Radius.xl, backgroundColor: Colors.surface, overflow: 'hidden' },
  art: { width: '100%', height: '100%' },
  inset: {
    position: 'absolute', left: Spacing.md, bottom: Spacing.md, width: '22%', padding: 3,
    backgroundColor: Colors.background, borderRadius: Radius.md,
  },
  original: { width: '100%', aspectRatio: 1, borderRadius: Radius.sm },
  caption: { fontSize: FontSize.xs, color: Colors.text, textAlign: 'center', fontWeight: '600', marginVertical: 2 },
  choices: { flexDirection: 'row', gap: Spacing.sm, marginVertical: Spacing.lg },
  option: { flex: 1, minHeight: 44, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border, justifyContent: 'center' },
  chosen: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  optionText: { color: Colors.textSecondary, fontWeight: '600', fontSize: FontSize.sm, textAlign: 'center' },
  chosenText: { color: Colors.primary, fontWeight: '800' },
  cta: { backgroundColor: Colors.primary, borderRadius: Radius.lg, padding: Spacing.lg, alignItems: 'center' },
  ctaText: { color: '#FFFFFF', fontSize: FontSize.lg, fontWeight: '700', textAlign: 'center' },
  note: { color: Colors.textSecondary, textAlign: 'center', fontSize: FontSize.sm, marginTop: Spacing.md },
  privacyLink: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  privacyText: { color: Colors.textMuted, fontSize: FontSize.sm, textDecorationLine: 'underline' },
});
