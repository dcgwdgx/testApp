import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Colors } from '../lib/theme';
import { trackEvent } from '../lib/analytics';
import { Alert } from 'react-native';
import { listenForPurchases, subscribePurchases } from '../lib/purchases';

export default function RootLayout() {
  useEffect(() => {
    void trackEvent('app_open');
    const unsubscribe = subscribePurchases(outcome => {
      if (outcome === 'pending') {
        Alert.alert('Awaiting confirmation', 'Your credits will appear after the store confirms payment. Please don’t buy again.');
      } else if (outcome === 'unconfirmed') {
        Alert.alert('Purchase not yet applied', 'Please reopen the app to retry. Do not pay again. If credits are missing, contact support with your order number.');
      } else if (outcome === 'failed') {
        Alert.alert('Purchase failed', 'Please check your store account and connection.');
      }
    });
    const stop = listenForPurchases();
    return () => {
      unsubscribe();
      stop?.();
    };
  }, []);

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: Colors.background },
          headerTitleStyle: { fontWeight: '700', fontSize: 18, color: Colors.text },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: Colors.background },
          headerTintColor: Colors.primary,
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="generate" options={{ title: 'Create Portrait' }} />
        <Stack.Screen name="result" options={{ title: 'Your Portrait' }} />
        <Stack.Screen name="history" options={{ title: 'History' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy Policy' }} />
      </Stack>
    </>
  );
}
