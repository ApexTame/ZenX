export type YouTubePreviewKind = 'video' | 'playlist';

export interface YouTubePreviewTarget {
  id: string;
  kind: YouTubePreviewKind;
  canonicalUrl: string;
}

export interface YouTubePreview {
  id: string;
  kind: YouTubePreviewKind;
  title: string;
  author: string;
  thumbnailUrl: string;
}
