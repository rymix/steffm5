import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Rotary dial input: mouse, touch and pen (Pointer Events), mouse wheel and
 * keyboard.
 *
 * Angles are in degrees, 0 = pointing up, clockwise positive.
 *
 * Dragging understands two intents:
 * - Straight drags in any direction: up/right increase, down/left decrease.
 * - Circular motion around the knob: the dial follows the pointer's angle.
 *   A drag switches to this mode once its path has curved consistently in the
 *   same direction as it is travelling around the knob, which a straight drag
 *   (horizontal or vertical) does not do.
 *
 * onChange fires continuously while the dial turns. onCommit fires when the
 * user is done: on pointer release, or after a short pause in wheel or
 * keyboard input, so a dial can act only on its final position.
 */
export type DialGestureOptions = {
  /** Current (committed) angle of the dial */
  angle: number;
  minAngle: number;
  maxAngle: number;
  /** Degrees per arrow key press, and per wheel notch */
  step: number;
  /** Wheel moves continuously (volume) rather than one step per notch */
  continuousWheel?: boolean;
  /** Degrees per pixel for straight drags */
  dragSensitivity?: number;
  onChange: (angle: number) => void;
  onCommit?: (angle: number) => void;
};

// Path curvature (degrees) that identifies a circular gesture
const CIRCULAR_TURN_THRESHOLD = 90;
// Minimum movement (px) between samples used to measure path curvature
const CURVATURE_SAMPLE_DISTANCE = 6;
// Pause after wheel/keyboard input before it counts as finished
const IDLE_COMMIT_DELAY = 600;
// Wheel delta that counts as one notch for stepped dials
const WHEEL_NOTCH = 100;

const toDegrees = (radians: number) => (radians * 180) / Math.PI;
// Smallest signed difference between two angles, in (-180, 180]
const angleDelta = (to: number, from: number) =>
  ((((to - from + 180) % 360) + 360) % 360) - 180;

type Gesture = {
  pointerId: number;
  centerX: number;
  centerY: number;
  radius: number;
  angle: number;
  lastX: number;
  lastY: number;
  lastPolar: number;
  sampleX: number;
  sampleY: number;
  lastHeading: number | null;
  turning: number;
  sweep: number;
  circular: boolean;
};

const useDialGesture = <T extends HTMLElement = HTMLDivElement>(
  options: DialGestureOptions,
) => {
  const ref = useRef<T>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Latest options, so the handlers never see stale values
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const gestureRef = useRef<Gesture | null>(null);
  // Uncommitted angle from wheel/keyboard input, awaiting its idle commit
  const pendingAngleRef = useRef<number | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelRemainderRef = useRef(0);

  const clamp = (angle: number) => {
    const { minAngle, maxAngle } = optionsRef.current;
    return Math.max(minAngle, Math.min(maxAngle, angle));
  };

  const commit = useCallback((angle: number) => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = null;
    pendingAngleRef.current = null;
    wheelRemainderRef.current = 0;
    optionsRef.current.onCommit?.(angle);
  }, []);

  // Wheel and keyboard: change now, commit after a pause
  const nudge = useCallback(
    (delta: number) => {
      const base = pendingAngleRef.current ?? optionsRef.current.angle;
      const angle = clamp(base + delta);
      pendingAngleRef.current = angle;
      optionsRef.current.onChange(angle);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => commit(angle), IDLE_COMMIT_DELAY);
    },
    [commit],
  );

  useEffect(
    () => () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    },
    [],
  );

  // React's onWheel is passive, so preventDefault (to stop the page
  // scrolling while turning a dial) needs a native listener
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Normalise line/page deltas to pixels
      const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1;
      const delta = -e.deltaY * unit;
      const { step, continuousWheel } = optionsRef.current;
      if (continuousWheel) {
        nudge((delta / WHEEL_NOTCH) * step);
        return;
      }
      // Stepped: accumulate (trackpads send many small deltas)
      wheelRemainderRef.current += delta;
      const notches = Math.trunc(wheelRemainderRef.current / WHEEL_NOTCH);
      if (notches !== 0) {
        wheelRemainderRef.current -= notches * WHEEL_NOTCH;
        nudge(notches * step);
      }
    };
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [nudge]);

  const onPointerDown = (e: React.PointerEvent<T>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // Stops text selection and the compatibility mouse events
    e.preventDefault();
    e.stopPropagation();
    const element = e.currentTarget;
    element.setPointerCapture(e.pointerId);
    element.focus({ preventScroll: true });

    // The knob is rotated, so its bounding box is larger than the knob itself;
    // the box centre is still the knob centre. Take the radius from the
    // untransformed size, scaled like the (unrotated) parent, which carries
    // any zoom applied to the player.
    const rect = element.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const parent = element.parentElement;
    const scale =
      parent && parent.offsetWidth > 0
        ? parent.getBoundingClientRect().width / parent.offsetWidth
        : 1;
    gestureRef.current = {
      pointerId: e.pointerId,
      centerX,
      centerY,
      radius: (element.offsetWidth / 2) * scale,
      angle: pendingAngleRef.current ?? optionsRef.current.angle,
      lastX: e.clientX,
      lastY: e.clientY,
      lastPolar: toDegrees(
        Math.atan2(e.clientX - centerX, centerY - e.clientY),
      ),
      sampleX: e.clientX,
      sampleY: e.clientY,
      lastHeading: null,
      turning: 0,
      sweep: 0,
      circular: false,
    };
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    setIsDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent<T>) => {
    const g = gestureRef.current;
    if (!g || e.pointerId !== g.pointerId) return;

    const x = e.clientX;
    const y = e.clientY;
    const dx = x - g.lastX;
    const dy = y - g.lastY;
    g.lastX = x;
    g.lastY = y;

    // Position around the knob's centre (0 = up, clockwise positive)
    const distance = Math.hypot(x - g.centerX, y - g.centerY);
    const polar = toDegrees(Math.atan2(x - g.centerX, g.centerY - y));
    const polarStep = angleDelta(polar, g.lastPolar);
    g.lastPolar = polar;
    g.sweep += polarStep;

    // Path curvature: how much the direction of travel has turned
    const sdx = x - g.sampleX;
    const sdy = y - g.sampleY;
    if (Math.hypot(sdx, sdy) >= CURVATURE_SAMPLE_DISTANCE) {
      const heading = toDegrees(Math.atan2(sdy, sdx));
      if (g.lastHeading !== null) {
        g.turning += angleDelta(heading, g.lastHeading);
      }
      g.lastHeading = heading;
      g.sampleX = x;
      g.sampleY = y;
    }

    // Circling the knob: the path curves the same way it travels around it
    if (
      !g.circular &&
      Math.abs(g.turning) >= CIRCULAR_TURN_THRESHOLD &&
      Math.sign(g.turning) === Math.sign(g.sweep) &&
      distance > g.radius * 0.5
    ) {
      g.circular = true;
    }

    let delta: number;
    if (g.circular) {
      // Follow the pointer around the knob (angle is unreliable near centre)
      delta = distance > g.radius * 0.35 ? polarStep : 0;
    } else {
      const sensitivity = optionsRef.current.dragSensitivity ?? 1;
      delta = (dx - dy) * sensitivity;
    }
    if (delta === 0) return;

    const angle = clamp(g.angle + delta);
    if (angle !== g.angle) {
      g.angle = angle;
      optionsRef.current.onChange(angle);
    }
  };

  const endGesture = (e: React.PointerEvent<T>) => {
    const g = gestureRef.current;
    if (!g || e.pointerId !== g.pointerId) return;
    gestureRef.current = null;
    setIsDragging(false);
    commit(g.angle);
  };

  const onKeyDown = (e: React.KeyboardEvent<T>) => {
    const { step, minAngle, maxAngle } = optionsRef.current;
    const current = pendingAngleRef.current ?? optionsRef.current.angle;
    let delta: number;
    switch (e.key) {
      case "ArrowUp":
      case "ArrowRight":
        delta = step;
        break;
      case "ArrowDown":
      case "ArrowLeft":
        delta = -step;
        break;
      case "PageUp":
        delta = step * 3;
        break;
      case "PageDown":
        delta = -step * 3;
        break;
      case "Home":
        delta = minAngle - current;
        break;
      case "End":
        delta = maxAngle - current;
        break;
      case "Enter":
        if (pendingAngleRef.current !== null) {
          e.preventDefault();
          commit(pendingAngleRef.current);
        }
        return;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation(); // don't trigger the player's global shortcuts
    nudge(delta);
  };

  return {
    ref,
    isDragging,
    dialProps: {
      ref,
      tabIndex: 0,
      onPointerDown,
      onPointerMove,
      onPointerUp: endGesture,
      onPointerCancel: endGesture,
      onKeyDown,
      // Keep touches on the dial from reaching the draggable player
      onTouchStart: (e: React.TouchEvent<T>) => e.stopPropagation(),
    },
  };
};

export default useDialGesture;
