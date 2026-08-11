interface ViewerCountProps {
  count: number;
}

export function ViewerCount({ count }: ViewerCountProps): React.JSX.Element {
  return (
    <div className="zenx-viewer-count min-h-[1.375rem] flex items-center gap-1 text-sm font-bold">
      <svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" className="size-4">
        <path d="M4 19V28H7V22H16V28H28V19H4Z" />
        <path d="M10.75 17.5C14.4775 17.5 17.5 14.4775 17.5 10.75C17.5 7.0225 14.4775 4 10.75 4C7.0225 4 4 7.0225 4 10.75C4 14.4775 7.0225 17.5 10.75 17.5ZM10.75 7C12.82 7 14.5 8.68 14.5 10.75C14.5 12.82 12.82 14.5 10.75 14.5C8.68 14.5 7 12.82 7 10.75C7 8.68 8.68 7 10.75 7Z" />
        <path d="M23.5 17.5C25.9853 17.5 28 15.4853 28 13C28 10.5147 25.9853 8.5 23.5 8.5C21.0147 8.5 19 10.5147 19 13C19 15.4853 21.0147 17.5 23.5 17.5Z" />
      </svg>
      <span className="text-subtle relative flex items-center gap-x-1">
        <span className="text-primary-base tabular-nums">{Intl.NumberFormat().format(count)}</span> watching
      </span>
    </div>
  );
}
