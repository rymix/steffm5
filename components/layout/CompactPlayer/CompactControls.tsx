import { useMixcloud } from "contexts/mixcloud";
import React, { useState } from "react";
import { getCategoryName } from "utils/themeHelpers";

import {
  CATEGORY_LABELS,
  CATEGORY_VALUES,
  categoryAngle,
  useCategoryDial,
  useVolumeDial,
  VOLUME_MAX_ANGLE,
} from "hooks/usePlayerDials";

import {
  StyledButton,
  StyledButtonIcon,
  StyledButtonLabel,
  StyledButtonsContainer,
  StyledControls,
  StyledControlsPanel,
  StyledDialContainer,
  StyledDialLabel,
  StyledDialLabelText,
  StyledDialTick,
  StyledModeDial,
  StyledModeDialShadow,
  StyledModeDialWrapper,
  StyledVolumeDial,
  StyledVolumeDialShadow,
  StyledVolumeDialWrapper,
} from "./styles";

import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SkipNextIcon from "@mui/icons-material/SkipNext";
import SkipPreviousIcon from "@mui/icons-material/SkipPrevious";

const CompactControls: React.FC = () => {
  const { state, actions } = useMixcloud();

  const volumeDial = useVolumeDial();
  const categoryDial = useCategoryDial();

  // Button press states
  const [prevPressed, setPrevPressed] = useState(false);
  const [nextPressed, setNextPressed] = useState(false);

  const MOMENTARY_LED_DURATION = 300;

  // Button handlers
  const handlePrevClick = () => {
    setPrevPressed(true);
    setTimeout(() => setPrevPressed(false), MOMENTARY_LED_DURATION);
    actions.previous();
  };

  const handleNextClick = () => {
    setNextPressed(true);
    setTimeout(() => setNextPressed(false), MOMENTARY_LED_DURATION);
    actions.next();
  };

  const handleShuffleClick = () => {
    // TODO: Implement shuffle
  };

  const handleRandomClick = () => {
    actions.playRandomFromCurrentList();
  };

  const handleShareClick = () => {
    // TODO: Implement share functionality
  };

  return (
    <StyledControlsPanel>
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

        <StyledButtonsContainer>
          <StyledButton
            $iconOnly
            onClick={handlePrevClick}
            disabled={state.keys.length <= 1}
          >
            <StyledButtonIcon $active={prevPressed} $momentary>
              <SkipPreviousIcon />
            </StyledButtonIcon>
          </StyledButton>

          <StyledButton
            $iconOnly
            onClick={actions.toggle}
            disabled={state.isLoading}
          >
            <StyledButtonIcon $active={state.isPlaying} $isPlaying>
              <PlayArrowIcon />
            </StyledButtonIcon>
            <StyledButtonIcon $active={!state.isPlaying} $isPaused>
              <PauseIcon />
            </StyledButtonIcon>
          </StyledButton>

          <StyledButton
            $iconOnly
            onClick={handleNextClick}
            disabled={state.keys.length <= 1}
          >
            <StyledButtonIcon $active={nextPressed} $momentary>
              <SkipNextIcon />
            </StyledButtonIcon>
          </StyledButton>

          <StyledButton onClick={handleShuffleClick}>
            <StyledButtonLabel>Shuffle</StyledButtonLabel>
          </StyledButton>

          <StyledButton onClick={handleRandomClick}>
            <StyledButtonLabel>Random</StyledButtonLabel>
          </StyledButton>

          <StyledButton onClick={handleShareClick}>
            <StyledButtonLabel>Share</StyledButtonLabel>
          </StyledButton>
        </StyledButtonsContainer>
      </StyledControls>
    </StyledControlsPanel>
  );
};

export default CompactControls;
