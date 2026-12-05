import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
let Notifications: any = null;
if (!(isExpoGo && Platform.OS === 'android')) {
  try {
    Notifications = require('expo-notifications');
  } catch (e) {
    console.log('Failed to load expo-notifications', e);
  }
}
import { useSettings } from '../src/context/SettingsContext';

export default function SetupPermissionsScreen() {
  const router = useRouter();
  const { t, isPushNotificationEnabled, setPushNotificationEnabled } = useSettings();
  
  const [locationGranted, setLocationGranted] = useState(false);
  const [notificationGranted, setNotificationGranted] = useState(isPushNotificationEnabled);

  const requestLocationPermission = async () => {
    if (locationGranted) return;
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status === 'granted') {
      setLocationGranted(true);
    }
  };

  const requestNotificationPermission = async () => {
    if (notificationGranted || !Notifications) return;
    const { status } = await Notifications.requestPermissionsAsync();
    if (status === 'granted') {
      setNotificationGranted(true);
      setPushNotificationEnabled(true);
    }
  };

  const handleFinish = async () => {
    await AsyncStorage.setItem('has_seen_onboarding', 'true');
    router.replace('/auth/login');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FAF8F5" />
      <View style={styles.container}>
        <View style={{alignItems: 'center', marginBottom: 24, marginTop: 20}}>
          <View style={styles.heroIconCircle}>
            <Ionicons name="shield-checkmark" size={44} color="#7C5332" />
          </View>
        </View>
        <Text style={[styles.title, {textAlign: 'center'}]}>{t('allowPermissionsTitle')}</Text>
        <Text style={[styles.subtitle, {textAlign: 'center', marginBottom: 40}]}>{t('allowPermissionsSubtitle')}</Text>
        
        {/* Location Permission */}
        <View style={styles.permCard}>
          <View style={[styles.permIconWrap, { backgroundColor: '#EDE5DC' }]}>
            <Ionicons name="location" size={22} color="#66584A" />
          </View>
          <View style={styles.permInfo}>
            <Text style={styles.permName}>{t('allowLocationTitle')}</Text>
            <Text style={styles.permDesc}>{t('allowLocationDesc')}</Text>
          </View>
          <TouchableOpacity 
            style={[styles.permBtn, locationGranted && styles.permBtnGranted]} 
            onPress={requestLocationPermission}
            disabled={locationGranted}
          >
            <Text style={[styles.permBtnText, locationGranted && {color: '#FFFFFF'}]}>
              {locationGranted ? t('permissionGranted') : t('grantPermission')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Notification Permission */}
        <View style={[styles.permCard, {marginTop: 16}]}>
          <View style={[styles.permIconWrap, { backgroundColor: '#F6DDD7' }]}>
            <Ionicons name="notifications" size={22} color="#B5482B" />
          </View>
          <View style={styles.permInfo}>
            <Text style={styles.permName}>{t('allowNotificationTitle')}</Text>
            <Text style={styles.permDesc}>{t('allowNotificationDesc')}</Text>
          </View>
          <TouchableOpacity 
            style={[styles.permBtn, notificationGranted && styles.permBtnGranted]} 
            onPress={requestNotificationPermission}
            disabled={notificationGranted}
          >
            <Text style={[styles.permBtnText, notificationGranted && {color: '#FFFFFF'}]}>
              {notificationGranted ? t('permissionGranted') : t('grantPermission')}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <TouchableOpacity style={styles.nextButton} onPress={handleFinish} activeOpacity={0.8}>
            <Text style={styles.nextButtonText}>{t('finishSetup')}</Text>
            <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FAF8F5',
  },
  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 40,
  },
  heroIconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#F4E4CE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#2B2928',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#6E665D',
    lineHeight: 20,
  },
  permCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E8E1D8',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  permIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#F4E4CE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  permInfo: {
    flex: 1,
  },
  permName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2B2928',
    marginBottom: 4,
  },
  permDesc: {
    fontSize: 12,
    color: '#7A827E',
    lineHeight: 18,
  },
  permBtn: {
    paddingHorizontal: 16,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F6F4EC',
    borderWidth: 1,
    borderColor: '#E8CCB2',
    marginLeft: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permBtnGranted: {
    backgroundColor: '#111111',
  },
  permBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#7C5332',
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 24,
    backgroundColor: '#FAF8F5',
  },
  nextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#111111',
    height: 52,
    borderRadius: 26,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 4,
  },
  nextButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  }
});
