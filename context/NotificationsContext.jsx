import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '../utils/api';

const POLL_INTERVAL_MS = 6000;

const NotificationsContext = createContext({
  unreadCount: 0,
  isLoadingUnread: false,
  activePopup: null,
  dismissPopup: () => {},
  setUnreadCount: () => {},
  refreshUnreadCount: async () => 0,
  markNotificationRead: async () => {},
  markAllNotificationsRead: async () => {},
});

export function NotificationsProvider({ userId, children }) {
  const [unreadCount, setUnreadCountState] = useState(0);
  const [isLoadingUnread, setIsLoadingUnread] = useState(false);
  const [activePopup, setActivePopup] = useState(null);

  const prevUserIdRef = useRef(userId);
  const unreadCountRef = useRef(0);
  const lastCountRef = useRef(0);
  const hasInitializedRef = useRef(false);
  const popupSeqRef = useRef(0);
  const useListFallbackRef = useRef(false);

  unreadCountRef.current = unreadCount;

  const applyCount = useCallback((nextCount) => {
    const safeCount = Math.max(0, Number(nextCount || 0));
    const prevCount = lastCountRef.current;

    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      if (safeCount > 0) {
        popupSeqRef.current += 1;
        setActivePopup({ id: popupSeqRef.current, count: safeCount });
      }
    } else if (safeCount > prevCount) {
      popupSeqRef.current += 1;
      setActivePopup({ id: popupSeqRef.current, count: safeCount });
    } else if (safeCount === 0) {
      setActivePopup(null);
    }

    lastCountRef.current = safeCount;
    setUnreadCountState(safeCount);
    return safeCount;
  }, []);

  const setUnreadCount = useCallback(
    (next) => {
      const resolved = typeof next === 'function' ? next(unreadCountRef.current) : next;
      return applyCount(resolved);
    },
    [applyCount]
  );

  const dismissPopup = useCallback(() => {
    setActivePopup(null);
  }, []);

  const fetchUnreadFromList = useCallback(
    async (token) => {
      const listResp = await fetch(`${API_BASE_URL}/notifications`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!listResp.ok) {
        return unreadCountRef.current;
      }

      const listData = await listResp.json();
      if (listData?.success) {
        const count =
          typeof listData.unreadCount === 'number'
            ? listData.unreadCount
            : Array.isArray(listData.notifications)
              ? listData.notifications.filter((n) => !n.isRead).length
              : 0;
        return applyCount(count);
      }
      return unreadCountRef.current;
    },
    [applyCount]
  );

  const refreshUnreadCount = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        hasInitializedRef.current = false;
        lastCountRef.current = 0;
        setUnreadCountState(0);
        setActivePopup(null);
        return 0;
      }

      setIsLoadingUnread(true);

      if (useListFallbackRef.current) {
        return await fetchUnreadFromList(token);
      }

      const response = await fetch(`${API_BASE_URL}/notifications/unread-count`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (response.status === 404) {
        useListFallbackRef.current = true;
        return await fetchUnreadFromList(token);
      }

      if (!response.ok) {
        return unreadCountRef.current;
      }

      const data = await response.json();
      if (data?.success) {
        return applyCount(data.unreadCount);
      }
      return unreadCountRef.current;
    } catch (err) {
      console.error('Error refreshing unread notifications count:', err);
      return unreadCountRef.current;
    } finally {
      setIsLoadingUnread(false);
    }
  }, [applyCount, fetchUnreadFromList]);

  useEffect(() => {
    const prevUserId = prevUserIdRef.current;
    prevUserIdRef.current = userId;

    let intervalId = null;

    if (prevUserId !== userId) {
      hasInitializedRef.current = false;
      lastCountRef.current = 0;
      setActivePopup(null);
    }

    if (userId) {
      refreshUnreadCount();
      intervalId = setInterval(refreshUnreadCount, POLL_INTERVAL_MS);
    } else if (prevUserId && !userId) {
      setUnreadCountState(0);
      setActivePopup(null);
    } else {
      (async () => {
        const token = await AsyncStorage.getItem('authToken');
        if (token) {
          refreshUnreadCount();
        }
      })();
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [userId, refreshUnreadCount]);

  const markNotificationRead = useCallback(
    async (notificationId, { wasUnread = true } = {}) => {
      if (!notificationId) return;
      if (wasUnread) {
        applyCount(Math.max(0, unreadCountRef.current - 1));
      }
      try {
        const token = await AsyncStorage.getItem('authToken');
        if (!token) return;

        await fetch(`${API_BASE_URL}/notifications/${notificationId}/read`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}` },
        });
        await refreshUnreadCount();
      } catch (err) {
        console.error('Error marking notification read:', err);
      }
    },
    [applyCount, refreshUnreadCount]
  );

  const markAllNotificationsRead = useCallback(async () => {
    applyCount(0);
    setActivePopup(null);
    try {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) return;

      const response = await fetch(`${API_BASE_URL}/notifications/read-all`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 404) {
        const listResp = await fetch(`${API_BASE_URL}/notifications`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (listResp.ok) {
          const listData = await listResp.json().catch(() => null);
          const unreadItems = Array.isArray(listData?.notifications)
            ? listData.notifications.filter((n) => !n.isRead)
            : [];
          await Promise.all(
            unreadItems.map((n) =>
              fetch(`${API_BASE_URL}/notifications/${n.id}/read`, {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${token}` },
              }).catch(() => {})
            )
          );
        }
        return;
      }
      if (!response.ok) {
        await refreshUnreadCount();
      }
    } catch (err) {
      console.error('Error marking all notifications read:', err);
      await refreshUnreadCount();
    }
  }, [applyCount, refreshUnreadCount]);

  const value = useMemo(
    () => ({
      unreadCount,
      isLoadingUnread,
      activePopup,
      dismissPopup,
      setUnreadCount,
      refreshUnreadCount,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      unreadCount,
      isLoadingUnread,
      activePopup,
      dismissPopup,
      setUnreadCount,
      refreshUnreadCount,
      markNotificationRead,
      markAllNotificationsRead,
    ]
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
