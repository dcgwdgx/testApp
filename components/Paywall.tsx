import { useEffect, useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, Modal, ActivityIndicator, Platform, ScrollView } from 'react-native';
import { currentPurchase, loadPrices, purchaseTier, subscribePurchases, TIERS } from '../lib/purchases';
import { Colors, FontSize, Spacing, Radius } from '../lib/theme';

interface Props {
  visible: boolean;
  onClose: () => void;
}

export default function Paywall({ visible, onClose }: Props) {
  const [buying, setBuying] = useState<string>();
  const [prices, setPrices] = useState<Record<string, string> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!visible || Platform.OS === 'web') return;
    let active = true;
    setBuying(currentPurchase());
    setPrices(null);
    void loadPrices().then(value => {
      if (active) setPrices(value);
    }).catch(() => {
      if (active) setPrices({});
    });
    const stop = subscribePurchases(outcome => {
      setBuying(currentPurchase());
      if (outcome === 'credited') onClose();
    });
    return () => {
      active = false;
      stop();
    };
  }, [visible, attempt, onClose]);

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView style={styles.card} contentContainerStyle={styles.content}>
          <Text style={styles.title}>Portrait packs</Text>
          {Platform.OS === 'web' ? (
            <Text style={styles.note}>Purchases are available in the iOS and Android apps.</Text>
          ) : (
            <>
              <Text style={styles.note}>One-time purchase · No subscription</Text>
              {prices === null ? <ActivityIndicator color={Colors.primary} /> : (
                TIERS.map(tier => (
                  <TouchableOpacity
                    key={tier.id}
                    style={[styles.tier, !prices[tier.id] && styles.unavailable]}
                    onPress={() => {
                      if (currentPurchase()) return;
                      setBuying(tier.id);
                      void purchaseTier(tier.id);
                    }}
                    disabled={!!buying || !prices[tier.id]}
                    accessibilityRole="button"
                  >
                    <Text style={styles.tierLabel}>{tier.credits} portraits</Text>
                    {buying === tier.id
                      ? <ActivityIndicator color={Colors.primary} />
                      : <Text style={styles.price}>{prices[tier.id] || 'Unavailable'}</Text>}
                  </TouchableOpacity>
                ))
              )}
              {prices && TIERS.some(tier => !prices[tier.id]) && !buying && (
                <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(n => n + 1)} style={styles.action}>
                  <Text style={styles.price}>Retry store connection</Text>
                </TouchableOpacity>
              )}
              <Text style={styles.note}>{buying
                ? 'Waiting for the store. You can close this window while your order is processed.'
                : 'Credits stay on this device. Uninstalling the app or clearing its data removes unused credits.'}</Text>
            </>
          )}
          <TouchableOpacity style={styles.action} onPress={onClose} accessibilityRole="button">
            <Text style={styles.tierLabel}>Close</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(32,22,18,0.55)', justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },
  card: { flexGrow: 0, maxHeight: '90%', backgroundColor: Colors.background, borderRadius: Radius.xl, width: '100%', maxWidth: 390 },
  content: { padding: Spacing.xl, gap: Spacing.md },
  title: { fontSize: FontSize.xxl, fontWeight: '800', color: Colors.text, textAlign: 'center' },
  note: { fontSize: FontSize.sm, lineHeight: 19, color: Colors.textMuted, textAlign: 'center' },
  tier: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.sm,
    alignItems: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.lg,
    padding: Spacing.lg, backgroundColor: Colors.surface,
  },
  unavailable: { opacity: 0.65 },
  tierLabel: { fontSize: FontSize.md, fontWeight: '600', color: Colors.text },
  price: { fontSize: FontSize.md, fontWeight: '700', color: Colors.primary },
  action: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
