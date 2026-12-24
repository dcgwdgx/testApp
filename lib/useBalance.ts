import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { getBalance, subscribeBalance, type Balance } from './wallet';

export function useBalance() {
  const [balance, setBalance] = useState<Balance | null>(null);
  useFocusEffect(useCallback(() => {
    let current = true;
    const unsubscribe = subscribeBalance(value => {
      current = false;
      setBalance(value);
    });
    void getBalance().then(value => {
      if (current) setBalance(value);
    }).catch(() => {
      if (current) setBalance(null);
    });
    return () => {
      current = false;
      unsubscribe();
    };
  }, []));
  return balance;
}
