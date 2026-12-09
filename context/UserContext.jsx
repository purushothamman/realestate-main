import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  API_BASE_URL,
  getImageUrl,
  getProfileImageVersion,
  bumpProfileImageVersion,
} from '../utils/api';

const UserContext = createContext({
  user: null,
  avatarVersion: 0,
  profileImageUrl: null,
  refreshUser: async () => null,
  updateUser: async () => null,
  bumpAvatarVersion: () => 0,
});

export function UserProvider({ user, setUser, children }) {
  const [avatarVersion, setAvatarVersion] = useState(() => getProfileImageVersion());

  const bumpAvatarVersion = useCallback(() => {
    const next = bumpProfileImageVersion();
    setAvatarVersion(next);
    return next;
  }, []);

  const updateUser = useCallback(
    async (nextUserOrUpdater, { bustCache = false } = {}) => {
      let resolved = null;
      setUser((prev) => {
        resolved =
          typeof nextUserOrUpdater === 'function'
            ? nextUserOrUpdater(prev)
            : nextUserOrUpdater
              ? { ...(prev || {}), ...nextUserOrUpdater }
              : null;
        return resolved;
      });

      if (bustCache) {
        bumpAvatarVersion();
      }

      if (resolved) {
        try {
          await AsyncStorage.setItem('user', JSON.stringify(resolved));
        } catch (err) {
          console.error('Error persisting user to storage:', err);
        }
      }
      return resolved;
    },
    [setUser, bumpAvatarVersion]
  );

  const refreshUser = useCallback(
    async ({ bustCache = false } = {}) => {
      try {
        const token = await AsyncStorage.getItem('authToken');
        if (!token) return null;

        const response = await fetch(`${API_BASE_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!response.ok) return null;

        const fullProfile = await response.json();
        if (bustCache) {
          bumpAvatarVersion();
        }
        setUser(fullProfile);
        await AsyncStorage.setItem('user', JSON.stringify(fullProfile));
        return fullProfile;
      } catch (err) {
        console.error('Error refreshing user data:', err);
        return null;
      }
    },
    [setUser, bumpAvatarVersion]
  );

  const profileImageUrl = useMemo(() => {
    const raw = user?.profileImage || user?.profile_image || null;
    return raw ? getImageUrl(raw, { cacheBust: avatarVersion }) : null;
  }, [user?.profileImage, user?.profile_image, avatarVersion]);

  const value = useMemo(
    () => ({
      user,
      avatarVersion,
      profileImageUrl,
      refreshUser,
      updateUser,
      bumpAvatarVersion,
    }),
    [user, avatarVersion, profileImageUrl, refreshUser, updateUser, bumpAvatarVersion]
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export function useUser() {
  return useContext(UserContext);
}
