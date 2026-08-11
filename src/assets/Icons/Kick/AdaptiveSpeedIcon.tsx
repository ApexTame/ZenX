import type { IconProps } from '~/assets/Icons/Icons';

export default function AdaptiveSpeedIcon({ width = 20, height = 20 }: IconProps): React.JSX.Element {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 32 32"
      xmlns="http://www.w3.org/2000/svg"
      fill="white"
      aria-hidden="true"
    >
      <g clipPath="url(#zenx-adaptive-speed-clip)">
        <path d="M21.9749 14.8772L15.4586 9.44361H12.1905V22.4762H15.4586L21.9749 17.0426V14.8772Z" fill="white" />
        <path
          d="M0 17.4637C0.300752 20.7719 1.60401 23.7794 3.60902 26.1855L6.47619 23.3183C5.17293 21.6541 4.31078 19.6491 4.05013 17.4637H0Z"
          fill="currentColor"
        />
        <path
          d="M14.4561 0C11.1479 0.300752 8.14035 1.60401 5.73434 3.60902L8.6015 6.47619C10.2657 5.17293 12.2707 4.31078 14.4561 4.05013V0Z"
          fill="currentColor"
        />
        <path
          d="M6.47619 8.6015L3.60902 5.73434C1.60401 8.14035 0.300752 11.1479 0 14.4561H4.03008C4.31078 12.2707 5.17293 10.2657 6.45614 8.6015H6.47619Z"
          fill="currentColor"
        />
        <path
          d="M17.4637 0V4.03008C23.3784 4.77193 27.99 9.82456 27.99 15.9599C27.99 22.0952 23.3985 27.1479 17.4637 27.8897V31.9198C25.6241 31.1579 32 24.3008 32 15.9599C32 7.61905 25.6241 0.761905 17.4637 0Z"
          fill="currentColor"
        />
        <path
          d="M5.73434 28.3108C8.14035 30.3158 11.1679 31.619 14.4561 31.9198V27.8897C12.2707 27.609 10.2657 26.7469 8.6015 25.4637L5.73434 28.3308V28.3108Z"
          fill="currentColor"
        />
      </g>
      <defs>
        <clipPath id="zenx-adaptive-speed-clip">
          <rect width="32" height="32" fill="currentColor" />
        </clipPath>
      </defs>
    </svg>
  );
}
