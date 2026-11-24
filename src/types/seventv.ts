interface SevenTvPaintStop {
  at: number;
  color: number;
}

interface SevenTvPaintShadow {
  x_offset: number;
  y_offset: number;
  radius: number;
  color: number;
}

export interface SevenTvPaint {
  id: string;
  name: string;
  function: 'LINEAR_GRADIENT' | 'RADIAL_GRADIENT' | 'URL';
  color: number | null;
  angle: number;
  shape: string;
  image_url: string;
  repeat: boolean;
  stops: SevenTvPaintStop[];
  shadows: SevenTvPaintShadow[];
}

export interface SevenTvBadge {
  id: string;
  name: string;
  tooltip: string;
}

export interface SevenTvUserCosmetics {
  paint: SevenTvPaint | null;
  badge: SevenTvBadge | null;
}
