const paths = {
  compass: 'M12 2 21 21 12 16 3 21 12 2Zm0 6v8',
  dashboard: 'M3 3h7v7H3zM14 3h7v11h-7zM3 14h7v7H3zM14 18h7v3h-7z',
  tasks: 'm3 6 2 2 4-4M12 6h9M3 13h6M12 13h9M3 20h6M12 20h9',
  projects: 'M3 7V5a2 2 0 0 1 2-2h5l3 4h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z',
  chart: 'M3 3v18h18M7 16v-4M12 16V7M17 16V4',
  calendar:
    'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM7 14h2M12 14h2M7 18h2',
  settings: 'M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  play: 'm9 5 11 7-11 7V5Z',
  pause: 'M8 5v14M16 5v14',
  clock: 'M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  check: 'm5 12 4 4L19 6',
  close: 'm6 6 12 12M6 18 18 6',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  bolt: 'm13 2-9 12h7l-1 8 10-13h-7l1-7Z',
  offline:
    'm3 3 18 18M2 8a16 16 0 0 1 3-2M8 4a16 16 0 0 1 14 4M5 12a10 10 0 0 1 4-2m5 0a10 10 0 0 1 5 2M8 16a6 6 0 0 1 8 0M12 20h.01',
  inbox: 'M4 4h16l2 11v5H2v-5L4 4ZM2 15h6l2 3h4l2-3h6',
  leaf: 'M20 3C9 2 3 7 5 14s15 8 15-11ZM4 21 16 8',
  chevron: 'm9 5 7 7-7 7',
  edit: 'm15 4 5 5M4 20l5-1L21 7l-4-4L5 15l-1 5Z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  flag: 'M5 22V3c5-4 9 4 14 0v10c-5 4-9-4-14 0',
} as const
export type IconName = keyof typeof paths
export function Icon({
  name,
  size = 20,
  className = '',
  animate,
}: {
  name: IconName
  size?: number
  className?: string
  animate?: 'draw' | 'pop' | 'pulse'
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={[className, animate ? `icon-${animate}` : ''].filter(Boolean).join(' ')}
    >
      <path d={paths[name]} />
    </svg>
  )
}
