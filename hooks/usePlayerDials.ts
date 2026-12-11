import { useMixcloud } from "contexts/mixcloud";
import { useCallback, useRef, useState } from "react";
import { getCategoryName } from "utils/themeHelpers";

import useDialGesture from "hooks/useDialGesture";

/** Volume dial: ±150° from vertical */
export const VOLUME_MAX_ANGLE = 150;
/** Category dial: ±115° from vertical, one detent per category */
export const CATEGORY_MAX_ANGLE = 115;
export const CATEGORY_LABELS = ["All", "Adv", "Shoes", "Cock", "Spec", "Fav"];
export const CATEGORY_VALUES = [
  "",
  "aidm",
  "mpos",
  "cocksoup",
  "special",
  "fav",
];
export const CATEGORY_STEP_ANGLE =
  (CATEGORY_MAX_ANGLE * 2) / (CATEGORY_VALUES.length - 1);

export const categoryAngle = (step: number) =>
  -CATEGORY_MAX_ANGLE + step * CATEGORY_STEP_ANGLE;

const categoryStepForAngle = (angle: number) =>
  Math.max(
    0,
    Math.min(
      CATEGORY_VALUES.length - 1,
      Math.round((angle + CATEGORY_MAX_ANGLE) / CATEGORY_STEP_ANGLE),
    ),
  );

/** Volume follows the dial live. */
export const useVolumeDial = () => {
  const { state, actions } = useMixcloud();
  const rotation = (state.volume * 2 - 1) * VOLUME_MAX_ANGLE;

  const dial = useDialGesture({
    angle: rotation,
    minAngle: -VOLUME_MAX_ANGLE,
    maxAngle: VOLUME_MAX_ANGLE,
    step: VOLUME_MAX_ANGLE / 10, // 5% per key press / wheel notch
    continuousWheel: true,
    onChange: (angle) => actions.setVolume((angle / VOLUME_MAX_ANGLE + 1) / 2),
  });

  return {
    rotation,
    dialProps: {
      ...dial.dialProps,
      role: "slider",
      "aria-label": "Volume",
      "aria-valuemin": 0,
      "aria-valuemax": 100,
      "aria-valuenow": Math.round(state.volume * 100),
      "aria-valuetext": `${Math.round(state.volume * 100)}%`,
    },
  };
};

/**
 * Category dial. While it turns, it clicks between detents and shows which
 * category it points at, but the category is only applied when the user
 * releases it (or pauses wheel/keyboard input), so it can be turned past
 * intermediate categories without loading each one.
 */
export const useCategoryDial = ({ announce = false } = {}) => {
  const { state, actions } = useMixcloud();
  const committedStep = Math.max(
    0,
    CATEGORY_VALUES.indexOf(state.filters.category || ""),
  );
  // Where the dial points while it is being turned, before release
  const [previewStep, setPreviewStep] = useState<number | null>(null);
  const lastPreviewRef = useRef<number | null>(null);

  const selectCategory = useCallback(
    (step: number) => {
      const category = CATEGORY_VALUES[step];
      if (category === (state.filters.category || "")) return;
      actions.updateFilter("category", category);
      const cleanFilters = Object.fromEntries(
        Object.entries({ ...state.filters, category }).filter(
          ([_, value]) => value?.trim() !== "",
        ),
      );
      actions.applyFilters(cleanFilters);
      if (announce) {
        actions.showTemporaryMessage(
          `*** Category: ${getCategoryName(category)} ***`,
        );
      }
    },
    [state.filters, actions, announce],
  );

  const dial = useDialGesture({
    angle: categoryAngle(committedStep),
    minAngle: -CATEGORY_MAX_ANGLE,
    maxAngle: CATEGORY_MAX_ANGLE,
    step: CATEGORY_STEP_ANGLE,
    // Detents are far apart; a little more travel per detent feels steadier
    dragSensitivity: 0.8,
    onChange: (angle) => {
      const step = categoryStepForAngle(angle);
      if (step !== lastPreviewRef.current) {
        lastPreviewRef.current = step;
        setPreviewStep(step);
        // A small "click" as each detent passes, where supported
        navigator.vibrate?.(8);
      }
    },
    onCommit: (angle) => {
      lastPreviewRef.current = null;
      setPreviewStep(null);
      selectCategory(categoryStepForAngle(angle));
    },
  });

  const shownStep = previewStep ?? committedStep;

  return {
    /** The category position shown: the pending one while turning */
    step: shownStep,
    rotation: categoryAngle(shownStep),
    isPending: previewStep !== null && previewStep !== committedStep,
    /** Jump straight to a category (e.g. by tapping its label) */
    selectCategory,
    dialProps: {
      ...dial.dialProps,
      role: "slider",
      "aria-label": "Category",
      "aria-valuemin": 0,
      "aria-valuemax": CATEGORY_VALUES.length - 1,
      "aria-valuenow": shownStep,
      "aria-valuetext": getCategoryName(CATEGORY_VALUES[shownStep]),
    },
  };
};
