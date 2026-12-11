import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mcKeyFormatter } from "utils/functions";

import type { BackgroundExtended, Mix } from "db/types";
import usePersistedState from "hooks/usePersistedState";

import type {
  MixcloudActions,
  MixcloudContextState,
  MixcloudFilters,
  MixcloudState,
  MixProgress,
  MixProgressMap,
  MixProgressStatus,
  Scale,
  SessionState,
  UseMixcloudContextStateOptions,
} from "./types";

// How many previously heard mixes Previous can step back through
const MAX_PLAY_HISTORY = 50;

declare global {
  interface Window {
    Mixcloud: any;
    onMixcloudWidgetReady?: () => void;
  }
}

const useMixcloudContextState = (
  options: UseMixcloudContextStateOptions = {},
): MixcloudContextState => {
  const {
    initialKeys = [],
    initialAutoPlay = true,
    onReady,
    onPlay,
    onPause,
    onEnded,
    onProgress,
  } = options;

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const widgetRef = useRef<any>(null);
  const scriptLoadedRef = useRef(false);
  const widgetReadyRef = useRef(false);
  const [autoPlay, setAutoPlayState] = useState(initialAutoPlay);
  const [mixProgress, setMixProgress] = usePersistedState<MixProgressMap>(
    "mix-progress",
    {},
  );
  const [session, setSession] = useState<SessionState>({
    scale: { x: 1 },
    background: null,
    manualMode: false,
  });

  const [state, setState] = useState<MixcloudState>({
    isPlaying: false,
    isLoading: false,
    currentIndex: 0,
    currentKey: initialKeys.length > 0 ? initialKeys[0] : null,
    duration: 0,
    position: 0,
    volume: 0.8,
    previousVolume: 0.8,
    keys: initialKeys.length > 0 ? initialKeys : [], // Start empty if no initial keys
    mixData: [],
    isLoadingMixes: initialKeys.length === 0, // Show loading if starting empty
    currentFilters: {},
    error: null,
    filters: {
      category: "",
      name: "",
      tags: "",
    },
    mixProgress,
    pendingSeekPosition: null,
    shuffleMode: false,
    temporaryMessage: null,
    autoPlayBlocked: false,
    isWidgetReady: false,
  });

  // Sync state with persisted mix progress
  useEffect(() => {
    setState((prev) => ({ ...prev, mixProgress }));
  }, [mixProgress]);

  // Helper function to determine progress status
  const getProgressStatus = useCallback(
    (position: number, duration: number): MixProgressStatus => {
      if (position < 20) {
        return "unplayed";
      } else if (position >= duration - 20) {
        return "complete";
      } else {
        return "in_progress";
      }
    },
    [],
  );

  const widgetUrl = state.currentKey
    ? `https://player-widget.mixcloud.com/widget/iframe/?hide_cover=1&mini=1&feed=${encodeURIComponent(
        state.currentKey,
      )}&autoplay=${autoPlay ? "1" : "0"}`
    : null;

  // Helper functions for shuffle logic
  const getUnplayedMixes = useCallback(() => {
    return state.keys.filter((key) => {
      const progress = mixProgress[key];
      return !progress || progress.status === "unplayed";
    });
  }, [state.keys, mixProgress]);

  const playNextMix = useCallback(() => {
    if (state.keys.length === 0) return;

    if (state.shuffleMode) {
      // Shuffle mode: play random unplayed mix, or any random if all played
      const unplayedMixes = getUnplayedMixes();

      if (unplayedMixes.length > 0) {
        // Play random unplayed mix
        const randomIndex = Math.floor(Math.random() * unplayedMixes.length);
        const randomKey = unplayedMixes[randomIndex];
        const keyIndex = state.keys.indexOf(randomKey);

        setState((prev) => ({
          ...prev,
          currentIndex: keyIndex,
          currentKey: randomKey,
          isPlaying: false,
          position: 0,
          duration: 0,
        }));
      } else {
        // All mixes played, play any random mix
        const randomIndex = Math.floor(Math.random() * state.keys.length);
        const randomKey = state.keys[randomIndex];

        setState((prev) => ({
          ...prev,
          currentIndex: randomIndex,
          currentKey: randomKey,
          isPlaying: false,
          position: 0,
          duration: 0,
        }));
      }
    } else {
      // Normal mode: play next in order, loop to first when at end
      const nextIndex = (state.currentIndex + 1) % state.keys.length;
      const nextKey = state.keys[nextIndex];

      setState((prev) => ({
        ...prev,
        currentIndex: nextIndex,
        currentKey: nextKey,
        isPlaying: false,
        position: 0,
        duration: 0,
      }));
    }
  }, [state.keys, state.currentIndex, state.shuffleMode, getUnplayedMixes]);

  // Load Mixcloud widget script
  useEffect(() => {
    if (scriptLoadedRef.current) return;

    const script = document.createElement("script");
    script.src = "https://widget.mixcloud.com/media/js/widgetApi.js";
    script.async = true;

    script.onload = () => {
      scriptLoadedRef.current = true;
    };

    document.head.appendChild(script);

    return () => {
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };
  }, []);

  // Latest values for the widget's event handlers. Reading these through a ref
  // means the widget is only (re)initialised when the mix changes, not every
  // time a callback identity changes (which happened on every progress tick).
  const latestRef = useRef({
    onReady,
    onPlay,
    onPause,
    onEnded,
    onProgress,
    playNextMix,
    getProgressStatus,
    volume: state.volume,
    pendingSeekPosition: state.pendingSeekPosition,
  });
  useEffect(() => {
    latestRef.current = {
      onReady,
      onPlay,
      onPause,
      onEnded,
      onProgress,
      playNextMix,
      getProgressStatus,
      volume: state.volume,
      pendingSeekPosition: state.pendingSeekPosition,
    };
  });

  // Initialize the widget for the current mix once both the widget API script
  // and the iframe are available. The script loads asynchronously, so this
  // must wait for it rather than bail out: a ref change does not re-run an
  // effect, so bailing out left the widget permanently unconnected.
  useEffect(() => {
    const currentKey = state.currentKey;
    // A new mix gets a new widget, which is not ready until its handshake
    setState((prev) =>
      prev.isWidgetReady ? { ...prev, isWidgetReady: false } : prev,
    );
    if (!currentKey) return;

    let cancelled = false;

    const initializeWidget = () => {
      if (window.Mixcloud && iframeRef.current) {
        widgetReadyRef.current = false; // Reset ready state
        const widget = window.Mixcloud.PlayerWidget(iframeRef.current);
        widgetRef.current = widget;

        // Set up event listeners
        widget.ready.then(() => {
          // A newer mix has replaced this widget; don't attach stale handlers
          if (cancelled || widgetRef.current !== widget) return;
          widgetReadyRef.current = true;

          widget.events.pause.on(() => {
            setState((prev) => ({ ...prev, isPlaying: false }));
            latestRef.current.onPause?.();
          });

          widget.events.play.on(() => {
            setState((prev) => ({
              ...prev,
              isPlaying: true,
              isLoading: false,
            }));
            latestRef.current.onPlay?.();
          });

          widget.events.ended.on(() => {
            setState((prev) => ({ ...prev, isPlaying: false }));
            latestRef.current.onEnded?.();
            // Auto-advance to next mix
            latestRef.current.playNextMix();
          });

          widget.events.buffering.on(() => {
            setState((prev) => ({ ...prev, isLoading: true }));
          });

          widget.events.progress.on((position: number, duration: number) => {
            setState((prev) => {
              // Handle pending seek position
              if (prev.pendingSeekPosition !== null && duration > 0) {
                // Seek to the saved position once we have duration info
                setTimeout(() => {
                  if (widgetRef.current === widget) {
                    widget.seek(prev.pendingSeekPosition);
                  }
                }, 500); // Small delay to ensure widget is ready

                return {
                  ...prev,
                  position,
                  duration,
                  isLoading: false,
                  pendingSeekPosition: null, // Clear the pending seek
                };
              }

              return {
                ...prev,
                position,
                duration,
                isLoading: false,
              };
            });

            // Update mix progress if we have a valid duration
            if (duration > 0) {
              const status = latestRef.current.getProgressStatus(
                position,
                duration,
              );
              const progressData: MixProgress = {
                key: currentKey,
                duration,
                position,
                lastPlayed: Date.now(),
                status,
              };

              setMixProgress((prev) => ({
                ...prev,
                [currentKey]: progressData,
              }));
            }

            latestRef.current.onProgress?.(position, duration);
          });

          // Set initial volume
          widget.setVolume(latestRef.current.volume);

          // Handle pending seek position if widget just became ready
          if (latestRef.current.pendingSeekPosition !== null) {
            setTimeout(() => {
              const seekTo = latestRef.current.pendingSeekPosition;
              if (widgetRef.current === widget && seekTo !== null) {
                widget.seek(seekTo);
                setState((prev) => ({ ...prev, pendingSeekPosition: null }));
              }
            }, 1000);
          }

          setState((prev) => ({ ...prev, isWidgetReady: true }));
          latestRef.current.onReady?.();
        });
      }
    };

    // Wait for the widget API script, and for the iframe to have navigated to
    // Mixcloud: its contentDocument is null once it is cross-origin. Attaching
    // earlier makes widgetApi.js post to the blank initial document, which
    // logs a postMessage origin-mismatch error.
    const waitForWidget = setInterval(() => {
      const iframe = iframeRef.current;
      if (window.Mixcloud && iframe && iframe.contentDocument === null) {
        clearInterval(waitForWidget);
        initializeWidget();
      }
    }, 100);

    return () => {
      cancelled = true;
      clearInterval(waitForWidget);
    };
    // setMixProgress is a stable state setter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.currentKey]);

  const play = useCallback(() => {
    if (widgetRef.current && widgetReadyRef.current) {
      widgetRef.current.play();
    }
  }, []);

  const pause = useCallback(() => {
    if (widgetRef.current) {
      widgetRef.current.pause();
    }
  }, []);

  const toggle = useCallback(() => {
    if (state.isPlaying) {
      pause();
    } else {
      play();
    }
  }, [state.isPlaying, play, pause]);

  const goToTrack = useCallback(
    (index: number, fromSavedPosition: boolean = false) => {
      if (index >= 0 && index < state.keys.length) {
        const mixKey = state.keys[index];
        const progress = mixProgress[mixKey];

        // Determine if we should seek to saved position
        let seekPosition = null;
        if (fromSavedPosition && progress && progress.position > 20) {
          // Only seek if we have meaningful progress (more than 20 seconds)
          seekPosition = progress.position;
        }

        setState((prev) => ({
          ...prev,
          currentIndex: index,
          currentKey: mixKey,
          isPlaying: false,
          isLoading: true,
          position: 0,
          duration: 0,
          pendingSeekPosition: seekPosition,
          // Keep existing interaction state - don't reset it
        }));
      }
    },
    [state.keys, mixProgress],
  );

  const next = useCallback(() => {
    playNextMix();
  }, [playNextMix]);

  // Play history: every mix change (next, mix ended, shuffle, random, mix
  // list...) records the mix being left, so Previous can go back to what was
  // actually heard rather than the neighbouring mix in the list.
  const historyRef = useRef<string[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const goingBackRef = useRef(false);
  useEffect(() => {
    const leftKey = lastKeyRef.current;
    lastKeyRef.current = state.currentKey;
    if (goingBackRef.current) {
      // Stepping back through history: don't record the mix we just left
      goingBackRef.current = false;
      return;
    }
    if (leftKey && leftKey !== state.currentKey) {
      const history = historyRef.current;
      if (history[history.length - 1] !== leftKey) {
        history.push(leftKey);
        if (history.length > MAX_PLAY_HISTORY) history.shift();
      }
    }
  }, [state.currentKey]);

  const previous = useCallback(() => {
    // Go back to the most recently heard mix that is in the current list
    // (mixes filtered out since they were heard are skipped)
    const history = historyRef.current;
    while (history.length > 0) {
      const key = history.pop()!;
      const index = state.keys.indexOf(key);
      if (key !== state.currentKey && index !== -1) {
        goingBackRef.current = true;
        goToTrack(index);
        return;
      }
    }

    // Nothing heard before this mix: fall back to the previous one in the list
    if (state.keys.length === 0) return;
    const prevIndex =
      state.currentIndex <= 0 ? state.keys.length - 1 : state.currentIndex - 1;
    goToTrack(prevIndex);
  }, [state.keys, state.currentKey, state.currentIndex, goToTrack]);

  const seek = useCallback((position: number) => {
    if (widgetRef.current) {
      widgetRef.current.seek(position);
    }
  }, []);

  const setVolume = useCallback((volume: number) => {
    const clampedVolume = Math.max(0, Math.min(1, volume));
    setState((prev) => ({
      ...prev,
      previousVolume: prev.volume > 0 ? prev.volume : prev.previousVolume,
      volume: clampedVolume,
    }));
    if (widgetRef.current) {
      widgetRef.current.setVolume(clampedVolume);
    }
  }, []);

  const toggleMute = useCallback(() => {
    setState((prev) => {
      const newVolume = prev.volume === 0 ? prev.previousVolume : 0;
      const newPreviousVolume =
        prev.volume > 0 ? prev.volume : prev.previousVolume;

      if (widgetRef.current) {
        widgetRef.current.setVolume(newVolume);
      }

      return {
        ...prev,
        volume: newVolume,
        previousVolume: newPreviousVolume,
      };
    });
  }, []);

  const setKeys = useCallback((keys: string[]) => {
    setState((prev) => ({
      ...prev,
      keys,
      currentIndex: 0,
      currentKey: keys[0] || null,
      isPlaying: false,
      isLoading: keys.length > 0,
      position: 0,
      duration: 0,
    }));
  }, []);

  const setAutoPlay = useCallback((newAutoPlay: boolean) => {
    setAutoPlayState(newAutoPlay);
  }, []);

  // Helper function to sort mixes by listOrder first, then name second
  const sortMixes = useCallback((mixes: Mix[]): Mix[] => {
    return [...mixes].sort((a, b) => {
      // First sort by listOrder
      if (a.listOrder !== b.listOrder) {
        return a.listOrder - b.listOrder;
      }
      // Then sort by name
      return a.name.localeCompare(b.name);
    });
  }, []);

  // API functions
  const loadMixes = useCallback(async (filters: MixcloudFilters = {}) => {
    setState((prev) => ({ ...prev, isLoadingMixes: true, error: null }));

    try {
      const queryParams = new URLSearchParams();

      if (filters.category) queryParams.append("category", filters.category);
      if (filters.name) queryParams.append("name", filters.name);
      if (filters.notes) queryParams.append("notes", filters.notes);
      if (filters.tags) queryParams.append("tags", filters.tags);
      if (filters.date) queryParams.append("date", filters.date);

      const response = await fetch(`/api/mixes?${queryParams.toString()}`);

      if (!response.ok) {
        throw new Error(`Failed to load mixes: ${response.statusText}`);
      }

      const mixes: Mix[] = await response.json();
      const sortedMixes = sortMixes(mixes);
      const keys = sortedMixes.map((mix) => mcKeyFormatter(mix.mixcloudKey));

      setState((prev) => ({
        ...prev,
        keys,
        mixData: sortedMixes,
        currentFilters: filters,
        isLoadingMixes: false,
        error: null,
        currentIndex: 0,
        currentKey: keys[0] || null,
        isPlaying: false,
        position: 0,
        duration: 0,
      }));
    } catch (error) {
      setState((prev) => ({
        ...prev,
        isLoadingMixes: false,
        error:
          error instanceof Error ? error.message : "Unknown error occurred",
      }));
    }
  }, []);

  const applyFilters = useCallback(
    async (filters: MixcloudFilters) => {
      await loadMixes(filters);
    },
    [loadMixes],
  );

  const setFilters = useCallback((filters: MixcloudFilters) => {
    setState((prev) => ({ ...prev, filters }));
  }, []);

  const updateFilter = useCallback((key: string, value: string) => {
    setState((prev) => ({
      ...prev,
      filters: { ...prev.filters, [key]: value },
    }));
  }, []);

  const loadRandomMix = useCallback(async (category?: string) => {
    setState((prev) => ({ ...prev, isLoadingMixes: true, error: null }));

    try {
      const url =
        category && category !== "all"
          ? `/api/randomMix/${category}`
          : "/api/randomMix";

      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`Failed to load random mix: ${response.statusText}`);
      }

      const data = await response.json();
      const randomKey = mcKeyFormatter(data.mcKey);

      setState((prev) => ({
        ...prev,
        keys: [randomKey],
        currentIndex: 0,
        currentKey: randomKey,
        isLoadingMixes: false,
        error: null,
        isPlaying: false,
        position: 0,
        duration: 0,
      }));
    } catch (error) {
      setState((prev) => ({
        ...prev,
        isLoadingMixes: false,
        error:
          error instanceof Error ? error.message : "Unknown error occurred",
      }));
    }
  }, []);

  const loadMixesPreserveCurrent = useCallback(
    async (filters: MixcloudFilters = {}) => {
      setState((prev) => ({ ...prev, isLoadingMixes: true, error: null }));

      try {
        const queryParams = new URLSearchParams();

        if (filters.category) queryParams.append("category", filters.category);
        if (filters.name) queryParams.append("name", filters.name);
        if (filters.notes) queryParams.append("notes", filters.notes);
        if (filters.tags) queryParams.append("tags", filters.tags);
        if (filters.date) queryParams.append("date", filters.date);

        const response = await fetch(`/api/mixes?${queryParams.toString()}`);

        if (!response.ok) {
          throw new Error(`Failed to load mixes: ${response.statusText}`);
        }

        const mixes: Mix[] = await response.json();
        const sortedMixes = sortMixes(mixes);
        const keys = sortedMixes.map((mix) => mcKeyFormatter(mix.mixcloudKey));

        setState((prev) => {
          const currentKey = prev.currentKey;
          let newCurrentIndex = 0;

          // Find the current playing mix in the new list
          if (currentKey) {
            const foundIndex = keys.findIndex((key) => key === currentKey);
            if (foundIndex !== -1) {
              newCurrentIndex = foundIndex;
            } else {
              // Current mix not found in filtered list, keep it at the beginning
              keys.unshift(currentKey);
              newCurrentIndex = 0;
            }
          }

          return {
            ...prev,
            keys,
            mixData: sortedMixes,
            currentFilters: filters,
            isLoadingMixes: false,
            error: null,
            currentIndex: newCurrentIndex,
            // IMPORTANT: Do NOT change currentKey to avoid widget reinitialization
            // This preserves the widget's autoplay capability
          };
        });
      } catch (error) {
        setState((prev) => ({
          ...prev,
          isLoadingMixes: false,
          error:
            error instanceof Error ? error.message : "Unknown error occurred",
        }));
      }
    },
    [],
  );

  const clearFilters = useCallback(async () => {
    setState((prev) => ({ ...prev, isLoadingMixes: true, error: null }));

    try {
      // Reset the filter state
      setState((prev) => ({
        ...prev,
        filters: {
          category: "",
          name: "",
          tags: "",
        },
      }));

      // Load all mixes without filters
      const response = await fetch("/api/mixes");

      if (!response.ok) {
        throw new Error(`Failed to load mixes: ${response.statusText}`);
      }

      const mixes: Mix[] = await response.json();
      const sortedMixes = sortMixes(mixes);
      const keys = sortedMixes.map((mix) => mcKeyFormatter(mix.mixcloudKey));

      setState((prev) => {
        const currentKey = prev.currentKey;
        let newCurrentIndex = prev.currentIndex;

        // Find the current playing mix in the new unfiltered list
        if (currentKey) {
          const foundIndex = keys.findIndex((key) => key === currentKey);
          if (foundIndex !== -1) {
            newCurrentIndex = foundIndex;
          }
        }

        return {
          ...prev,
          keys,
          mixData: sortedMixes,
          currentFilters: {},
          isLoadingMixes: false,
          error: null,
          currentIndex: newCurrentIndex,
          // CRITICAL: Do NOT update currentKey - this prevents widget reload
        };
      });
    } catch (error) {
      setState((prev) => ({
        ...prev,
        isLoadingMixes: false,
        error:
          error instanceof Error ? error.message : "Unknown error occurred",
      }));
    }
  }, [sortMixes]);

  const loadMixesWithRandomStart = useCallback(
    async (filters: MixcloudFilters = {}) => {
      setState((prev) => ({ ...prev, isLoadingMixes: true, error: null }));

      try {
        const queryParams = new URLSearchParams();

        if (filters.category) queryParams.append("category", filters.category);
        if (filters.name) queryParams.append("name", filters.name);
        if (filters.notes) queryParams.append("notes", filters.notes);
        if (filters.tags) queryParams.append("tags", filters.tags);
        if (filters.date) queryParams.append("date", filters.date);

        const response = await fetch(`/api/mixes?${queryParams.toString()}`);

        if (!response.ok) {
          throw new Error(`Failed to load mixes: ${response.statusText}`);
        }

        const mixes: Mix[] = await response.json();
        const sortedMixes = sortMixes(mixes);
        const keys = sortedMixes.map((mix) => mcKeyFormatter(mix.mixcloudKey));

        // Select a random starting index
        const randomIndex = Math.floor(Math.random() * keys.length);
        const randomKey = keys[randomIndex];

        setState((prev) => ({
          ...prev,
          keys,
          mixData: sortedMixes,
          currentFilters: filters,
          isLoadingMixes: false,
          error: null,
          currentIndex: randomIndex,
          currentKey: randomKey,
          isPlaying: false,
          position: 0,
          duration: 0,
        }));
      } catch (error) {
        setState((prev) => ({
          ...prev,
          isLoadingMixes: false,
          error:
            error instanceof Error ? error.message : "Unknown error occurred",
        }));
      }
    },
    [],
  );

  const loadSpecificMix = useCallback(async (mixKey: string) => {
    setState((prev) => ({ ...prev, isLoadingMixes: true, error: null }));

    try {
      // Convert clean mix key back to full format if needed
      const fullMixKey = mixKey.startsWith("/rymixxx/")
        ? mixKey
        : `/rymixxx/${mixKey}/`;

      // Load all mixes first to get the full list context
      const response = await fetch("/api/mixes");

      if (!response.ok) {
        throw new Error(`Failed to load mixes: ${response.statusText}`);
      }

      const mixes: Mix[] = await response.json();
      const sortedMixes = sortMixes(mixes);
      const keys = sortedMixes.map((mix) => mcKeyFormatter(mix.mixcloudKey));

      // Find the specific mix in the list using the full key
      const targetIndex = keys.findIndex((key) => key === fullMixKey);

      if (targetIndex === -1) {
        throw new Error(`Mix "${fullMixKey}" not found`);
      }

      setState((prev) => ({
        ...prev,
        keys,
        mixData: sortedMixes,
        currentFilters: {},
        isLoadingMixes: false,
        error: null,
        currentIndex: targetIndex,
        currentKey: fullMixKey,
        isPlaying: false,
        position: 0,
        duration: 0,
      }));
    } catch (error) {
      setState((prev) => ({
        ...prev,
        isLoadingMixes: false,
        error:
          error instanceof Error ? error.message : "Unknown error occurred",
      }));
    }
  }, []);

  const temporaryMessageTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const showTemporaryMessage = useCallback((message: string) => {
    // Clear any existing timeout to prevent overlapping messages
    if (temporaryMessageTimeoutRef.current) {
      clearTimeout(temporaryMessageTimeoutRef.current);
    }

    // Don't show if already showing the same message
    setState((prev) => {
      if (prev.temporaryMessage === message) {
        return prev;
      }
      return { ...prev, temporaryMessage: message };
    });

    // Calculate duration based on message length
    // Message format: padding (30) + formatted message + padding (30)
    // Formatted message: uppercase, spaces->!, remove apostrophes
    const formattedMessage = message
      .toUpperCase()
      .replace(/'/g, "")
      .replace(/ /g, "!");
    const DISPLAY_WIDTH = 30;
    const TEMP_SCROLL_SPEED = 150; // ms per character scroll (faster than normal 300ms)

    // Clear when the last character (end of trailing padding) exits the visible display
    // This happens when we've scrolled: message.length + DISPLAY_WIDTH (trailing pad)
    // The leading padding is just for the initial delay before message appears
    const scrollsNeeded = formattedMessage.length + DISPLAY_WIDTH;
    const duration = scrollsNeeded * TEMP_SCROLL_SPEED;

    temporaryMessageTimeoutRef.current = setTimeout(() => {
      setState((prev) => ({ ...prev, temporaryMessage: null }));
      temporaryMessageTimeoutRef.current = null;
    }, duration);
  }, []);

  const shareCurrentMix = useCallback(() => {
    if (state.currentKey) {
      // Clean up the mix key for sharing - remove /rymixxx/ prefix and trailing slash
      const cleanMixKey = state.currentKey
        .replace(/^\/rymixxx\//, "") // Remove /rymixxx/ prefix
        .replace(/\/$/, ""); // Remove trailing slash

      const shareUrl = `${window.location.origin}?mix=${encodeURIComponent(cleanMixKey)}`;

      // Copy to clipboard
      navigator.clipboard
        .writeText(shareUrl)
        .then(() => {
          showTemporaryMessage("*** Link copied to clipboard ***");
        })
        .catch((err) => {
          console.error("Failed to copy to clipboard:", err);
          showTemporaryMessage("Failed to copy link");
        });
    }
  }, [state.currentKey, showTemporaryMessage]);

  const getMixProgress = useCallback(
    (key: string): MixProgress => {
      return (
        mixProgress[key] || {
          key,
          duration: 0,
          position: 0,
          lastPlayed: 0,
          status: "unplayed",
        }
      );
    },
    [mixProgress],
  );

  const updateMixProgress = useCallback(
    (key: string, position: number, duration: number) => {
      const status = getProgressStatus(position, duration);
      const progressData: MixProgress = {
        key,
        duration,
        position,
        lastPlayed: Date.now(),
        status,
      };

      setMixProgress((prev) => ({
        ...prev,
        [key]: progressData,
      }));
    },
    [getProgressStatus],
  );

  const startMixOver = useCallback(
    (key: string) => {
      // Reset progress for the specified mix
      const resetProgress: MixProgress = {
        key,
        duration: 0,
        position: 0,
        lastPlayed: Date.now(),
        status: "unplayed",
      };

      setMixProgress((prev) => ({
        ...prev,
        [key]: resetProgress,
      }));

      // If this is the current playing mix, seek to the beginning
      if (state.currentKey === key && widgetRef.current) {
        widgetRef.current.seek(0);
      }
    },
    [state.currentKey],
  );

  const getCurrentMix = useCallback((): Mix | null => {
    if (!state.currentKey || state.mixData.length === 0) {
      return null;
    }

    // Find the mix data based on the current key
    return (
      state.mixData.find((mix) => {
        const mixKey = mcKeyFormatter(mix.mixcloudKey);
        return mixKey === state.currentKey;
      }) || null
    );
  }, [state.currentKey, state.mixData]);

  const playRandomFromCurrentList = useCallback(() => {
    if (state.keys.length === 0) {
      return; // No mixes available
    }

    // Get a random index from the current filtered list
    const randomIndex = Math.floor(Math.random() * state.keys.length);
    const randomKey = state.keys[randomIndex];

    // Show temporary message
    showTemporaryMessage("*** Playing random mix ***");

    // Update state to play the random mix
    setState((prev) => ({
      ...prev,
      currentIndex: randomIndex,
      currentKey: randomKey,
      isPlaying: false,
      position: 0,
      duration: 0,
    }));
  }, [state.keys, showTemporaryMessage]);

  const toggleShuffle = useCallback(() => {
    setState((prev) => {
      const newShuffleMode = !prev.shuffleMode;
      showTemporaryMessage(
        `*** Shuffle mode ${newShuffleMode ? "on" : "off"} ***`,
      );
      return { ...prev, shuffleMode: newShuffleMode };
    });
  }, [showTemporaryMessage]);

  const setBackground = useCallback((background: BackgroundExtended | null) => {
    setSession((prev) => ({ ...prev, background }));
  }, []);

  const setScale = useCallback((scale: Scale) => {
    setSession((prev) => ({ ...prev, scale }));
  }, []);

  const setManualMode = useCallback((manualMode: boolean) => {
    setSession((prev) => ({ ...prev, manualMode }));
  }, []);

  const setAutoPlayBlocked = useCallback((blocked: boolean) => {
    setState((prev) => ({ ...prev, autoPlayBlocked: blocked }));
  }, []);

  const actions: MixcloudActions = useMemo(
    () => ({
      play,
      pause,
      toggle,
      next,
      previous,
      goToTrack,
      seek,
      setVolume,
      toggleMute,
      setKeys,
      setAutoPlay,
      loadMixes,
      applyFilters,
      clearFilters,
      setFilters,
      updateFilter,
      loadRandomMix,
      loadMixesPreserveCurrent,
      loadMixesWithRandomStart,
      loadSpecificMix,
      shareCurrentMix,
      getMixProgress,
      updateMixProgress,
      startMixOver,
      getCurrentMix,
      playRandomFromCurrentList,
      toggleShuffle,
      setBackground,
      setScale,
      setManualMode,
      showTemporaryMessage,
      setAutoPlayBlocked,
    }),
    [
      play,
      pause,
      toggle,
      next,
      previous,
      goToTrack,
      seek,
      setVolume,
      toggleMute,
      setKeys,
      setAutoPlay,
      loadMixes,
      applyFilters,
      clearFilters,
      setFilters,
      updateFilter,
      loadRandomMix,
      loadMixesPreserveCurrent,
      loadMixesWithRandomStart,
      loadSpecificMix,
      shareCurrentMix,
      getMixProgress,
      updateMixProgress,
      startMixOver,
      getCurrentMix,
      playRandomFromCurrentList,
      toggleShuffle,
      setBackground,
      setScale,
      setManualMode,
      showTemporaryMessage,
      setAutoPlayBlocked,
    ],
  );

  return {
    state,
    actions,
    iframeRef,
    widgetUrl,
    autoPlay,
    session,
  };
};

export default useMixcloudContextState;
