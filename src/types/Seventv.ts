export interface SevenTvUserStyle {
  color?: number | null;
  paint_id?: string | null;
  badge_id?: string | null;
}

export interface SevenTvUserResponse {
  user?: {
    style?: SevenTvUserStyle | null;
  } | null;
}

export interface SevenTvPaintStop {
  at: number;
  color: number;
}

export interface SevenTvPaintShadow {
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
  color: number | null;
  paint: SevenTvPaint | null;
  badge: SevenTvBadge | null;
}
