// src/context/AuthContext.tsx
import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  signInWithCustomToken,
  signInAnonymously,
  linkWithCredential,
  unlink
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp, query, collection, where, getDocs } from 'firebase/firestore';
import { ref, uploadString, uploadBytes, getDownloadURL } from 'firebase/storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { auth, db, storage } from '../config/firebase';
import { UserProfile, UserAddress } from '../types';
import { registerForPushNotificationsAsync, savePushTokenToFirestore } from '../services/notificationService';
import { autoLinkUserOrders } from '../services/orderService';
import { syncUserLoyaltyAndVouchers } from '../services/loyaltyService';
import { formatPhoneNumber, getPhoneVariants } from '../utils/format';
import * as LocalAuthentication from 'expo-local-authentication';

export interface BiometricAccount {
  uid: string;
  displayName: string;
  email: string | null;
  phone?: string | null;
  avatar?: string | null;
  photoURL?: string | null;
  tier?: string;
  profile: any;
  session: { uid: string; email: string | null };
  passkeyUid?: string;
  passkeyKeyId?: string;
  passkeySecret?: string;
  updatedAt: string;
}

interface AuthContextType {
  user: User | null;
  userProfile: UserProfile | null;
  loading: boolean;
  signIn: (email: string, pass: string) => Promise<void>;
  signUp: (email: string, pass: string, name?: string, phone?: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signInWithGoogleCredential: (idToken: string) => Promise<void>;
  signInWithAppleCredential: (idToken: string, rawNonce: string) => Promise<void>;
  signInWithPhoneSession: (phone: string, displayName?: string) => Promise<void>;
  signInWithPhoneResult: (authUid: string, phone: string) => Promise<void>;
  updateUserProfileData: (data: Partial<UserProfile>) => Promise<void>;
  saveAddresses: (addresses: UserAddress[]) => Promise<void>;
  addAddress: (address: UserAddress) => Promise<void>;
  updateAddress: (index: number, address: UserAddress) => Promise<void>;
  deleteAddress: (index: number) => Promise<void>;
  setDefaultAddress: (index: number) => Promise<void>;
  linkGoogleAccount: (idToken: string) => Promise<void>;
  linkAppleAccount: (idToken: string, rawNonce: string) => Promise<void>;
  unlinkProvider: (providerId: string) => Promise<void>;
  signInWithBiometrics: () => Promise<BiometricAccount[] | null>;
  selectBiometricAccount: (account: BiometricAccount) => Promise<void>;
  saveCurrentToBiometrics: () => Promise<void>;
  removeAccountFromBiometrics: (uid: string) => Promise<void>;
  hasBiometricSignKey: () => Promise<boolean>;
  clearBiometricSignKey: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

const STORAGE_KEY_PROFILE = 'tng_user_profile';
const STORAGE_KEY_SESSION = 'tng_user_session';
const STORAGE_KEY_BIOMETRIC_SIGNKEY = '@tiemnhagom_biometric_signkey';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchUserProfile = async (uid: string) => {
    try {
      const userDocRef = doc(db, 'users', uid);
      const snap = await getDoc(userDocRef);
      if (snap.exists()) {
        const rawData = snap.data() as any;

        // Nếu tài khoản này đã được gộp/chuyển tiếp sang tài khoản chính (mergedTo)
        if (rawData.mergedTo && rawData.mergedTo !== uid) {
          const primarySnap = await getDoc(doc(db, 'users', rawData.mergedTo));
          if (primarySnap.exists()) {
            const primaryData = primarySnap.data() as any;
            let sanitizedPoints = primaryData.points !== undefined ? Number(primaryData.points) : 0;
            if (sanitizedPoints === 50 && (!primaryData.totalSpent || Number(primaryData.totalSpent) < 500000)) {
              sanitizedPoints = Math.floor(Number(primaryData.totalSpent || 0) / 10000);
            }
            const primaryAvatar = primaryData.photoURL || primaryData.avatar || auth.currentUser?.photoURL || null;
            const pDob = primaryData.dob || primaryData.birthday || '';
            const resolvedProfile = {
              uid: rawData.mergedTo,
              ...primaryData,
              dob: pDob,
              birthday: pDob,
              points: sanitizedPoints,
              photoURL: primaryAvatar,
              avatar: primaryAvatar,
            };
            setUserProfile(resolvedProfile);
            await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(resolvedProfile));
            await AsyncStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify({ uid: rawData.mergedTo, email: primaryData.email || null }));
            return;
          }
        }

        // Nếu tài khoản hiện tại không có email nhưng có SĐT, kiểm tra xem có tài khoản Email nào đã đăng ký SĐT này trước đó không
        const currentPhone = rawData.phone || rawData.phoneNumber || auth.currentUser?.phoneNumber;
        if (!rawData.email && currentPhone) {
          const variants = getPhoneVariants(currentPhone);
          let primaryDocSnap: any = null;
          for (const p of variants) {
            const qP = query(collection(db, 'users'), where('phone', '==', p));
            const sP = await getDocs(qP);
            const foundEmail = sP.docs.find(d => d.id !== uid && d.data().email && !d.data().isMerged);
            if (foundEmail) {
              primaryDocSnap = foundEmail;
              break;
            }
            const qId = query(collection(db, 'users'), where('identifiers', 'array-contains', p));
            const sId = await getDocs(qId);
            const foundById = sId.docs.find(d => d.id !== uid && d.data().email && !d.data().isMerged);
            if (foundById) {
              primaryDocSnap = foundById;
              break;
            }
          }
          if (primaryDocSnap) {
            // Sáp nhập tài khoản phụ vào tài khoản chính có email
            await setDoc(userDocRef, { isMerged: true, mergedTo: primaryDocSnap.id, updatedAt: new Date().toISOString() }, { merge: true });
            const pData = primaryDocSnap.data() as any;
            let sanitizedPoints = pData.points !== undefined ? Number(pData.points) : 0;
            if (sanitizedPoints === 50 && (!pData.totalSpent || Number(pData.totalSpent) < 500000)) {
              sanitizedPoints = Math.floor(Number(pData.totalSpent || 0) / 10000);
            }
            const pAvatar = pData.photoURL || pData.avatar || auth.currentUser?.photoURL || null;
            const pDob = pData.dob || pData.birthday || '';
            const resolvedProfile = {
              uid: primaryDocSnap.id,
              ...pData,
              dob: pDob,
              birthday: pDob,
              points: sanitizedPoints,
              photoURL: pAvatar,
              avatar: pAvatar,
            };
            setUserProfile(resolvedProfile);
            await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(resolvedProfile));
            await AsyncStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify({ uid: primaryDocSnap.id, email: pData.email || null }));
            return;
          }
        }

        let sanitizedPoints = rawData.points !== undefined ? Number(rawData.points) : 0;
        if (sanitizedPoints === 50 && (!rawData.totalSpent || Number(rawData.totalSpent) < 500000)) {
          sanitizedPoints = Math.floor(Number(rawData.totalSpent || 0) / 10000);
          try {
            await setDoc(userDocRef, { points: sanitizedPoints }, { merge: true });
          } catch (e) {
            // ignore
          }
        }
        // Đồng bộ ngày đăng ký đầu tiên từ Firebase Auth metadata.creationTime nếu có
        const authCreationTime = auth.currentUser?.metadata?.creationTime;
        if (authCreationTime && auth.currentUser?.uid === uid && (!rawData.registeredAt || !rawData.createdAt)) {
          const authCreationIso = new Date(authCreationTime).toISOString();
          rawData.registeredAt = rawData.registeredAt || authCreationIso;
          rawData.createdAt = rawData.createdAt || authCreationIso;
          setDoc(userDocRef, { registeredAt: rawData.registeredAt, createdAt: rawData.createdAt }, { merge: true }).catch(() => {});
        }

        const isDirectPrimarySession = Boolean(auth.currentUser && auth.currentUser.uid === uid);
        let resolvedGoogleLinked = rawData.googleLinked === true;
        let resolvedGoogleEmail: string | null = resolvedGoogleLinked ? (rawData.googleEmail || null) : null;
        let resolvedAppleLinked = rawData.appleLinked === true;
        let resolvedAppleEmail: string | null = resolvedAppleLinked ? (rawData.appleEmail || null) : null;

        if (isDirectPrimarySession && auth.currentUser) {
          const providers = auth.currentUser.providerData || [];
          const googleProviderInfo = providers.find((p) => p?.providerId === 'google.com') || null;
          const appleProviderInfo = providers.find((p) => p?.providerId === 'apple.com') || null;
          const hasGoogleProvider = Boolean(googleProviderInfo);
          const hasAppleProvider = Boolean(appleProviderInfo);

          resolvedGoogleLinked = hasGoogleProvider;
          resolvedGoogleEmail = hasGoogleProvider
            ? (googleProviderInfo?.email || rawData.googleEmail || auth.currentUser.email || rawData.email || null)
            : null;
          resolvedAppleLinked = hasAppleProvider;
          resolvedAppleEmail = hasAppleProvider
            ? (appleProviderInfo?.email || rawData.appleEmail || null)
            : null;

          const providerSyncFields: Record<string, any> = {};
          if (rawData.googleLinked !== hasGoogleProvider) {
            providerSyncFields.googleLinked = hasGoogleProvider;
          }
          if (hasGoogleProvider && resolvedGoogleEmail && rawData.googleEmail !== resolvedGoogleEmail) {
            providerSyncFields.googleEmail = resolvedGoogleEmail;
          } else if (!hasGoogleProvider && rawData.googleEmail) {
            providerSyncFields.googleEmail = null;
          }
          if (rawData.appleLinked !== hasAppleProvider) {
            providerSyncFields.appleLinked = hasAppleProvider;
          }
          if (hasAppleProvider && resolvedAppleEmail && rawData.appleEmail !== resolvedAppleEmail) {
            providerSyncFields.appleEmail = resolvedAppleEmail;
          } else if (!hasAppleProvider && rawData.appleEmail) {
            providerSyncFields.appleEmail = null;
          }
          if (Object.keys(providerSyncFields).length > 0) {
            setDoc(userDocRef, { ...providerSyncFields, updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
          }
        }

        // Đồng bộ 2 chiều giữa avatar (Web) và photoURL (App & Firebase Auth)
        const effectiveAvatar = rawData.photoURL || rawData.avatar || auth.currentUser?.photoURL || null;
        const effectiveDob = rawData.dob || rawData.birthday || '';
        const data = {
          uid,
          ...rawData,
          dob: effectiveDob,
          birthday: effectiveDob,
          points: sanitizedPoints,
          photoURL: effectiveAvatar,
          avatar: effectiveAvatar,
          googleLinked: resolvedGoogleLinked,
          googleEmail: resolvedGoogleEmail,
          appleLinked: resolvedAppleLinked,
          appleEmail: resolvedAppleEmail,
        };
        // Tự động liên kết các đơn hàng cũ theo SĐT và Email, đồng thời đồng bộ điểm gốm & loyalty ngay lập tức
        const uPhone = rawData.phone || rawData.phoneNumber || (Array.isArray(rawData.addresses) && rawData.addresses.find((a: any) => a?.phone)?.phone);
        const uEmail = rawData.email || auth.currentUser?.email;
        if (uPhone || uEmail) {
          try {
            await autoLinkUserOrders(uid, uPhone, uEmail);
            const loyaltyRes = await syncUserLoyaltyAndVouchers(uid, data);
            if (loyaltyRes && loyaltyRes.points !== undefined) {
              data.points = loyaltyRes.points;
              data.totalSpent = loyaltyRes.totalSpent;
              data.membershipTier = loyaltyRes.tier.name;
              data.tier = loyaltyRes.tier.id;
              (data as any).redeemedPoints = loyaltyRes.redeemedPoints;
            }
          } catch (syncErr) {
            console.warn('Lỗi đồng bộ loyalty khi fetchUserProfile:', syncErr);
          }
        }

        setUserProfile(data);
        await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(data));
      } else {
        const isCurrentAuthUser = auth.currentUser?.uid === uid;
        const providers = isCurrentAuthUser ? (auth.currentUser?.providerData || []) : [];
        const googleProviderInfo = providers.find((p) => p?.providerId === 'google.com') || null;
        const appleProviderInfo = providers.find((p) => p?.providerId === 'apple.com') || null;
        const hasGoogleProvider = Boolean(googleProviderInfo);
        const hasAppleProvider = Boolean(appleProviderInfo);
        const initialProfile: UserProfile = {
          uid,
          email: auth.currentUser?.email || '',
          displayName: auth.currentUser?.displayName || 'Khách hàng',
          points: 0,
          tier: 'standard',
          googleLinked: hasGoogleProvider,
          googleEmail: hasGoogleProvider ? (googleProviderInfo?.email || auth.currentUser?.email || null) : null,
          appleLinked: hasAppleProvider,
          appleEmail: hasAppleProvider ? (appleProviderInfo?.email || null) : null,
        };
        await setDoc(userDocRef, { ...initialProfile, createdAt: serverTimestamp() }, { merge: true });
        setUserProfile(initialProfile);
        await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(initialProfile));
      }
    } catch (e) {
      console.warn('Lỗi đọc user profile:', e);
    }
  };

  useEffect(() => {
    // 1. Phục hồi ngay phiên đăng nhập đã lưu trong AsyncStorage
    const restoreSession = async () => {
      try {
        const savedProfileStr = await AsyncStorage.getItem(STORAGE_KEY_PROFILE);
        if (savedProfileStr) {
          const savedProfile = JSON.parse(savedProfileStr);
          const savedDob = savedProfile.dob || savedProfile.birthday || '';
          savedProfile.dob = savedDob;
          savedProfile.birthday = savedDob;
          if (savedProfile.points === 50 && (!savedProfile.totalSpent || Number(savedProfile.totalSpent) < 500000)) {
            savedProfile.points = Math.floor(Number(savedProfile.totalSpent || 0) / 10000);
          }
          setUserProfile(savedProfile);
        }
      } catch (err) {
        console.warn('Lỗi đọc bộ nhớ phiên đăng nhập:', err);
      }
    };
    restoreSession();

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        await AsyncStorage.setItem(
          STORAGE_KEY_SESSION,
          JSON.stringify({ uid: currentUser.uid, email: currentUser.email })
        );
        fetchUserProfile(currentUser.uid).catch((err) => {
          console.warn('Lỗi fetchUserProfile onAuthStateChanged:', err);
        });
        
        // Tự động nâng cấp khóa Passkey bảo mật thật nếu tài khoản này đã lưu Face ID / Vân tay trước đó
        setTimeout(async () => {
          try {
            const accounts = await getStoredBiometricAccounts();
            const idx = accounts.findIndex((a) => a.uid === currentUser.uid || a.session?.uid === currentUser.uid);
            if (idx >= 0 && !accounts[idx].passkeySecret) {
              const idToken = await currentUser.getIdToken();
              const resp = await fetch('https://tiemnhagom.vn/api/passkey-enroll', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({}),
              });
              const data = await resp.json().catch(() => ({}));
              if (resp.ok && data.success && data.keyId && data.passkeySecret) {
                accounts[idx] = {
                  ...accounts[idx],
                  passkeyUid: data.uid || currentUser.uid,
                  passkeyKeyId: data.keyId,
                  passkeySecret: data.passkeySecret,
                  updatedAt: new Date().toISOString(),
                };
                await AsyncStorage.setItem(STORAGE_KEY_BIOMETRIC_SIGNKEY, JSON.stringify(accounts));
              }
            }
          } catch {}
        }, 1800);

        // Đăng ký nhận thông báo đẩy và lưu token
        setTimeout(async () => {
          const token = await registerForPushNotificationsAsync().catch(() => undefined);
          if (token) {
            await savePushTokenToFirestore(currentUser.uid, token);
          }
        }, 3000); // Đợi 3s sau khi login để app mượt mà hơn
      } else {
        // Chỉ xóa profile nếu người dùng thực sự bấm đăng xuất
        const hasSession = await AsyncStorage.getItem(STORAGE_KEY_SESSION);
        if (!hasSession) {
          setUserProfile(null);
        }
      }
      setLoading(false);
    });

    // Timeout bảo vệ chống treo loading Auth trên iOS khi mạng lag / offline
    const authTimeoutTimer = setTimeout(() => {
      setLoading(false);
    }, 2500);

    return () => {
      unsubscribe();
      clearTimeout(authTimeoutTimer);
    };
  }, []);

  const signIn = async (email: string, pass: string) => {
    const cred = await signInWithEmailAndPassword(auth, email, pass);
    await fetchUserProfile(cred.user.uid);
  };

  const signUp = async (email: string, pass: string, name?: string, phone?: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    if (cred.user) {
      const displayName = (name || '').trim() || email.split('@')[0];
      await updateProfile(cred.user, { displayName });
      const userDocRef = doc(db, 'users', cred.user.uid);
      const newProfile: UserProfile = {
        uid: cred.user.uid,
        email: cred.user.email,
        displayName,
        phone: phone || '',
        points: 0,
        tier: 'standard',
        googleLinked: false,
        googleEmail: null,
        appleLinked: false,
        appleEmail: null,
      };
      await setDoc(userDocRef, {
        ...newProfile,
        identifiers: [email.toLowerCase()],
        createdAt: serverTimestamp(),
        lastLogin: new Date().toISOString(),
      });
      setUserProfile(newProfile);
    }
  };

  const signOut = async () => {
    try {
      await AsyncStorage.removeItem(STORAGE_KEY_SESSION);
      await AsyncStorage.removeItem(STORAGE_KEY_PROFILE);
      await AsyncStorage.removeItem('@tiemnhagom_cart_guest');
      await AsyncStorage.removeItem('@tiemnhagom_wishlist_guest');
      await AsyncStorage.removeItem('has_seen_onboarding');
    } catch (e) {
      console.warn('Lỗi xóa AsyncStorage khi logout:', e);
    }
    await firebaseSignOut(auth);
    setUser(null);
    setUserProfile(null);
  };

  const refreshProfile = async () => {
    if (user) {
      await fetchUserProfile(user.uid);
    }
  };

  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const signInWithGoogleCredential = async (idToken: string) => {
    const credential = GoogleAuthProvider.credential(idToken);
    const cred = await signInWithCredential(auth, credential);
    await fetchUserProfile(cred.user.uid);
  };

  const hasBiometricSignKey = async (): Promise<boolean> => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY_BIOMETRIC_SIGNKEY);
      if (!stored) return false;
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) return parsed.length > 0;
      return Boolean(parsed?.uid);
    } catch {
      return false;
    }
  };

  const clearBiometricSignKey = async (): Promise<void> => {
    try {
      await AsyncStorage.removeItem(STORAGE_KEY_BIOMETRIC_SIGNKEY);
    } catch (e) {
      console.warn('Lỗi xóa biometric signKey:', e);
    }
  };

  const getStoredBiometricAccounts = async (): Promise<BiometricAccount[]> => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY_BIOMETRIC_SIGNKEY);
      if (!stored) return [];
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) return parsed;
      if (parsed?.uid) {
        // Chuyển đổi định dạng đơn trước đây sang dạng mảng đa tài khoản
        return [
          {
            uid: parsed.uid,
            displayName: parsed.profile?.displayName || parsed.session?.email || 'Khách hàng',
            email: parsed.session?.email || parsed.profile?.email || null,
            phone: parsed.profile?.phone || null,
            avatar: parsed.profile?.avatar || parsed.profile?.photoURL || null,
            photoURL: parsed.profile?.photoURL || null,
            tier: parsed.profile?.tier || 'standard',
            profile: parsed.profile,
            session: parsed.session,
            updatedAt: parsed.enabledAt || new Date().toISOString(),
          },
        ];
      }
      return [];
    } catch {
      return [];
    }
  };

  const saveCurrentToBiometrics = async (): Promise<void> => {
    const effectiveUid = user?.uid || userProfile?.uid || auth.currentUser?.uid;
    if (!effectiveUid) return;

    const accounts = await getStoredBiometricAccounts();
    const existingIndex = accounts.findIndex((a) => a.uid === effectiveUid);
    const existingAcc = existingIndex >= 0 ? accounts[existingIndex] : null;

    let passkeyUid = existingAcc?.passkeyUid;
    let passkeyKeyId = existingAcc?.passkeyKeyId;
    let passkeySecret = existingAcc?.passkeySecret;

    // Cấp mã khóa thiết bị thật trên server để lần sau mở Face ID / Vân tay tự khôi phục Firebase Auth session
    if (auth.currentUser && !passkeySecret) {
      try {
        const idToken = await auth.currentUser.getIdToken();
        const resp = await fetch('https://tiemnhagom.vn/api/passkey-enroll', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({}),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.success && data.keyId && data.passkeySecret) {
          passkeyUid = data.uid || auth.currentUser.uid;
          passkeyKeyId = data.keyId;
          passkeySecret = data.passkeySecret;
        }
      } catch (e) {
        console.warn('Không thể đăng ký khóa Passkey server:', e);
      }
    }

    const newAccount: BiometricAccount = {
      uid: effectiveUid,
      displayName: userProfile?.displayName || user?.displayName || userProfile?.name || 'Khách hàng',
      email: user?.email || userProfile?.email || null,
      phone: userProfile?.phone || null,
      avatar: userProfile?.photoURL || userProfile?.avatar || user?.photoURL || null,
      photoURL: userProfile?.photoURL || user?.photoURL || null,
      tier: userProfile?.tier || 'standard',
      profile: userProfile,
      session: { uid: effectiveUid, email: user?.email || userProfile?.email || null },
      ...(passkeyKeyId && passkeySecret ? { passkeyUid, passkeyKeyId, passkeySecret } : {}),
      updatedAt: new Date().toISOString(),
    };

    if (existingIndex >= 0) {
      accounts[existingIndex] = newAccount;
    } else {
      accounts.push(newAccount);
    }

    await AsyncStorage.setItem(STORAGE_KEY_BIOMETRIC_SIGNKEY, JSON.stringify(accounts));
  };

  const removeAccountFromBiometrics = async (uidToRemove: string): Promise<void> => {
    try {
      const accounts = await getStoredBiometricAccounts();
      const filtered = accounts.filter((a) => a.uid !== uidToRemove);
      if (filtered.length > 0) {
        await AsyncStorage.setItem(STORAGE_KEY_BIOMETRIC_SIGNKEY, JSON.stringify(filtered));
      } else {
        await AsyncStorage.removeItem(STORAGE_KEY_BIOMETRIC_SIGNKEY);
      }
    } catch (e) {
      console.warn('Lỗi gỡ tài khoản khỏi biometrics:', e);
    }
  };

  const selectBiometricAccount = async (account: BiometricAccount): Promise<void> => {
    // 1. Khôi phục phiên Firebase Auth thật bằng Custom Token (nếu tài khoản đã có khóa Passkey server)
    if (account.passkeyKeyId && account.passkeySecret) {
      try {
        const resp = await fetch('https://tiemnhagom.vn/api/passkey-signin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uid: account.passkeyUid || account.uid,
            keyId: account.passkeyKeyId,
            passkeySecret: account.passkeySecret,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.success && data.customToken) {
          const cred = await signInWithCustomToken(auth, data.customToken);
          setUser(cred.user);
        }
      } catch (e) {
        console.warn('Lỗi khôi phục Firebase Auth bằng Passkey:', e);
      }
    }

    if (account.profile) {
      setUserProfile(account.profile);
      await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(account.profile));
    }
    if (account.session) {
      await AsyncStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(account.session));
    }
    await fetchUserProfile(account.uid);
  };

  const signInWithBiometrics = async (): Promise<BiometricAccount[] | null> => {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) {
        return null;
      }

      const accounts = await getStoredBiometricAccounts();
      if (accounts.length === 0) return null;

      const authRes = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Xác thực Face ID / Vân tay để đăng nhập Tiệm Nhà Gốm',
        disableDeviceFallback: false,
      });

      if (!authRes.success) {
        return null;
      }

      // Trả về danh sách tài khoản hợp lệ để màn hình Login xử lý:
      // - Nếu chỉ có 1 tài khoản: Đăng nhập thẳng
      // - Nếu có >= 2 tài khoản: Mở modal chọn tài khoản
      return accounts;
    } catch (err) {
      console.warn('Lỗi đăng nhập sinh trắc học:', err);
      return null;
    }
  };

  const signInWithAppleCredential = async (idToken: string, rawNonce: string) => {
    const provider = new OAuthProvider('apple.com');
    const credential = provider.credential({
      idToken,
      rawNonce,
    });
    const cred = await signInWithCredential(auth, credential);
    await fetchUserProfile(cred.user.uid);
  };

  const signInWithPhoneSession = async (rawPhoneNumber: string, displayName?: string) => {
    // Chuẩn hoá và lấy các biến thể số điện thoại (+84... và 0...)
    const p0 = formatPhoneNumber(rawPhoneNumber);
    const variants = getPhoneVariants(rawPhoneNumber);
    if (!p0) {
      throw new Error('Số điện thoại không hợp lệ');
    }

    try {
      let foundDoc: any = null;

      // 1. Tìm tất cả user theo phone chuẩn hoặc biến thể
      const candidateDocs: any[] = [];
      for (const p of variants) {
        const q = query(collection(db, 'users'), where('phone', '==', p));
        const snap = await getDocs(q);
        candidateDocs.push(...snap.docs);
      }

      // 2. Nếu chưa thấy, tìm tiếp theo identifiers array
      if (candidateDocs.length === 0) {
        for (const p of variants) {
          const qId = query(collection(db, 'users'), where('identifiers', 'array-contains', p));
          const snapId = await getDocs(qId);
          candidateDocs.push(...snapId.docs);
        }
      }

      // Lọc trùng lặp doc
      const uniqueDocs = Array.from(new Map(candidateDocs.map(d => [d.id, d])).values());

      // Ưu tiên:
      // 1. Tài khoản không bị isMerged và CÓ email (tài khoản gốc tạo bằng email/google)
      // 2. Hoặc tài khoản không bị isMerged
      // 3. Nếu tài khoản có mergedTo, theo link mergedTo đến tài khoản chính
      if (uniqueDocs.length > 0) {
        let bestDoc = uniqueDocs.find(d => !d.data().isMerged && !!d.data().email);
        if (!bestDoc) {
          bestDoc = uniqueDocs.find(d => !d.data().isMerged);
        }
        if (!bestDoc) {
          bestDoc = uniqueDocs[0];
        }

        let raw = bestDoc.data() as any;
        let finalDocId = bestDoc.id;

        // Nếu doc được chọn trỏ tới mergedTo
        if (raw.mergedTo && raw.mergedTo !== bestDoc.id) {
          const pSnap = await getDoc(doc(db, 'users', raw.mergedTo));
          if (pSnap.exists()) {
            finalDocId = pSnap.id;
            raw = pSnap.data() as any;
          }
        }
        foundDoc = { id: finalDocId, data: () => raw };
      }

      if (foundDoc) {
        const raw = foundDoc.data() as any;
        let sanitizedPoints = raw.points !== undefined ? Number(raw.points) : 0;
        if (sanitizedPoints === 50 && (!raw.totalSpent || Number(raw.totalSpent) < 500000)) {
          sanitizedPoints = Math.floor(Number(raw.totalSpent || 0) / 10000);
        }
        // Đảm bảo số điện thoại được chuẩn hoá và lưu variants
        const allIdentifiers = Array.from(new Set([...(raw.identifiers || []), ...variants])).filter(Boolean);
        try {
          await setDoc(
            doc(db, 'users', foundDoc.id),
            { phone: p0, identifiers: allIdentifiers, lastLogin: new Date().toISOString() },
            { merge: true }
          );
        } catch (e) {
          // ignore
        }

        const userProfileData = {
          uid: foundDoc.id,
          ...raw,
          phone: p0,
          points: sanitizedPoints,
          identifiers: allIdentifiers,
        };
        setUserProfile(userProfileData);
        await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(userProfileData));
        await AsyncStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify({ uid: foundDoc.id, email: raw.email || null }));
      } else {
        // Tạo UID mới cho phiên đăng nhập SĐT
        let currentUid = auth.currentUser?.uid;
        if (!currentUid) {
          currentUid = 'phone_' + p0.replace(/\D/g, '') + '_' + Date.now().toString();
        }
        const newProfile: UserProfile = {
          uid: currentUid,
          email: null,
          phone: p0,
          displayName: displayName || `Khách hàng ${p0.slice(-4)}`,
          points: 0,
          tier: 'standard',
        };
        await setDoc(
          doc(db, 'users', currentUid),
          { ...newProfile, identifiers: variants, createdAt: serverTimestamp(), lastLogin: new Date().toISOString() },
          { merge: true }
        );
        setUserProfile({ ...newProfile, identifiers: variants } as any);
        await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(newProfile));
        await AsyncStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify({ uid: currentUid, email: null }));
      }
    } catch (e) {
      console.warn('Lỗi phiên đăng nhập số điện thoại:', e);
      throw e;
    }
  };

  // Tự động liên kết các đơn hàng cũ về userId giống bản web (autoLinkOrdersByPhone)
  const autoLinkOrdersByPhone = async (userId: string, phone: string) => {
    try {
      const p0 = formatPhoneNumber(phone);
      const variants = getPhoneVariants(phone);

      const usersRef = collection(db, 'users');
      const oldCustIds: string[] = [];
      try {
        const qUsers = query(usersRef, where('phone', 'in', variants));
        const usersSnap = await getDocs(qUsers);
        usersSnap.forEach((uSnap) => {
          if (uSnap.id !== userId) {
            oldCustIds.push(uSnap.id);
            const uData = uSnap.data();
            if (uData.displayName || uData.address) {
              setDoc(
                doc(db, 'users', userId),
                {
                  displayName: uData.displayName || '',
                  address: uData.address || '',
                },
                { merge: true }
              ).catch(() => {});
            }
            setDoc(uSnap.ref, { isMerged: true, mergedTo: userId }, { merge: true }).catch(() => {});
          }
        });
      } catch (e) {}

      const ordersRef = collection(db, 'orders');
      const orderDocsToUpdate = new Map();

      try {
        const q1 = query(ordersRef, where('shippingAddress.phone', 'in', variants));
        const s1 = await getDocs(q1);
        s1.forEach((d) => {
          if (d.data().userId !== userId) orderDocsToUpdate.set(d.id, d.ref);
        });
      } catch (e) {}

      try {
        const q2 = query(ordersRef, where('customerPhone', 'in', variants));
        const s2 = await getDocs(q2);
        s2.forEach((d) => {
          if (d.data().userId !== userId) orderDocsToUpdate.set(d.id, d.ref);
        });
      } catch (e) {}

      try {
        const q3 = query(ordersRef, where('phone', 'in', variants));
        const s3 = await getDocs(q3);
        s3.forEach((d) => {
          if (d.data().userId !== userId) orderDocsToUpdate.set(d.id, d.ref);
        });
      } catch (e) {}

      if (oldCustIds.length > 0) {
        try {
          const q4 = query(ordersRef, where('customerId', 'in', oldCustIds));
          const s4 = await getDocs(q4);
          s4.forEach((d) => {
            if (d.data().userId !== userId) orderDocsToUpdate.set(d.id, d.ref);
          });
        } catch (e) {}
      }

      const updatePromises: Promise<any>[] = [];
      orderDocsToUpdate.forEach((ref) => {
        updatePromises.push(
          updateDoc(ref, {
            userId: userId,
            customerId: userId,
            updatedAt: new Date().toISOString(),
          }).catch((err: any) => {
            if (err?.code !== 'permission-denied') {
              console.warn('Lỗi liên kết đơn hàng đơn lẻ:', err);
            }
          })
        );
      });
      if (updatePromises.length > 0) await Promise.all(updatePromises);
    } catch (e) {
      console.warn('Lỗi auto-link orders:', e);
    }
  };

  // Đăng nhập số điện thoại xác thực OTP với cơ chế lấy ID đồng bộ bản web
  const signInWithPhoneResult = async (authUid: string, rawPhoneNumber: string) => {
    const p0 = formatPhoneNumber(rawPhoneNumber);
    const variants = getPhoneVariants(rawPhoneNumber);
    if (!p0) {
      throw new Error('Số điện thoại không hợp lệ');
    }

    try {
      let foundDoc: any = null;

      // 1. Tìm tài khoản người dùng theo SĐT (cả trường phone, phoneNumber và identifiers)
      const candidateDocs: any[] = [];
      for (const p of variants) {
        const [snapPhone, snapPhoneNum, snapId] = await Promise.all([
          getDocs(query(collection(db, 'users'), where('phone', '==', p))).catch(() => ({ docs: [] as any[] })),
          getDocs(query(collection(db, 'users'), where('phoneNumber', '==', p))).catch(() => ({ docs: [] as any[] })),
          getDocs(query(collection(db, 'users'), where('identifiers', 'array-contains', p))).catch(() => ({ docs: [] as any[] })),
        ]);
        candidateDocs.push(...snapPhone.docs, ...snapPhoneNum.docs, ...snapId.docs);
      }

      const uniqueDocs = Array.from(new Map(candidateDocs.map((d) => [d.id, d])).values());

      // Ưu tiên tài khoản chính (chưa bị gộp, có email, có tổng chi tiêu / điểm gốm cao nhất)
      if (uniqueDocs.length > 0) {
        const scoreDoc = (d: any) => {
          const data = d.data() || {};
          const unmergedScore = !data.isMerged ? 1_000_000_000 : 0;
          const emailScore = data.email ? 100_000_000 : 0;
          const valueScore =
            Number(data.totalSpent || 0) +
            Number(data.points || 0) * 10000 +
            Number(data.checkInPointsEarned || 0) * 10000 +
            Number(data.giftPointsBonus || 0) * 10000;
          return unmergedScore + emailScore + valueScore;
        };
        uniqueDocs.sort((a, b) => scoreDoc(b) - scoreDoc(a));
        const bestDoc = uniqueDocs[0];

        let raw = bestDoc.data() as any;
        let finalDocId = bestDoc.id;

        if (raw.mergedTo && raw.mergedTo !== bestDoc.id) {
          const pSnap = await getDoc(doc(db, 'users', raw.mergedTo));
          if (pSnap.exists()) {
            finalDocId = pSnap.id;
            raw = pSnap.data() as any;
          }
        }
        foundDoc = { id: finalDocId, data: () => raw };
      }

      let targetUid = authUid;
      if (foundDoc) {
        targetUid = foundDoc.id;
        const raw = foundDoc.data() as any;
        let sanitizedPoints = raw.points !== undefined ? Number(raw.points) : 0;
        if (sanitizedPoints === 50 && (!raw.totalSpent || Number(raw.totalSpent) < 500000)) {
          sanitizedPoints = Math.floor(Number(raw.totalSpent || 0) / 10000);
        }
        const allIdentifiers = Array.from(new Set([...(raw.identifiers || []), ...variants])).filter(Boolean);
        const mergedAccounts = Array.from(new Set([...(raw.mergedAccounts || []), authUid])).filter(Boolean);

        // Ghi nhận liên kết nếu authUid khác targetUid
        if (authUid !== targetUid) {
          try {
            await setDoc(
              doc(db, 'users', authUid),
              {
                uid: authUid,
                phone: p0,
                identifiers: variants,
                isMerged: true,
                mergedTo: targetUid,
                createdAt: serverTimestamp(),
                lastLogin: new Date().toISOString(),
              },
              { merge: true }
            );
          } catch (linkErr) {
            console.warn('Lỗi ghi nhận liên kết authUid:', linkErr);
          }
        }

        try {
          await setDoc(
            doc(db, 'users', targetUid),
            {
              phone: p0,
              identifiers: allIdentifiers,
              mergedAccounts: mergedAccounts,
              lastLogin: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        } catch (updateErr) {
          console.warn('Lỗi cập nhật target doc trên Firestore:', updateErr);
        }

        const userProfileData = {
          uid: targetUid,
          ...raw,
          phone: p0,
          points: sanitizedPoints,
          identifiers: allIdentifiers,
        };
        setUserProfile(userProfileData);
        await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(userProfileData));
        await AsyncStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify({ uid: targetUid, email: raw.email || null }));
      } else {
        // Tài khoản hoàn toàn mới: lấy chính authUid làm ID (giống bản web)
        targetUid = authUid;
        const newProfile: UserProfile = {
          uid: targetUid,
          email: null,
          phone: p0,
          displayName: `Khách hàng ${p0.slice(-4)}`,
          points: 0,
          tier: 'standard',
        };
        try {
          await setDoc(
            doc(db, 'users', targetUid),
            {
              ...newProfile,
              identifiers: variants,
              createdAt: serverTimestamp(),
              lastLogin: new Date().toISOString(),
            },
            { merge: true }
          );
        } catch (createErr) {
          console.warn('Lỗi tạo hồ sơ user mới trên Firestore:', createErr);
        }
        setUserProfile({ ...newProfile, identifiers: variants } as any);
        await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(newProfile));
        await AsyncStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify({ uid: targetUid, email: null }));
      }

      // Tự động liên kết các đơn hàng cũ về userId giống bản web
      try {
        await autoLinkOrdersByPhone(targetUid, p0);
      } catch (linkErr) {
        console.warn('Lỗi auto-link orders:', linkErr);
      }
    } catch (e) {
      console.warn('Lỗi xử lý đăng nhập số điện thoại:', e);
      throw e;
    }
  };

  const updateUserProfileData = async (data: Partial<UserProfile>) => {
    try {
      const currentUid = auth.currentUser?.uid || userProfile?.uid;
      if (!currentUid) {
        throw new Error('Vui lòng đăng nhập để cập nhật thông tin');
      }

      const cleanName = (data.displayName || data.name || '').trim();
      const payload: any = {
        updatedAt: new Date().toISOString(),
      };

      if (cleanName) {
        payload.displayName = cleanName;
        payload.name = cleanName;
      }
      if (data.phone !== undefined) {
        const existingPhone = (userProfile?.phone || '').trim();
        const newPhone = (data.phone || '').trim();
        // Số điện thoại khi đã thêm vào account thì sẽ không tự đổi được nữa, phải liên hệ admin
        if (existingPhone && newPhone && formatPhoneNumber(existingPhone) !== formatPhoneNumber(newPhone)) {
          throw new Error('Số điện thoại đã gắn với tài khoản không thể tự thay đổi. Vui lòng liên hệ Admin để được hỗ trợ.');
        }
        const normalizedPhone = formatPhoneNumber(data.phone);
        const variants = getPhoneVariants(data.phone);
        payload.phone = normalizedPhone;
        payload.identifiers = Array.from(new Set([...(userProfile?.identifiers || []), ...variants])).filter(Boolean);
      }
      if (data.gender !== undefined) payload.gender = data.gender;
      if (data.dob !== undefined || data.birthday !== undefined) {
        const d = data.dob || data.birthday;
        payload.dob = d;
        payload.birthday = d;
      }
      if (data.address !== undefined || data.fullAddress !== undefined) {
        const a = data.address || data.fullAddress;
        payload.address = a;
        payload.fullAddress = a;
      }
      if (data.streetAddress !== undefined) payload.streetAddress = data.streetAddress;
      if (data.provinceCode !== undefined) payload.provinceCode = data.provinceCode;
      if (data.wardCode !== undefined) payload.wardCode = data.wardCode;
      if (data.locationName !== undefined) payload.locationName = data.locationName;
      if (data.points !== undefined) payload.points = Number(data.points);
      if ((data as any).giftPointsBonus !== undefined) payload.giftPointsBonus = Number((data as any).giftPointsBonus);
      if ((data as any).giftPointsDeduction !== undefined) payload.giftPointsDeduction = Number((data as any).giftPointsDeduction);

      if (data.addresses !== undefined) {
        payload.addresses = (data.addresses || []).map((addr, idx) => ({
          id: addr.id || `addr_${Date.now()}_${idx}`,
          fullName: (addr.fullName || '').trim(),
          phone: (addr.phone || '').trim(),
          address: (addr.address || '').trim(),
          provinceName: addr.provinceName || '',
          provinceCode: addr.provinceCode || '',
          wardName: addr.wardName || '',
          wardCode: addr.wardCode || '',
          locationName: addr.locationName || `${addr.wardName || ''}, ${addr.provinceName || ''}`.replace(/^,\s*|,\s*$/g, ''),
          isDefault: Boolean(addr.isDefault),
        }));
      } else if (data.address || data.streetAddress || data.fullAddress) {
        // Đồng bộ sổ địa chỉ (addresses) khi cập nhật địa chỉ từ màn hình chỉnh sửa hồ sơ
        const addrDetail = (data.streetAddress || data.address || data.fullAddress || '').trim();
        const locParts = (data.locationName || '').split(',').map((s: string) => s.trim());
        const wardPart = locParts[0] || '';
        const provPart = locParts[1] || '';

        const newAddrItem = {
          id: `addr_${Date.now()}`,
          fullName: cleanName || userProfile?.displayName || userProfile?.name || 'Khách hàng',
          phone: data.phone || userProfile?.phone || '',
          provinceName: provPart,
          provinceCode: data.provinceCode || '',
          wardName: wardPart,
          wardCode: data.wardCode || '',
          address: addrDetail,
          locationName: data.locationName || `${wardPart}, ${provPart}`.replace(/^,\s*|,\s*$/g, ''),
          isDefault: true,
          updatedAt: new Date().toISOString(),
        };

        const existingAddresses = Array.isArray(userProfile?.addresses) ? [...userProfile.addresses] : [];
        if (existingAddresses.length === 0) {
          existingAddresses.push(newAddrItem);
        } else {
          existingAddresses[0] = { ...existingAddresses[0], ...newAddrItem };
        }
        payload.addresses = existingAddresses;
      }

      // Xử lý upload avatar lên Firebase Storage nếu là base64 hoặc local file uri
      let finalPhotoURL = data.photoURL;
      if (data.photoURL && (data.photoURL.startsWith('data:image') || data.photoURL.startsWith('file://') || data.photoURL.startsWith('content://') || data.photoURL.startsWith('ph://'))) {
        try {
          const filePath = `avatars/${currentUid}/${Date.now()}_avatar.jpg`;
          const avatarStorageRef = ref(storage, filePath);

          if (Platform.OS === 'web') {
            let uploadSnapshot;
            if (data.photoURL.startsWith('data:image')) {
              uploadSnapshot = await uploadString(avatarStorageRef, data.photoURL, 'data_url');
            } else {
              const resp = await fetch(data.photoURL);
              const blob = await resp.blob();
              uploadSnapshot = await uploadBytes(avatarStorageRef, blob);
            }
            finalPhotoURL = await getDownloadURL(uploadSnapshot.ref);
          } else {
            // Trên Mobile (React Native Hermes):
            // Firebase JS SDK (uploadBytes/uploadString) kích hoạt lỗi "Creating blobs from 'ArrayBuffer' are not supported"
            // do RN Hermes không hỗ trợ new Blob([Uint8Array]).
            // Sử dụng native HTTP stream của FileSystem.uploadAsync đẩy thẳng lên Firebase Storage REST API.
            let localFileUri = data.photoURL;
            let createdTempFile = false;

            if (localFileUri.startsWith('data:image')) {
              localFileUri = `${FileSystem.cacheDirectory}avatar_${Date.now()}.jpg`;
              const base64Clean = data.photoURL.replace(/^data:image\/[a-zA-Z0-9.+]+;base64,/, '');
              await FileSystem.writeAsStringAsync(localFileUri, base64Clean, {
                encoding: FileSystem.EncodingType.Base64,
              });
              createdTempFile = true;
            }

            const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
            const bucket = (storage.app.options as any)?.storageBucket || 'tiemnhagom-project.firebasestorage.app';
            const uploadUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(filePath)}`;

            const headers: Record<string, string> = {
              'Content-Type': 'image/jpeg',
            };
            if (idToken) {
              headers['Authorization'] = `Firebase ${idToken}`;
            }

            const uploadRes = await FileSystem.uploadAsync(uploadUrl, localFileUri, {
              httpMethod: 'POST',
              uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
              headers,
            });

            if (createdTempFile) {
              FileSystem.deleteAsync(localFileUri, { idempotent: true }).catch(() => {});
            }

            if (uploadRes.status >= 200 && uploadRes.status < 300) {
              finalPhotoURL = await getDownloadURL(avatarStorageRef);
            } else {
              console.warn('Upload avatar status:', uploadRes.status, uploadRes.body);
            }
          }
        } catch (uploadErr) {
          console.warn('Lỗi upload ảnh lên Storage, bỏ qua cập nhật auth photoURL:', uploadErr);
        }
      }

      if (finalPhotoURL !== undefined) {
        payload.photoURL = finalPhotoURL;
        payload.avatar = finalPhotoURL; // đồng bộ field avatar với web
      }

      // 1. Cập nhật Firebase Auth nếu có tên hoặc avatar hợp lệ (Firebase Auth giới hạn photoURL < 2048 ký tự)
      if (auth.currentUser) {
        const authUpdates: { displayName?: string; photoURL?: string } = {};
        if (cleanName) authUpdates.displayName = cleanName;
        if (finalPhotoURL && !finalPhotoURL.startsWith('data:image') && finalPhotoURL.length < 2000) {
          authUpdates.photoURL = finalPhotoURL;
        }
        if (Object.keys(authUpdates).length > 0) {
          try {
            await updateProfile(auth.currentUser, authUpdates);
          } catch (authErr) {
            console.warn('Lỗi cập nhật Auth profile:', authErr);
          }
        }
      }

      // 2. Ghi trực tiếp lên Firestore `users/{uid}` (Đồng bộ trực tiếp với Web App)
      // Cập nhật tất cả các UID liên quan (current UID, auth UID, userProfile UID, và mergedTo)
      const uidsToUpdate = new Set<string>();
      if (currentUid) uidsToUpdate.add(currentUid);
      if (auth.currentUser?.uid) uidsToUpdate.add(auth.currentUser.uid);
      if (userProfile?.uid) uidsToUpdate.add(userProfile.uid);
      if ((userProfile as any)?.mergedTo) uidsToUpdate.add((userProfile as any).mergedTo);

      const userDocRef = doc(db, 'users', currentUid);
      for (const targetUid of Array.from(uidsToUpdate)) {
        try {
          const docRef = doc(db, 'users', targetUid);
          await setDoc(docRef, payload, { merge: true });
        } catch (setErr) {
          console.warn(`Lỗi ghi Firestore user ${targetUid}:`, setErr);
        }
      }

      // Nếu cập nhật SĐT, tìm xem có tài khoản cũ/ghost record nào mang SĐT này không để sáp nhập điểm và thông tin
      if (data.phone) {
        const p0 = formatPhoneNumber(data.phone);
        const variants = getPhoneVariants(data.phone);
        try {
          let oldDocSnap: any = null;
          for (const p of variants) {
            const qP = query(collection(db, 'users'), where('phone', '==', p));
            const sP = await getDocs(qP);
            const foundOther = sP.docs.find(d => d.id !== currentUid);
            if (foundOther) {
              oldDocSnap = foundOther;
              break;
            }
          }
          if (oldDocSnap) {
            const oldData = oldDocSnap.data() as any;
            const curSnap = await getDoc(userDocRef);
            const curData = curSnap.data() as any || {};

            const mergedPoints = Math.max(Number(curData.points || 0), Number(oldData.points || 0));
            const mergedSpent = Math.max(Number(curData.totalSpent || 0), Number(oldData.totalSpent || 0));

            await setDoc(
              userDocRef,
              {
                points: mergedPoints,
                totalSpent: mergedSpent,
                mergedAccounts: Array.from(new Set([...(curData.mergedAccounts || []), oldDocSnap.id])),
                updatedAt: new Date().toISOString(),
              },
              { merge: true }
            );

            // Đánh dấu tài khoản cũ đã được sáp nhập
            await setDoc(
              oldDocSnap.ref,
              { isMerged: true, mergedTo: currentUid, updatedAt: new Date().toISOString() },
              { merge: true }
            );
          }
        } catch (mergeErr) {
          console.warn('Lỗi auto-merge tài khoản theo SĐT:', mergeErr);
        }
      }

      // 3. Cập nhật state nội bộ và AsyncStorage
      const effectiveDob = payload.dob || payload.birthday || (userProfile as any)?.dob || (userProfile as any)?.birthday || '';
      const updatedProfile: UserProfile = {
        ...(userProfile || { uid: currentUid, email: auth.currentUser?.email || null, displayName: cleanName }),
        ...data,
        dob: effectiveDob,
        birthday: effectiveDob,
        photoURL: finalPhotoURL !== undefined ? finalPhotoURL : (userProfile?.photoURL ?? null),
        avatar: finalPhotoURL !== undefined ? finalPhotoURL : (userProfile?.avatar ?? null),
        displayName: cleanName || userProfile?.displayName || null,
        name: cleanName || userProfile?.name,
      };
      setUserProfile(updatedProfile);
      await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(updatedProfile));
    } catch (e) {
      console.warn('Lỗi cập nhật user profile:', e);
      throw e;
    }
  };

  const saveAddresses = async (addresses: UserAddress[]) => {
    await updateUserProfileData({ addresses });
  };

  const addAddress = async (newAddress: UserAddress) => {
    const currentAddresses: UserAddress[] = Array.isArray(userProfile?.addresses) ? [...userProfile.addresses] : [];
    if (newAddress.isDefault) {
      currentAddresses.forEach((item) => {
        item.isDefault = false;
      });
      currentAddresses.unshift(newAddress);
    } else {
      if (currentAddresses.length === 0) {
        newAddress.isDefault = true;
      }
      currentAddresses.push(newAddress);
    }
    await updateUserProfileData({ addresses: currentAddresses });
  };

  const updateAddress = async (index: number, updatedAddress: UserAddress) => {
    const currentAddresses: UserAddress[] = Array.isArray(userProfile?.addresses) ? [...userProfile.addresses] : [];
    if (index < 0 || index >= currentAddresses.length) return;

    if (updatedAddress.isDefault) {
      currentAddresses.forEach((item, idx) => {
        if (idx !== index) item.isDefault = false;
      });
    }
    currentAddresses[index] = updatedAddress;
    await updateUserProfileData({ addresses: currentAddresses });
  };

  const deleteAddress = async (index: number) => {
    const currentAddresses: UserAddress[] = Array.isArray(userProfile?.addresses) ? [...userProfile.addresses] : [];
    if (index < 0 || index >= currentAddresses.length) return;

    const wasDefault = currentAddresses[index].isDefault;
    currentAddresses.splice(index, 1);
    if (wasDefault && currentAddresses.length > 0) {
      currentAddresses[0].isDefault = true;
    }
    await updateUserProfileData({ addresses: currentAddresses });
  };

  const setDefaultAddress = async (index: number) => {
    const currentAddresses: UserAddress[] = Array.isArray(userProfile?.addresses) ? [...userProfile.addresses] : [];
    if (index < 0 || index >= currentAddresses.length) return;

    currentAddresses.forEach((item, idx) => {
      item.isDefault = idx === index;
    });
    // Đưa địa chỉ mặc định lên đầu danh sách để dễ thao tác
    const [defaultItem] = currentAddresses.splice(index, 1);
    currentAddresses.unshift(defaultItem);

    await updateUserProfileData({ addresses: currentAddresses });
  };

  const linkGoogleAccount = async (idToken: string) => {
    if (!auth.currentUser) throw new Error('Vui lòng đăng nhập trước khi liên kết tài khoản');
    const effectiveUid = userProfile?.uid || auth.currentUser.uid;

    const credential = GoogleAuthProvider.credential(idToken);
    try {
      const linkResult = await linkWithCredential(auth.currentUser, credential);
      const linkedGoogleInfo = linkResult?.user?.providerData?.find((p) => p?.providerId === 'google.com');
      const linkedGoogleEmail = linkedGoogleInfo?.email || linkResult?.user?.email || null;

      await setDoc(
        doc(db, 'users', effectiveUid),
        {
          googleLinked: true,
          ...(linkedGoogleEmail ? { googleEmail: linkedGoogleEmail } : {}),
          ...(linkedGoogleEmail && !userProfile?.email ? { email: linkedGoogleEmail } : {}),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      await fetchUserProfile(effectiveUid);
    } catch (err: any) {
      if (err.code === 'auth/credential-already-in-use') {
        throw new Error('Tài khoản Google này đã được liên kết với một tài khoản khác');
      }
      throw err;
    }
  };

  const linkAppleAccount = async (idToken: string, rawNonce: string) => {
    if (!auth.currentUser) throw new Error('Vui lòng đăng nhập trước khi liên kết tài khoản');
    const effectiveUid = userProfile?.uid || auth.currentUser.uid;
    if (effectiveUid !== auth.currentUser.uid) {
      const blockedErr: any = new Error(
        userProfile?.email
          ? `Bạn đang đăng nhập bằng SĐT gắn với tài khoản ${userProfile.email}. Vui lòng đăng nhập trực tiếp bằng ${userProfile.email} để liên kết Apple cho tài khoản chính.`
          : 'Vui lòng đăng nhập trực tiếp vào tài khoản chính để liên kết Apple.'
      );
      blockedErr.code = 'auth/merged-session-link-blocked';
      throw blockedErr;
    }

    const provider = new OAuthProvider('apple.com');
    const credential = provider.credential({
      idToken,
      rawNonce,
    });
    try {
      const linkResult = await linkWithCredential(auth.currentUser, credential);
      const linkedAppleInfo = linkResult?.user?.providerData?.find((p) => p?.providerId === 'apple.com');
      const linkedAppleEmail = linkedAppleInfo?.email || null;

      await setDoc(
        doc(db, 'users', auth.currentUser.uid),
        {
          appleLinked: true,
          ...(linkedAppleEmail ? { appleEmail: linkedAppleEmail } : {}),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      await fetchUserProfile(auth.currentUser.uid);
    } catch (err: any) {
      if (err.code === 'auth/credential-already-in-use') {
        throw new Error('Tài khoản Apple này đã được liên kết với một tài khoản khác');
      }
      throw err;
    }
  };

  const unlinkProvider = async (providerId: string) => {
    if (!auth.currentUser) throw new Error('Vui lòng đăng nhập');
    try {
      await unlink(auth.currentUser, providerId);
      const syncClear: Record<string, any> = {
        updatedAt: new Date().toISOString(),
      };
      if (providerId === 'google.com') {
        syncClear.googleLinked = false;
        syncClear.googleEmail = null;
      } else if (providerId === 'apple.com') {
        syncClear.appleLinked = false;
        syncClear.appleEmail = null;
      }
      await setDoc(doc(db, 'users', auth.currentUser.uid), syncClear, { merge: true });
      await fetchUserProfile(auth.currentUser.uid);
    } catch (err: any) {
      throw err;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        loading,
        signIn,
        signUp,
        signOut,
        refreshProfile,
        resetPassword,
        signInWithGoogleCredential,
        signInWithAppleCredential,
        signInWithPhoneSession,
        signInWithPhoneResult,
        updateUserProfileData,
        saveAddresses,
        addAddress,
        updateAddress,
        deleteAddress,
        setDefaultAddress,
        linkGoogleAccount,
        linkAppleAccount,
        unlinkProvider,
        signInWithBiometrics,
        selectBiometricAccount,
        saveCurrentToBiometrics,
        removeAccountFromBiometrics,
        hasBiometricSignKey,
        clearBiometricSignKey,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
