/**
 * An icon button's view: a square kit button (`iconButtonClass`) named by its label, which shows
 * as its tooltip. With no press it is a menu's trigger, which react-aria's press responder opens.
 */

import { Button } from 'react-aria-components';
import { uiOf } from '../../kit/ui.ts';
import { TooltipFrame } from '../../overlays/tooltip-frame.tsx';
import { Icon } from '../../values/icon/icon.tsx';
import { iconButtonClass } from '../button/button.tsx';
import { iconButton } from './icon-button.schema.ts';

export const iconButtonUi = uiOf(iconButton, {
  view: ({ icon, label, press, variant, size, disabled }) => (
    <TooltipFrame content={label} focusable={true}>
      <Button
        aria-label={label}
        className={iconButtonClass(variant._type, size._type)}
        isDisabled={disabled}
        {...(press === null ? {} : { onPress: press })}
      >
        <Icon name={icon._type} />
      </Button>
    </TooltipFrame>
  ),
  text: ({ label }) => `<${label}>`,
});
