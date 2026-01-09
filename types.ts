
export type LayerType = 'base' | 'text' | 'image' | 'logo';

export interface Layer {
  id: string;
  type: LayerType;
  content: string; // Base64 image, text string, etc.
  x: number;
  y: number;
  width?: number;
  height?: number;
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  rotation?: number;
  opacity?: number;
  // Nouvelles propriétés pour le logo et les images
  borderRadius?: number;
  bgShape?: 'none' | 'circle' | 'square';
  padding?: number;
  borderWidth?: number;
  borderColor?: string;
}

export interface PosterState {
  layers: Layer[];
  selectedLayerId: string | null;
}
