import type { IconProps } from '~/types/icons';

export function KickStaffBadge({ width, height }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" width={width} height={height}>
      <path
        d="M17.88 1C18.5 1 19 1.5 19 2.13v15.75c0 .62-.5 1.12-1.12 1.12H2.13C1.5 19 1 18.5 1 17.88V2.13C1 1.5 1.5 1 2.13 1zM4.38 3.67v12.66H8.6v-2.81H10v1.4h1.4v1.4h4.22v-4.21h-1.4v-1.4h-1.41V9.3h1.41V7.9h1.4V3.66H11.4v1.4H10v1.41H8.6v-2.8z"
        fill="url(#zenx-kick-staff-gradient)"
        fillRule="evenodd"
        clipRule="evenodd"
      />
      <defs>
        <linearGradient
          id="zenx-kick-staff-gradient"
          x1="6.06"
          x2="12.3"
          y1="20.24"
          y2="-.28"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#1eff00" />
          <stop offset=".99" stopColor="#00ff8c" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export { KickStaffBadge as Badge };
