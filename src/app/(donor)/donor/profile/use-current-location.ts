"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FlyTarget } from "@/components/map/location-picker";
import {
  locationFailureMessage,
  LOCATION_UNSUPPORTED_MESSAGE,
  roundPin,
  type MapPinPoint,
} from "@/lib/map-pin";

/**
 * The map pin half of the Profile screen, copied from the wizard's details step:
 * a locating flag, a counter bumped on every manual pick so a slower geolocation
 * answer cannot overwrite a newer pick, and no state update after unmount.
 *
 * `blocked` is read through a ref so the geolocation callbacks see the current
 * value (a save started while the lookup was running) instead of the value from
 * the render that started the lookup.
 */
export function useCurrentLocation({
  blocked,
  onUserPin,
}: {
  blocked: boolean;
  /** Runs after an accepted manual pick or location result, never after setPin. */
  onUserPin?: () => void;
}) {
  const [pin, setPinState] = useState<MapPinPoint | null>(null);
  const [flyTo, setFlyTo] = useState<FlyTarget | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  // Bumped on every manual map pick, so an older geolocation answer loses.
  const pickVersion = useRef(0);
  const locatingRef = useRef(false);
  const blockedRef = useRef(blocked);
  const onUserPinRef = useRef(onUserPin);
  const mountedRef = useRef(true);

  useEffect(() => {
    blockedRef.current = blocked;
    onUserPinRef.current = onUserPin;
  }, [blocked, onUserPin]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /**
   * Load and reset use this: what it sets is already what the server stores. It also
   * bumps the pick counter, so a lookup started before the reset cannot replace it.
   */
  const setPin = useCallback((point: MapPinPoint | null) => {
    pickVersion.current += 1;
    setPinState(point === null ? null : roundPin(point));
    setFlyTo(null);
  }, []);

  const pickOnMap = useCallback((point: MapPinPoint) => {
    if (blockedRef.current) return;
    pickVersion.current += 1;
    // A manual pick replaces any earlier "move the map" command.
    setFlyTo(null);
    // numeric(9,6): round here so what is shown is what is saved.
    setPinState(roundPin(point));
    onUserPinRef.current?.();
  }, []);

  const locateMe = useCallback(() => {
    if (locatingRef.current || blockedRef.current) return;
    if (!("geolocation" in navigator)) {
      setLocationMessage(LOCATION_UNSUPPORTED_MESSAGE);
      return;
    }

    locatingRef.current = true;
    setLocating(true);
    setLocationMessage(null);
    const startedAt = pickVersion.current;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        locatingRef.current = false;
        if (!mountedRef.current) return;
        setLocating(false);
        // The donor picked a point on the map while this lookup was running; keep that pick.
        if (pickVersion.current !== startedAt) return;
        if (blockedRef.current) return;
        const point = roundPin({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setPinState(point);
        setFlyTo({ ...point, id: Date.now() });
        onUserPinRef.current?.();
      },
      (failure) => {
        locatingRef.current = false;
        if (!mountedRef.current) return;
        setLocating(false);
        if (pickVersion.current !== startedAt) return;
        setLocationMessage(locationFailureMessage(failure.code));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }, []);

  return { pin, setPin, flyTo, locating, locationMessage, pickOnMap, locateMe };
}
