import { useState, useCallback, useRef } from 'react';
import {
  StyleSheet, View, Text, Image, TouchableOpacity, FlatList, Alert, ActivityIndicator,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { loadHistory, openPortrait, deleteFromHistory, clearHistory, type HistoryEntry } from '../lib/history';
import { setResult } from '../lib/cache';
import { Colors, FontSize, Spacing, Radius } from '../lib/theme';
import { trackEvent } from '../lib/analytics';

export default function HistoryScreen() {
  const router = useRouter();
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState<string>();
  const focused = useRef(false);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    try {
      setEntries(await loadHistory());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    void trackEvent('history_open', { source: 'screen' });
    void refresh();
    return () => { focused.current = false; };
  }, [refresh]));

  const handleView = async (entry: HistoryEntry) => {
    if (busy.current) return;
    busy.current = true;
    setOpening(entry.id);
    try {
      const portrait = await openPortrait(entry.id);
      if (!focused.current) return;
      setResult({ ...portrait, fromHistory: true });
      router.push('/result');
    } catch {
      if (focused.current) Alert.alert('Portrait unavailable', 'The image could not be opened on this device.');
    } finally {
      setOpening(undefined);
      busy.current = false;
    }
  };

  const confirmDelete = (id?: string) => {
    Alert.alert(id ? 'Delete portrait?' : 'Clear history?', id
      ? 'Remove this photo and portrait from history?'
      : 'Remove all photos and portraits from history? Saved gallery copies will stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            if (id) await deleteFromHistory(id);
            else await clearHistory();
          } catch {
            Alert.alert('Could not delete', 'Please try again.');
          }
          await refresh();
        },
      },
    ]);
  };

  if (loading) return <ActivityIndicator style={styles.empty} color={Colors.primary} />;

  return (
    <FlatList
      data={failed ? [] : entries}
      keyExtractor={(e) => e.id}
      contentContainerStyle={styles.list}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{failed ? 'Could not load history' : 'Your gallery is waiting'}</Text>
          <Text style={styles.emptySubtitle}>{failed ? 'Your device may be low on storage.' : 'Your last 10 portraits will appear here.'}</Text>
          <TouchableOpacity accessibilityRole="button" style={styles.clearBtn}
            onPress={() => failed ? void refresh() : router.dismissTo('/generate')}>
            <Text style={styles.styleLabel}>{failed ? 'Try again' : 'Create a portrait'}</Text>
          </TouchableOpacity>
        </View>
      }
      ListHeaderComponent={entries.length || failed ? (
        <TouchableOpacity accessibilityRole="button" style={styles.clearBtn} onPress={() => confirmDelete()}>
          <Text style={styles.clearText}>Clear All</Text>
        </TouchableOpacity>
      ) : null}
      renderItem={({ item }) => (
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.open}
            disabled={!!opening}
            onPress={() => handleView(item)}
            onLongPress={() => confirmDelete(item.id)}
            accessibilityRole="button"
            accessibilityLabel={`View ${item.styleLabel} portrait from ${new Date(item.timestamp).toLocaleDateString()}`}
          >
            <Image source={{ uri: item.thumbnail }} style={styles.thumb} resizeMode="cover" />
            <View style={styles.info}>
              <Text style={styles.styleLabel}>{item.styleLabel}</Text>
              <Text style={styles.date}>{new Date(item.timestamp).toLocaleDateString('en-US', {
                month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
              })}</Text>
            </View>
          </TouchableOpacity>
          {opening === item.id ? <ActivityIndicator /> : (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Delete ${item.styleLabel}`}
              disabled={!!opening} onPress={() => confirmDelete(item.id)} style={styles.delete}>
              <Text style={styles.clearText}>Delete</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    padding: Spacing.xxl - 4,
    paddingBottom: 60,
  },
  empty: {
    alignItems: 'center',
    paddingTop: 100,
  },
  emptyEmoji: {
    fontSize: 48,
    marginBottom: Spacing.lg,
  },
  emptyTitle: {
    fontSize: FontSize.xl,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: Spacing.sm,
  },
  emptySubtitle: {
    fontSize: FontSize.md,
    color: Colors.textMuted,
  },
  clearBtn: {
    minHeight: 44, justifyContent: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.md,
  },
  clearText: {
    color: Colors.error,
    fontSize: FontSize.sm,
    fontWeight: '600',
  },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  delete: { minHeight: 44, justifyContent: 'center' },
  card: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: Spacing.md,
    alignItems: 'center',
  },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: Radius.md,
    backgroundColor: Colors.border,
  },
  info: {
    flex: 1,
    gap: Spacing.xs,
  },
  styleLabel: {
    fontSize: FontSize.lg,
    fontWeight: '600',
    color: Colors.text,
  },
  date: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
  },
});
