import { useMixcloud } from "contexts/mixcloud";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { getCategoryName } from "utils/themeHelpers";

import MixcloudConnected from "@/components/player/MixcloudConnected";
import PlaybackButtons from "@/components/ui/PlaybackButtons";
import { useCurrentTrack } from "hooks/useCurrentTrack";
import { useDraggableWindow } from "hooks/useDraggableWindow";
import {
  CATEGORY_LABELS,
  CATEGORY_VALUES,
  categoryAngle,
  useCategoryDial,
  useVolumeDial,
  VOLUME_MAX_ANGLE,
} from "hooks/usePlayerDials";
import { useTrackDisplayName } from "hooks/useTrackDisplayName";

import {
  GlobalFonts,
  StyledButton,
  StyledButtonContainer,
  StyledButtonLabel,
  StyledButtonLED,
  StyledButtonRowsWrapper,
  StyledButtonsContainer,
  StyledButtonWrapper,
  StyledControls,
  StyledDialContainer,
  StyledDialLabel,
  StyledDialLabelText,
  StyledDialTick,
  StyledDisplay,
  StyledDisplayProgress,
  StyledDisplayText,
  StyledLogoPlate,
  StyledLogoText,
  StyledMainPanel,
  StyledMainPlayer,
  StyledModeDial,
  StyledModeDialShadow,
  StyledModeDialWrapper,
  StyledResetButton,
  StyledResizeHandle,
  StyledSlats,
  StyledVolumeDial,
  StyledVolumeDialShadow,
  StyledVolumeDialWrapper,
  StyledWoodPanel,
} from "./styles";

import DownloadIcon from "@mui/icons-material/Download";
import RestartAltIcon from "@mui/icons-material/RestartAlt";

// Constants
const DISPLAY_WIDTH = 30; // Larger display
const SCROLL_SPEED = 300;
const MOMENTARY_LED_DURATION = 300; // Duration in ms for momentary button LED flash

// Display component
const DisplayContent = React.memo(() => {
  return (
    <StyledDisplay>
      <StyledDisplayText data-display-text />
      <StyledDisplayProgress data-display-progress />
    </StyledDisplay>
  );
});

DisplayContent.displayName = "DisplayContent";

const MainPlayer: React.FC = () => {
  const { state, actions } = useMixcloud();

  // Dials
  const volumeDial = useVolumeDial();
  const categoryDial = useCategoryDial({ announce: true });

  // Button LED states
  const [shuffleLEDActive, setShuffleLEDActive] = useState<boolean>(false);
  const [randomPressed, setRandomPressed] = useState<boolean>(false);
  const [sharePressed, setSharePressed] = useState<boolean>(false);

  // Draggable window functionality
  const {
    windowRef: playerRef,
    scale: _scale,
    isDragging: _isDraggingPlayer,
    isResizing: _isDraggingResize,
    zIndex,
    handleMouseDown: handlePlayerMouseDown,
    handleTouchStart: handlePlayerTouchStart,
    handleResizeMouseDown,
    handleResizeTouchStart,
    resetWindow: handleResetPosition,
  } = useDraggableWindow({
    width: 640,
    height: 500,
    initialScale: 1.0,
    minScale: 0.5,
    maxScale: 2.0,
    autoCenter: true,
    onReset: () => {
      actions.showTemporaryMessage("*** Player reset ***");
    },
  });

  const previousLayoutRef = useRef<"mobile" | "desktop">("desktop");

  // Display refs
  const displayTextRef = useRef<HTMLDivElement | null>(null);
  const displayProgressRef = useRef<HTMLDivElement | null>(null);
  const scrollPositionRef = useRef(0);
  const animationFrameRef = useRef<number | null>(null);
  const statePositionRef = useRef(state.position);
  const stateDurationRef = useRef(state.duration);

  // Update refs
  useEffect(() => {
    statePositionRef.current = state.position;
    stateDurationRef.current = state.duration;
  }, [state.position, state.duration]);

  // Detect volume mute
  const prevVolumeRef = useRef(state.volume);
  useEffect(() => {
    if (prevVolumeRef.current > 0 && state.volume === 0) {
      actions.showTemporaryMessage("*** Volume muted ***");
    }
    prevVolumeRef.current = state.volume;
  }, [state.volume, actions]);

  // Get current mix and track
  const currentMix = actions.getCurrentMix();
  const currentTrack = useCurrentTrack(
    currentMix?.tracks,
    state.position,
    state.duration,
  );

  // Track name for display
  const trackName = useTrackDisplayName(currentTrack, currentMix?.name);

  const scrollText = useMemo(() => {
    if (state.temporaryMessage) {
      // Format temporary message: uppercase, remove special chars, replace spaces with !
      const formattedMessage = state.temporaryMessage
        .toUpperCase()
        .replace(/'/g, "")
        .replace(/ /g, "!");

      // Add padding to start from right and exit left (DISPLAY_WIDTH = 30)
      const padding = "!".repeat(DISPLAY_WIDTH);
      return padding + formattedMessage + padding;
    }
    return (trackName + "!***!").repeat(3);
  }, [trackName, state.temporaryMessage]);

  // Button handlers

  const handleShuffleClick = () => {
    actions.toggleShuffle();
    setShuffleLEDActive(!shuffleLEDActive);
  };

  const handleRandomClick = () => {
    setRandomPressed(true);
    setTimeout(() => setRandomPressed(false), MOMENTARY_LED_DURATION);
    actions.playRandomFromCurrentList();
  };

  const handleShareClick = () => {
    setSharePressed(true);
    setTimeout(() => setSharePressed(false), MOMENTARY_LED_DURATION);
    actions.shareCurrentMix();
  };

  // Track layout changes for responsive behavior
  useEffect(() => {
    const handleResize = () => {
      const isMobile = window.innerWidth <= 1024;
      const currentLayout = isMobile ? "mobile" : "desktop";

      // Check if layout changed (breakpoint crossed)
      if (currentLayout !== previousLayoutRef.current) {
        previousLayoutRef.current = currentLayout;
      }
    };

    window.addEventListener("resize", handleResize);
    handleResize(); // Check on mount

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  // Reset scroll position when temporary message appears
  useEffect(() => {
    if (state.temporaryMessage) {
      scrollPositionRef.current = 0;
    }
  }, [state.temporaryMessage]);

  // Direct DOM manipulation for display
  useEffect(() => {
    displayTextRef.current = document.querySelector(
      "[data-display-text]",
    ) as HTMLDivElement;
    displayProgressRef.current = document.querySelector(
      "[data-display-progress]",
    ) as HTMLDivElement;

    if (!displayTextRef.current || !displayProgressRef.current) {
      return;
    }

    let lastUpdateTime = 0;

    const updateDisplay = (timestamp: number) => {
      // Use faster scroll speed for temporary messages
      const currentScrollSpeed = state.temporaryMessage ? 150 : SCROLL_SPEED;

      if (timestamp - lastUpdateTime >= currentScrollSpeed) {
        // For temporary messages, wrap at full length (no repeating pattern)
        // For normal messages, wrap at 1/3 (repeating pattern)
        const wrapPoint = state.temporaryMessage
          ? scrollText.length
          : Math.floor(scrollText.length / 3);
        scrollPositionRef.current = (scrollPositionRef.current + 1) % wrapPoint;
        lastUpdateTime = timestamp;
      }

      const visibleText = scrollText.substring(
        scrollPositionRef.current,
        scrollPositionRef.current + DISPLAY_WIDTH,
      );

      const mixProgress =
        stateDurationRef.current > 0
          ? (statePositionRef.current / stateDurationRef.current) * 100
          : 0;

      const progressChars = Math.floor((mixProgress / 100) * DISPLAY_WIDTH);
      const progressBar =
        "=".repeat(progressChars) + "_".repeat(DISPLAY_WIDTH - progressChars);

      if (displayTextRef.current) {
        displayTextRef.current.textContent = visibleText;
      }
      if (displayProgressRef.current) {
        displayProgressRef.current.textContent = progressBar;
      }

      animationFrameRef.current = requestAnimationFrame(updateDisplay);
    };

    animationFrameRef.current = requestAnimationFrame(updateDisplay);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [scrollText, state.temporaryMessage]);

  return (
    <>
      <GlobalFonts />
      <StyledMainPlayer
        ref={playerRef}
        onMouseDown={handlePlayerMouseDown}
        onTouchStart={handlePlayerTouchStart}
        style={{ zIndex }}
      >
        <StyledWoodPanel data-draggable="true">
          <StyledSlats>
            <StyledLogoPlate>
              <StyledLogoText>STEF.FM</StyledLogoText>
            </StyledLogoPlate>
            <MixcloudConnected />
          </StyledSlats>
          <StyledMainPanel>
            <DisplayContent />
          </StyledMainPanel>
          <StyledButtonContainer>
            {currentMix?.fileName ? (
              <StyledResetButton
                as="a"
                href={`https://steffm.blob.core.windows.net/steffm/${currentMix.fileName}`}
                download
                title="Download current mix"
                onClick={(e: React.MouseEvent) => e.stopPropagation()}
              >
                <DownloadIcon style={{ fontSize: "16px" }} />
              </StyledResetButton>
            ) : (
              <StyledResetButton
                as="button"
                disabled
                title="Download not available for this mix"
                style={{ opacity: 0.5, cursor: "not-allowed" }}
              >
                <DownloadIcon style={{ fontSize: "16px" }} />
              </StyledResetButton>
            )}
            <StyledResetButton
              onClick={handleResetPosition}
              title="Reset position and size"
            >
              <RestartAltIcon style={{ fontSize: "16px" }} />
            </StyledResetButton>
          </StyledButtonContainer>
        </StyledWoodPanel>
        <StyledControls>
          <StyledDialContainer>
            <StyledVolumeDialWrapper>
              {Array.from({ length: 11 }).map((_, i) => {
                const angle =
                  -VOLUME_MAX_ANGLE + (i * (VOLUME_MAX_ANGLE * 2)) / 10;
                return <StyledDialTick key={i} $angle={angle} />;
              })}
              <StyledVolumeDialShadow />
              <StyledVolumeDial
                $rotation={volumeDial.rotation}
                {...volumeDial.dialProps}
              />
            </StyledVolumeDialWrapper>
            <StyledDialLabelText>Volume</StyledDialLabelText>
          </StyledDialContainer>

          <StyledDialContainer>
            <StyledModeDialWrapper>
              {CATEGORY_LABELS.map((label, i) => (
                <StyledDialLabel
                  key={label}
                  $angle={categoryAngle(i)}
                  $active={categoryDial.step === i}
                  onClick={() => categoryDial.selectCategory(i)}
                  title={getCategoryName(CATEGORY_VALUES[i])}
                >
                  {label}
                </StyledDialLabel>
              ))}
              <StyledModeDialShadow />
              <StyledModeDial
                $rotation={categoryDial.rotation}
                {...categoryDial.dialProps}
              />
            </StyledModeDialWrapper>
            <StyledDialLabelText>Category</StyledDialLabelText>
          </StyledDialContainer>

          <StyledButtonRowsWrapper>
            <PlaybackButtons showLabels={false} />

            <StyledButtonsContainer>
              <StyledButtonWrapper>
                <StyledButtonLED $active={shuffleLEDActive} />
                <StyledButtonLabel>Shuffle</StyledButtonLabel>
                <StyledButton onClick={handleShuffleClick} />
              </StyledButtonWrapper>

              <StyledButtonWrapper>
                <StyledButtonLED $active={randomPressed} />
                <StyledButtonLabel>Random</StyledButtonLabel>
                <StyledButton onClick={handleRandomClick} />
              </StyledButtonWrapper>

              <StyledButtonWrapper>
                <StyledButtonLED $active={sharePressed} />
                <StyledButtonLabel>Share</StyledButtonLabel>
                <StyledButton onClick={handleShareClick} />
              </StyledButtonWrapper>
            </StyledButtonsContainer>
          </StyledButtonRowsWrapper>
        </StyledControls>
        <StyledResizeHandle
          onMouseDown={handleResizeMouseDown}
          onTouchStart={handleResizeTouchStart}
          title="Resize player"
        />
      </StyledMainPlayer>
    </>
  );
};

export default MainPlayer;
