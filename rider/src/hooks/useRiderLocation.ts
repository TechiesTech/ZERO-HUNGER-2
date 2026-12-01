import { useEffect, useRef, useState, useCallback } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import { riderService } from '../services/riderService';

interface UseRiderLocationOptions {
  isOnline: boolean;
  hasActiveDelivery: boolean;
  onError?: (msg: string) => void;
}

export function useRiderLocation({ isOnline, hasActiveDelivery, onError }: UseRiderLocationOptions) {
  const [lastCoords, setLastCoords] = useState<{ latitude: number; longitude: number; heading?: number | null } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const watchIdRef = useRef<string | null>(null);
  const lastSentRef = useRef<number>(0);

  // Interval: 5s when active delivery, 20s when idle online
  const minIntervalMs = hasActiveDelivery ? 5000 : 20000;

  const sendLocation = useCallback(
    async (coords: { latitude: number; longitude: number; heading?: number | null }) => {
      const now = Date.now();
      // Rate limiter protection: never send faster than 3.5s (max ~17/min, safely under 20 limit)
      if (now - lastSentRef.current < 3500) return;

      lastSentRef.current = now;
      try {
        await riderService.updateLocation({
          latitude: coords.latitude,
          longitude: coords.longitude,
          heading: coords.heading ?? undefined,
        });
        setGpsError(null);
      } catch (err: any) {
        console.warn('[GPS] Failed to send location ping:', err.message);
      }
    },
    []
  );

  // Send immediate GPS position when going online
  const sendImmediateLocation = useCallback(async () => {
    try {
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      });
      const coords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        heading: pos.coords.heading,
      };
      setLastCoords(coords);
      sendLocation(coords);
    } catch (err: any) {
      const message = err.code === 1 ? 'Location permission denied' : `GPS Error: ${err.message}`;
      setGpsError(message);
      onError?.(message);
    }
  }, [sendLocation, onError]);

  useEffect(() => {
    if (!isOnline) {
      if (watchIdRef.current !== null) {
        Geolocation.clearWatch({ id: watchIdRef.current });
        watchIdRef.current = null;
      }
      return;
    }

    // Trigger immediate ping on go-online
    sendImmediateLocation();

    // Watch position using Capacitor
    const watchId = Geolocation.watchPosition(
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 15000 },
      (pos) => {
        const coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          heading: pos.coords.heading,
        };
        setLastCoords(coords);

        const elapsed = Date.now() - lastSentRef.current;
        if (elapsed >= minIntervalMs) {
          sendLocation(coords);
        }
      },
      (err) => {
        const message = err.code === 1 ? 'Location permission denied' : 'Unable to acquire GPS fix';
        setGpsError(message);
        onError?.(message);
      }
    );

    watchIdRef.current = watchId;

    return () => {
      if (watchIdRef.current !== null) {
        Geolocation.clearWatch({ id: watchIdRef.current });
        watchIdRef.current = null;
      }
    };
  }, [isOnline, minIntervalMs, sendImmediateLocation, sendLocation, onError]);

  return { lastCoords, gpsError, sendImmediateLocation };
}

