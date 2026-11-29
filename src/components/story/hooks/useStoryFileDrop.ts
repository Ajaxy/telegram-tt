import { getIsStoryDragAcceptable, startStoryPosting } from '../../../util/storyPosting';

import useFlag from '../../../hooks/useFlag';
import useLastCallback from '../../../hooks/useLastCallback';

export default function useStoryFileDrop(peerId: string) {
  const [isDragOver, markDragOver, unmarkDragOver] = useFlag();

  const handleDragOver = useLastCallback((e: React.DragEvent) => {
    if (!getIsStoryDragAcceptable(e.dataTransfer)) return;

    e.preventDefault();
    markDragOver();
  });

  const handleDragLeave = useLastCallback((e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;

    unmarkDragOver();
  });

  const handleDrop = useLastCallback((e: React.DragEvent) => {
    e.preventDefault();
    unmarkDragOver();
    if (!getIsStoryDragAcceptable(e.dataTransfer)) return;

    startStoryPosting(peerId, e.dataTransfer.files[0]);
  });

  return {
    isDragOver, handleDragOver, handleDragLeave, handleDrop,
  };
}
