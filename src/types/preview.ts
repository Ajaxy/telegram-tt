import type { ApiMessageEntity } from '../api/types';
import type { IconName } from './icons';

export const PREVIEW_ICON_ENTITY_TYPE = 'PreviewIcon';

// An icon over a placeholder character, used only by message previews and never sent to the server
export type PreviewIconEntity = {
  type: typeof PREVIEW_ICON_ENTITY_TYPE;
  offset: number;
  length: number;
  icon: IconName;
  alt: string;
};

export type PreviewEntity = ApiMessageEntity | PreviewIconEntity;

export type PreviewFormattedText = {
  text: string;
  entities?: PreviewEntity[];
};
