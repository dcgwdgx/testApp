import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Modal, TouchableOpacity } from 'react-native';
import GenerateScreen from '../app/generate';
import { pickAndResizeImage } from '../components/imagePicker';
import { generatePortrait } from '../lib/api';
import { getBalance, spendPortrait } from '../lib/wallet';
import { saveToHistory } from '../lib/history';

jest.mock('expo-router', () => ({
  useFocusEffect: callback => require('react').useEffect(callback, [callback]),
  useLocalSearchParams: () => ({ style: 'royal' }),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(async () => {}),
  impactAsync: jest.fn(async () => {}),
  NotificationFeedbackType: { Success: 'success' },
  ImpactFeedbackStyle: { Light: 'light' },
}));
jest.mock('../components/StylePicker', () => ({ __esModule: true, default: () => null }));
jest.mock('../components/StrengthSlider', () => ({ __esModule: true, default: () => null }));
jest.mock('../components/LoadingOverlay', () => ({ __esModule: true, default: () => null }));
jest.mock('../components/Paywall', () => ({ __esModule: true, default: () => null }));
jest.mock('../components/imagePicker', () => ({ pickAndResizeImage: jest.fn() }));
jest.mock('../lib/api', () => ({ generatePortrait: jest.fn() }));
jest.mock('../lib/cache', () => ({ setResult: jest.fn() }));
jest.mock('../lib/photoCache', () => ({ takePhoto: jest.fn() }));
jest.mock('../lib/history', () => ({ saveToHistory: jest.fn() }));
jest.mock('../lib/styles', () => ({ STYLES: [{ id: 'royal', label: 'Royal', category: 'art' }] }));
jest.mock('../lib/wallet', () => ({ getBalance: jest.fn(), spendPortrait: jest.fn() }));
jest.mock('../lib/useBalance', () => ({ useBalance: () => ({ free: true, credits: 2 }) }));
jest.mock('../lib/analytics', () => ({ trackEvent: jest.fn(async () => {}) }));

beforeEach(() => {
  pickAndResizeImage.mockResolvedValue({ uri: 'file:///pet.jpg', base64: 'selected-pet-photo' });
  getBalance.mockResolvedValue({ free: true, credits: 2 });
  generatePortrait.mockResolvedValue('data:image/jpeg;base64,portrait');
  saveToHistory.mockResolvedValue(undefined);
  spendPortrait.mockResolvedValue(undefined);
});

async function openConsent() {
  render(<GenerateScreen />);
  fireEvent.press(screen.getByLabelText('Upload pet photo from gallery'));
  await waitFor(() => expect(screen.getByText('Create · Royal')).toBeTruthy());
  fireEvent.press(screen.getByText('Create · Royal'));
  expect(screen.getByText('Allow photo sharing?')).toBeTruthy();
  expect(screen.getByText(/sent to Volcengine, a third-party AI provider/)).toBeTruthy();
  expect(generatePortrait).not.toHaveBeenCalled();
  expect(getBalance).not.toHaveBeenCalled();
  expect(spendPortrait).not.toHaveBeenCalled();
  expect(saveToHistory).not.toHaveBeenCalled();
}

test('明确拒绝第三方照片传输时不读扣费余额、不上传、不保存；重新点击仍需单独授权', async () => {
  await openConsent();
  fireEvent.press(screen.getByText('Cancel'));
  expect(generatePortrait).not.toHaveBeenCalled();
  expect(spendPortrait).not.toHaveBeenCalled();
  expect(saveToHistory).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText('Create · Royal'));
  expect(screen.getByText('Allow photo sharing?')).toBeTruthy();
  expect(generatePortrait).not.toHaveBeenCalled();
});

test('只有主动允许才提交当前照片，连点确认只生成一次，成功后才扣次和写历史', async () => {
  await openConsent();
  const allow = screen.UNSAFE_getAllByType(TouchableOpacity).find(node =>
    node.props.accessibilityLabel === 'Allow photo sharing and create portrait');
  expect(allow).toBeTruthy();
  const onPress = allow.props.onPress;
  // Simulate two callbacks in the same native event cycle.
  act(() => { onPress(); onPress(); });
  await waitFor(() => expect(generatePortrait).toHaveBeenCalledTimes(1));
  expect(generatePortrait).toHaveBeenCalledWith(expect.objectContaining({
    imageBase64: 'selected-pet-photo', styleId: 'royal', strength: 0.5,
  }), expect.any(Function));
  await waitFor(() => expect(spendPortrait).toHaveBeenCalledTimes(1));
  expect(saveToHistory).toHaveBeenCalledTimes(1);
  // A further Create requires new permission; previous permission is not cached.
  await waitFor(() => expect(screen.getByText('Create · Royal')).toBeTruthy());
  fireEvent.press(screen.getByText('Create · Royal'));
  expect(screen.getByText('Allow photo sharing?')).toBeTruthy();
  expect(generatePortrait).toHaveBeenCalledTimes(1);
});

test('系统返回关闭授权窗口仍不上传、不扣次', async () => {
  await openConsent();
  fireEvent(screen.UNSAFE_getByType(Modal), 'requestClose');
  expect(generatePortrait).not.toHaveBeenCalled();
  expect(spendPortrait).not.toHaveBeenCalled();
  expect(saveToHistory).not.toHaveBeenCalled();
});

test('授权后余额不足仍不上传、不扣次', async () => {
  await openConsent();
  getBalance.mockResolvedValueOnce({ free: false, credits: 0 });
  fireEvent.press(screen.getByText('Allow & create'));
  await waitFor(() => expect(getBalance).toHaveBeenCalledTimes(1));
  expect(generatePortrait).not.toHaveBeenCalled();
  expect(spendPortrait).not.toHaveBeenCalled();
});
