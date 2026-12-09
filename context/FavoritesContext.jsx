import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '../utils/api';

const FavoritesContext = createContext({
  favorites: [],
  favoriteIds: new Set(),
  favoriteCount: 0,
  isLoadingFavorites: false,
  isFavorited: () => false,
  toggleFavorite: async () => null,
  refreshFavorites: async () => [],
  clearFavorites: () => {},
});

export function FavoritesProvider({ userId, children }) {
  const [favorites, setFavorites] = useState([]);
  const [favoriteIdList, setFavoriteIdList] = useState([]);
  const [isLoadingFavorites, setIsLoadingFavorites] = useState(false);

  const prevUserIdRef = useRef(userId);
  const favoritesRef = useRef(favorites);
  const favoriteIdListRef = useRef(favoriteIdList);

  favoritesRef.current = favorites;
  favoriteIdListRef.current = favoriteIdList;

  const favoriteIds = useMemo(() => new Set(favoriteIdList), [favoriteIdList]);

  const clearFavorites = useCallback(() => {
    setFavorites([]);
    setFavoriteIdList([]);
  }, []);

  const refreshFavorites = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        setFavorites([]);
        setFavoriteIdList([]);
        return [];
      }

      setIsLoadingFavorites(true);
      const response = await fetch(`${API_BASE_URL}/properties/favorites`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        return favoritesRef.current;
      }

      const data = await response.json();
      if (data?.success && Array.isArray(data.favorites)) {
        const ids = data.favorites
          .map((item) => item?.id ?? item?.property_id)
          .filter((id) => id !== null && id !== undefined)
          .map((id) => String(id));
        setFavorites(data.favorites);
        setFavoriteIdList(ids);
        return data.favorites;
      }

      return favoritesRef.current;
    } catch (err) {
      console.error('Error refreshing favorites:', err);
      return favoritesRef.current;
    } finally {
      setIsLoadingFavorites(false);
    }
  }, []);

  useEffect(() => {
    const prevUserId = prevUserIdRef.current;
    prevUserIdRef.current = userId;

    if (userId) {
      refreshFavorites();
    } else if (prevUserId && !userId) {
      // User logged out — clear cached favorite state immediately
      clearFavorites();
    } else {
      // Initial mount before App.jsx hydrates userData: check stored token
      (async () => {
        const token = await AsyncStorage.getItem('authToken');
        if (token) {
          refreshFavorites();
        }
      })();
    }
  }, [userId, refreshFavorites, clearFavorites]);

  const isFavorited = useCallback(
    (propertyId) => {
      if (propertyId === null || propertyId === undefined) return false;
      return favoriteIds.has(String(propertyId));
    },
    [favoriteIds]
  );

  const toggleFavorite = useCallback(
    async (propertyId) => {
      if (propertyId === null || propertyId === undefined) return null;

      const token = await AsyncStorage.getItem('authToken');
      if (!token) {
        Alert.alert('Login Required', 'Please log in to save favorites.');
        return null;
      }

      const idKey = String(propertyId);
      const prevIds = favoriteIdListRef.current;
      const prevFavorites = favoritesRef.current;
      const wasFavorited = prevIds.includes(idKey);

      // Optimistic update across all screens
      const nextIds = wasFavorited
        ? prevIds.filter((id) => id !== idKey)
        : [...prevIds, idKey];
      setFavoriteIdList(nextIds);
      if (wasFavorited) {
        setFavorites((prev) =>
          prev.filter((item) => String(item?.id ?? item?.property_id) !== idKey)
        );
      }

      try {
        const response = await fetch(`${API_BASE_URL}/properties/${propertyId}/favorite`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to update favorite status');
        }

        const confirmedFavorited = Boolean(data.isFavorited);

        setFavoriteIdList((curr) => {
          const exists = curr.includes(idKey);
          if (confirmedFavorited && !exists) return [...curr, idKey];
          if (!confirmedFavorited && exists) return curr.filter((id) => id !== idKey);
          return curr;
        });

        if (confirmedFavorited) {
          // Refresh full favorites list so FavoritesScreen has complete metadata
          refreshFavorites();
        } else {
          setFavorites((prev) =>
            prev.filter((item) => String(item?.id ?? item?.property_id) !== idKey)
          );
        }

        return confirmedFavorited;
      } catch (err) {
        console.error('Error toggling favorite:', err);
        // Roll back optimistic state
        setFavoriteIdList(prevIds);
        setFavorites(prevFavorites);
        Alert.alert('Error', 'Failed to update favorite status.');
        return null;
      }
    },
    [refreshFavorites]
  );

  const value = useMemo(
    () => ({
      favorites,
      favoriteIds,
      favoriteCount: favoriteIds.size,
      isLoadingFavorites,
      isFavorited,
      toggleFavorite,
      refreshFavorites,
      clearFavorites,
    }),
    [
      favorites,
      favoriteIds,
      isLoadingFavorites,
      isFavorited,
      toggleFavorite,
      refreshFavorites,
      clearFavorites,
    ]
  );

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites() {
  return useContext(FavoritesContext);
}
