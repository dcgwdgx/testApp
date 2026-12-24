import { useEffect, useState } from 'react';
import { StyleSheet, ScrollView, Text } from 'react-native';
import { useRouter } from 'expo-router';
import ResultView from '../components/ResultView';
import { getResult, releaseResult } from '../lib/cache';
import { editPhoto } from '../lib/photoCache';
import { Colors, Spacing } from '../lib/theme';
import { trackEvent } from '../lib/analytics';

export default function ResultScreen() {
  const router = useRouter();
  const [portrait] = useState(getResult);

  useEffect(() => {
    if (!portrait) {
      router.replace('/generate');
      return;
    }
    releaseResult(portrait);
    void trackEvent('result_viewed');
  }, [portrait, router]);

  if (!portrait) return null;

  const create = (original: string | null) => {
    editPhoto(original);
    router.dismissTo('/generate');
  };

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {portrait.historyFailed && (
        <Text accessibilityRole="alert" style={styles.warning}>
          History could not be saved. Save this portrait to your gallery before leaving.
        </Text>
      )}
      {portrait.balanceFailed && (
        <Text accessibilityRole="alert" style={styles.warning}>
          Your balance could not be updated. Save your portrait and check your device storage.
        </Text>
      )}
      <ResultView
        imageUrl={portrait.resultBase64}
        originalUri={portrait.originalBase64}
        onRetry={() => create(null)}
        onNewStyle={() => create(portrait.originalBase64)}
        onViewHistory={() => portrait.fromHistory ? router.back() : router.push('/history')}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: Spacing.xl, paddingBottom: 60, maxWidth: 600, width: '100%', alignSelf: 'center' },
  warning: { color: Colors.error, paddingBottom: Spacing.md },
});
