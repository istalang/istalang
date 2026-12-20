/**
 * Motion under happy-dom (the kit's `when`, the shell's stage and theme toggle): happy-dom can't play
 * a Web Animation, so one `motion` starts never finishes, and cancelling it at cleanup surfaces as an
 * unhandled error. A test file drawing anything that animates calls `instantMotion` first; what it
 * checks is where each animation starts and what stays drawn while it leaves, never its frames.
 */

import { MotionGlobalConfig } from 'motion/react';

/** Every `motion` animation from here on jumps to its end. */
export const instantMotion = () => {
  MotionGlobalConfig.instantAnimations = true;
};
