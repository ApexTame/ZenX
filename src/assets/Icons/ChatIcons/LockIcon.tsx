/**
 * Font Awesome Free 6.7.2, licensed under CC BY 4.0.
 * Copyright Fonticons, Inc. https://fontawesome.com/license/free
 */
import type { IconProps } from '~/types/icons';

export default function LockIcon(props: IconProps): React.JSX.Element {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" fill="currentColor" {...props}>
      <path d="M144 144v48h160v-48c0-44.2-35.8-80-80-80s-80 35.8-80 80zm-64 48v-48C80 64.5 144.5 0 224 0s144 64.5 144 144v48h16c35.3 0 64 28.7 64 64v192c0 35.3-28.7 64-64 64H64c-35.3 0-64-28.7-64-64V256c0-35.3 28.7-64 64-64h16z" />
    </svg>
  );
}
