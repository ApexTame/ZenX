import type { IconProps } from '~/assets/Icons/Icons';

export function Badge({ width, height }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width={width} height={height} xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient
          id="badge-broadcaster-g1"
          gradientUnits="userSpaceOnUse"
          x1="4"
          y1="180.5864"
          x2="4"
          y2="200.6666"
          gradientTransform="matrix(1 0 0 1 0 -182)"
        >
          <stop offset="0" stopColor="#FF1CD2" />
          <stop offset="0.99" stopColor="#B20DFF" />
        </linearGradient>
        <linearGradient
          id="badge-broadcaster-g2"
          gradientUnits="userSpaceOnUse"
          x1="8"
          y1="180.5864"
          x2="8"
          y2="200.6666"
          gradientTransform="matrix(1 0 0 1 0 -182)"
        >
          <stop offset="0" stopColor="#FF1CD2" />
          <stop offset="0.99" stopColor="#B20DFF" />
        </linearGradient>
        <linearGradient
          id="badge-broadcaster-g3"
          gradientUnits="userSpaceOnUse"
          x1="2.4"
          y1="180.5864"
          x2="2.4"
          y2="200.6666"
          gradientTransform="matrix(1 0 0 1 0 -182)"
        >
          <stop offset="0" stopColor="#FF1CD2" />
          <stop offset="0.99" stopColor="#B20DFF" />
        </linearGradient>
        <linearGradient
          id="badge-broadcaster-g4"
          gradientUnits="userSpaceOnUse"
          x1="12"
          y1="180.5864"
          x2="12"
          y2="200.6666"
          gradientTransform="matrix(1 0 0 1 0 -182)"
        >
          <stop offset="0" stopColor="#FF1CD2" />
          <stop offset="0.99" stopColor="#B20DFF" />
        </linearGradient>
        <linearGradient
          id="badge-broadcaster-g5"
          gradientUnits="userSpaceOnUse"
          x1="8"
          y1="180.5864"
          x2="8"
          y2="200.6666"
          gradientTransform="matrix(1 0 0 1 0 -182)"
        >
          <stop offset="0" stopColor="#FF1CD2" />
          <stop offset="0.99" stopColor="#B20DFF" />
        </linearGradient>
        <linearGradient
          id="badge-broadcaster-g6"
          gradientUnits="userSpaceOnUse"
          x1="13.6"
          y1="180.5864"
          x2="13.6"
          y2="200.6666"
          gradientTransform="matrix(1 0 0 1 0 -182)"
        >
          <stop offset="0" stopColor="#FF1CD2" />
          <stop offset="0.99" stopColor="#B20DFF" />
        </linearGradient>
      </defs>
      <g>
        <rect x="3.2" y="9.6" fill="url(#badge-broadcaster-g1)" width="1.6" height="1.6" />
        <polygon
          fill="url(#badge-broadcaster-g2)"
          points="6.4,9.6 9.6,9.6 9.6,8 11.2,8 11.2,1.6 9.6,1.6 9.6,0 6.4,0 6.4,1.6 4.8,1.6 4.8,8 6.4,8"
        />
        <rect x="1.6" y="6.4" fill="url(#badge-broadcaster-g3)" width="1.6" height="3.2" />
        <rect x="11.2" y="9.6" fill="url(#badge-broadcaster-g4)" width="1.6" height="1.6" />
        <polygon
          fill="url(#badge-broadcaster-g5)"
          points="4.8,12.8 6.4,12.8 6.4,14.4 4.8,14.4 4.8,16 11.2,16 11.2,14.4 9.6,14.4 9.6,12.8 11.2,12.8 11.2,11.2 4.8,11.2"
        />
        <rect x="12.8" y="6.4" fill="url(#badge-broadcaster-g6)" width="1.6" height="3.2" />
      </g>
    </svg>
  );
}
