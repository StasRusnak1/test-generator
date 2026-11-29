"use client";

import { useCallback, useEffect, useState } from "react";
import {
  addSectionPreset as addPresetStorage,
  readSectionPresets,
  removeSectionPreset as removePresetStorage,
} from "@/lib/tests/section-presets-storage";

export function useSectionPresets() {
  const [presets, setPresets] = useState<string[]>([]);

  useEffect(() => {
    // localStorage читається лише після монтування, щоб перший клієнтський рендер збігався з SSR ([]).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional post-hydration read of localStorage
    setPresets(readSectionPresets());
  }, []);

  const addPreset = useCallback((name: string) => {
    const next = addPresetStorage(name);
    setPresets(next);
  }, []);

  const removePreset = useCallback((name: string) => {
    const next = removePresetStorage(name);
    setPresets(next);
  }, []);

  const refresh = useCallback(() => {
    setPresets(readSectionPresets());
  }, []);

  return { presets, addPreset, removePreset, refresh };
}
