import { useMixcloud } from "contexts/mixcloud";
import { useModal } from "contexts/modal";
import React, { useEffect, useRef } from "react";

import AutoPlayPrompt from "components/modals/AutoPlayPrompt";
import LoadingMessage from "components/shared/LoadingMessage";

import {
  StyledErrorMessage,
  StyledMixcloudPlayer,
  StyledMixcloudPlayerWidget,
  StyledPlayerIframe,
  StyledRetryButton,
} from "./styles";
import { MixcloudPlayerProps } from "./types";

const AUTO_PLAY_PROMPT_ID = "auto-play-prompt";
// How long a newly loaded mix may take to start after its widget is ready
// before we assume the browser blocked auto-play.
const AUTOPLAY_GRACE_PERIOD_MS = 5000;

const MixcloudPlayer: React.FC<MixcloudPlayerProps> = ({ autoPlay = true }) => {
  const {
    state,
    actions,
    iframeRef,
    widgetUrl,
    autoPlay: autoPlayEnabled,
  } = useMixcloud();
  const { setAutoPlayBlocked } = actions;
  const modal = useModal();
  const { openModal, closeModal } = modal.actions;
  const initializedRef = useRef(false);
  const autoPlayTriggeredRef = useRef(false);
  const hasPlayedOnceRef = useRef(false); // Whether anything has played yet
  const startedKeyRef = useRef<string | null>(null); // Last mix that played

  // Initialize by loading all mixes with random starting point (client-side only)
  useEffect(() => {
    if (!initializedRef.current) {
      actions.setAutoPlay(autoPlay);

      // Check for shared mix in URL query parameters
      const urlParams = new URLSearchParams(window.location.search);
      const sharedMixKey = urlParams.get("mix");

      if (sharedMixKey) {
        // Load specific shared mix
        actions.loadSpecificMix(decodeURIComponent(sharedMixKey));
      } else {
        // Single API call approach: Load all mixes and start with random one
        // This avoids widget reinitialization issues
        actions.loadMixesWithRandomStart();
      }

      initializedRef.current = true;
    }
  }, []); // Empty dependency array - only run on mount

  // Initial auto-start: the widget URL already requests autoplay; once the
  // widget is ready (and can accept commands), ask it to play once as well.
  useEffect(() => {
    if (
      autoPlay &&
      state.isWidgetReady &&
      !state.isPlaying &&
      !autoPlayTriggeredRef.current
    ) {
      autoPlayTriggeredRef.current = true;
      actions.play();
    }
  }, [autoPlay, state.isWidgetReady, state.isPlaying, actions]);

  // Record playback: whether anything has played yet, and which mix
  useEffect(() => {
    if (state.isPlaying) {
      hasPlayedOnceRef.current = true;
      startedKeyRef.current = state.currentKey;
    }
  }, [state.isPlaying, state.currentKey]);

  // Blocked auto-play detection. After a mix change (not the initial load,
  // where the visitor has the normal Play button), the new widget should start
  // by itself. Give it a grace period measured from when the widget is ready,
  // the earliest point it can play; only then assume the browser blocked it.
  useEffect(() => {
    if (
      !autoPlayEnabled ||
      !hasPlayedOnceRef.current ||
      !state.currentKey ||
      !state.isWidgetReady ||
      state.isPlaying ||
      startedKeyRef.current === state.currentKey // started, then paused
    ) {
      return;
    }
    const timer = setTimeout(
      () => setAutoPlayBlocked(true),
      AUTOPLAY_GRACE_PERIOD_MS,
    );
    return () => clearTimeout(timer);
  }, [
    autoPlayEnabled,
    state.currentKey,
    state.isWidgetReady,
    state.isPlaying,
    setAutoPlayBlocked,
  ]);

  // autoPlayBlocked is a one-shot trigger: show the prompt, then reset it.
  // If another modal is open (e.g. Driving Mode, which has its own play
  // button), don't cover it.
  useEffect(() => {
    if (!state.autoPlayBlocked) return;
    setAutoPlayBlocked(false);
    if (!modal.state.isOpen) {
      openModal({
        id: AUTO_PLAY_PROMPT_ID,
        title: "Tap to Continue Playing",
        component: <AutoPlayPrompt />,
      });
    }
  }, [
    state.autoPlayBlocked,
    modal.state.isOpen,
    openModal,
    setAutoPlayBlocked,
  ]);

  // Playback started (by itself, or from any control): the prompt is moot
  useEffect(() => {
    if (
      state.isPlaying &&
      modal.state.isOpen &&
      modal.state.currentContent?.id === AUTO_PLAY_PROMPT_ID
    ) {
      closeModal();
    }
  }, [
    state.isPlaying,
    modal.state.isOpen,
    modal.state.currentContent?.id,
    closeModal,
  ]);

  if (state.isLoadingMixes) {
    return <LoadingMessage message="Loading mixes..." fullScreen />;
  }

  if (state.error) {
    return (
      <StyledErrorMessage>
        Error loading mixes: {state.error}
        <StyledRetryButton onClick={() => actions.clearFilters()}>
          Retry
        </StyledRetryButton>
      </StyledErrorMessage>
    );
  }

  if (state.keys.length === 0) {
    return <div>No mixes found</div>;
  }

  return (
    <StyledMixcloudPlayer>
      {/* Mixcloud Widget */}
      {widgetUrl && (
        <StyledMixcloudPlayerWidget aria-hidden="true">
          <StyledPlayerIframe
            key={state.currentKey} // Force re-render when track changes
            ref={iframeRef}
            title="Mixcloud player"
            tabIndex={-1}
            width="100%"
            height="120"
            src={widgetUrl}
            allow="autoplay; encrypted-media"
          />
        </StyledMixcloudPlayerWidget>
      )}
    </StyledMixcloudPlayer>
  );
};

export default MixcloudPlayer;
