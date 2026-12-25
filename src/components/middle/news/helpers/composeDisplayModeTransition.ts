type Box = {
  transform: string;
  width: number;
  height: number;
};

type Rect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type MediaPart = {
  // The picture's visible area within the part, which letterboxing narrows
  picture: Rect;
  corners: number[];
};

type Timing = Pick<EffectTiming, 'duration' | 'delay' | 'easing'>;

type Group = {
  from: Box;
  to: Box;
  timing: Timing;
};

const GROUP_PSEUDO_ELEMENT = /^::view-transition-group\((.+)\)$/;
const SCALED_PART = /^news-(avatar|media-\d+)-/;
const MEDIA_INDEX = /^news-media-(\d+)-(.+)$/;
const SCALED_STEPS = 8;
const THUMBNAIL_FADE_SHARE = 0.35;
const NO_CORNERS = [0, 0, 0, 0];

// Chrome animates group sizes on the main thread, so groups get transform and clip keyframes that the compositor runs
export default function composeDisplayModeTransition(
  transition: ViewTransition,
  scope: HTMLElement,
  oldParts: Record<string, MediaPart>,
  newParts: Record<string, MediaPart>,
) {
  const rules: string[] = [];
  const replacements: Animation[] = [];
  const groups: Record<string, Group> = {};

  const animateGroup = (name: string, frames: Keyframe[], timing: Timing) => {
    replacements.push(scope.animate(frames, {
      ...timing, fill: 'both', pseudoElement: `::view-transition-group(${name})`,
    }));
  };

  // Avatars and media scale the larger box's picture, cropped as `object-fit: cover` crops the smaller one
  const animateScaledGroup = (
    name: string, from: Box, to: Box, timing: Timing, fromPart?: MediaPart, toPart?: MediaPart, isPaired?: boolean,
  ) => {
    const isGrowing = from.width * from.height < to.width * to.height;
    const [small, large] = isGrowing ? [from, to] : [to, from];
    const [smallPart, largePart] = isGrowing ? [fromPart, toPart] : [toPart, fromPart];
    const picture = largePart?.picture || {
      x: 0, y: 0, width: large.width, height: large.height,
    };
    const scale = Math.max(small.width / picture.width, small.height / picture.height);
    const cropLeft = picture.x + (picture.width - small.width / scale) / 2;
    const cropTop = picture.y + (picture.height - small.height / scale) / 2;
    const cropRight = large.width - cropLeft - small.width / scale;
    const cropBottom = large.height - cropTop - small.height / scale;
    const smallCorners = smallPart?.corners || NO_CORNERS;
    const largeCorners = largePart?.corners || NO_CORNERS;
    const smallMatrix = new DOMMatrix(
      `${small.transform} translate(${-cropLeft * scale}px, ${-cropTop * scale}px) scale(${scale})`,
    );
    const largeMatrix = new DOMMatrix(large.transform);

    // The clip is drawn before the scale, so each step rounds by the scale it has then, and the corners change
    // evenly from the thumbnail's to the media's instead of bulging midway
    const frames = Array.from({ length: SCALED_STEPS + 1 }, (_, step): Keyframe => {
      const progress = step / SCALED_STEPS;
      const matrix = interpolateMatrix(smallMatrix, largeMatrix, progress);
      const insets = [cropTop, cropRight, cropBottom, cropLeft].map((inset) => inset * (1 - progress));
      const corners = smallCorners.map((radius, i) => (
        (radius + (largeCorners[i] - radius) * progress) / matrix.a
      ));

      return {
        offset: isGrowing ? progress : 1 - progress,
        transform: matrix.toString(),
        clipPath: `inset(${insets.map((inset) => `${inset}px`).join(' ')} round ${
          corners.map((radius) => `${radius}px`).join(' ')})`,
      };
    });
    animateGroup(name, isGrowing ? frames : frames.reverse(), timing);

    // The larger picture can be a crop, as an album cell is, that lacks what the thumbnail shows, so the thumbnail's
    // own snapshot covers the cropped area at its end and fades into the larger one
    if (isPaired && smallPart) {
      const thumbnailBox = {
        left: `${cropLeft}px`,
        top: `${cropTop}px`,
        width: `${small.width / scale}px`,
        height: `${small.height / scale}px`,
      };
      const shownFrame = { ...thumbnailBox, opacity: 1 };
      const hiddenFrame = { ...thumbnailBox, opacity: 0, offset: THUMBNAIL_FADE_SHARE };
      replacements.push(scope.animate(
        isGrowing
          ? [shownFrame, hiddenFrame, { ...thumbnailBox, opacity: 0 }]
          : [{ ...thumbnailBox, opacity: 0 }, { ...hiddenFrame, offset: 1 - THUMBNAIL_FADE_SHARE }, shownFrame],
        { ...timing, fill: 'both', pseudoElement: `::view-transition-${isGrowing ? 'old' : 'new'}(${name})` },
      ));
      rules.push(`.${scope.classList[0]}::view-transition-${isGrowing ? 'old' : 'new'}(${name}) { z-index: 1; }`);
    }

    const selector = `.${scope.classList[0]}::view-transition-group(${name})`;
    rules.push(`${selector} { width: ${large.width}px; height: ${large.height}px; transform-origin: 0 0; }`);
  };

  scope.getAnimations({ subtree: true }).forEach((animation) => {
    const effect = animation.effect as KeyframeEffect | null;
    const name = effect?.pseudoElement?.match(GROUP_PSEUDO_ELEMENT)?.[1];
    if (!effect || !name) return;

    const keyframes = effect.getKeyframes();
    const from = toBox(keyframes[0]);
    const to = toBox(keyframes[keyframes.length - 1]);
    if (!from || !to) return;

    // CSS animations carry their timing function on keyframes
    const { duration, delay } = effect.getTiming();
    const timing = { duration, delay, easing: keyframes[0].easing };
    groups[name] = { from, to, timing };

    // Chrome keeps the end state of its own group animation, so a separate one replaces it
    animation.cancel();

    // Text, rows and lines keep the natural size of their images, so only their position travels
    if (!SCALED_PART.test(name)) {
      animateGroup(name, [{ transform: from.transform || 'none' }, { transform: to.transform || 'none' }], timing);
      return;
    }

    animateScaledGroup(name, from, to, timing, oldParts[name], newParts[name], true);
  });

  // Album items past the thumbnails exist in one mode only, so they gather into the last thumbnail's slot and fade
  Object.keys({ ...oldParts, ...newParts }).forEach((name) => {
    const [, index, id] = name.match(MEDIA_INDEX) || [];
    if (!index || groups[name]) return;

    let slotName: string | undefined;
    for (let slotIndex = Number(index) - 1; slotIndex > 0 && !slotName; slotIndex--) {
      if (groups[`news-media-${slotIndex}-${id}`]) slotName = `news-media-${slotIndex}-${id}`;
    }
    const { transform, width, height } = getComputedStyle(scope, `::view-transition-group(${name})`);
    const box = toBox({ transform, width, height });
    const isLeaving = Boolean(oldParts[name]);
    const pseudoElement = `::view-transition-${isLeaving ? 'old' : 'new'}(${name})`;

    if (!slotName) {
      const sharedTiming = Object.values(groups)[0]?.timing;
      if (sharedTiming) {
        replacements.push(scope.animate({ opacity: isLeaving ? [1, 0] : [0, 1] }, {
          ...sharedTiming, fill: 'both', pseudoElement,
        }));
      }
      return;
    }
    if (!box) return;

    const { from: slotFrom, to: slotTo, timing } = groups[slotName];
    if (isLeaving) {
      animateScaledGroup(name, box, slotTo, timing, oldParts[name], newParts[slotName]);
    } else {
      animateScaledGroup(name, slotFrom, box, timing, oldParts[slotName], newParts[name]);
    }

    replacements.push(scope.animate({ opacity: isLeaving ? [1, 0] : [0, 1] }, {
      ...timing, fill: 'both', pseudoElement,
    }));
  });

  const style = document.createElement('style');
  style.textContent = rules.join('\n');
  document.head.appendChild(style);

  // The transition's first frame paints every snapshot, so a clock started before it skips the start of the motion
  const animations = scope.getAnimations({ subtree: true }).filter((animation) => (
    (animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition')
  ));
  animations.forEach((animation) => animation.pause());
  requestAnimationFrame(() => {
    requestAnimationFrame(() => animations.forEach((animation) => {
      // A transition skipped meanwhile has cancelled them, and `play` would restart them
      if (animation.playState === 'paused') animation.play();
    }));
  });

  // Filled animations outlive the transition and would apply to the next one's pseudo-elements of the same name
  void transition.finished.finally(() => {
    style.remove();
    replacements.forEach((animation) => animation.cancel());
  });
}

// Snapshots leave out the rounding of a thumbnail, its own or its grid's, and show a letterboxed picture with its bands
export function measureMediaParts(posts: Element[]) {
  const partsByName: Record<string, MediaPart> = {};

  posts.forEach((post) => {
    // Placeholders only approximate the picture's proportions, so the full media is measured first
    const pictures = [
      ...post.querySelectorAll('.full-media'),
      ...post.querySelectorAll('img:not(.blurred-bg), canvas:not(.blurred-bg)'),
    ];
    pictures.forEach((picture) => {
      let part = picture.parentElement;
      let name = '';
      while (part && part !== post) {
        name = getComputedStyle(part).viewTransitionName;
        if (MEDIA_INDEX.test(name)) break;
        part = part.parentElement;
      }
      if (!part || part === post || partsByName[name]) return;

      const rect = part.getBoundingClientRect();
      const pictureRect = getPictureRect(picture as HTMLImageElement | HTMLVideoElement | HTMLCanvasElement);
      const left = Math.max(pictureRect.x, rect.left);
      const top = Math.max(pictureRect.y, rect.top);
      const right = Math.min(pictureRect.x + pictureRect.width, rect.right);
      const bottom = Math.min(pictureRect.y + pictureRect.height, rect.bottom);

      const grid = part.parentElement!;
      const gridRect = grid.getBoundingClientRect();
      const gridCorners = getCorners(grid);
      const isTop = rect.top - gridRect.top < 1;
      const isRight = gridRect.right - rect.right < 1;
      const isBottom = gridRect.bottom - rect.bottom < 1;
      const isLeft = rect.left - gridRect.left < 1;
      const touchesGridCorner = [isTop && isLeft, isTop && isRight, isBottom && isRight, isBottom && isLeft];

      partsByName[name] = {
        picture: {
          x: left - rect.left, y: top - rect.top, width: right - left, height: bottom - top,
        },
        corners: getCorners(part).map((radius, i) => Math.max(radius, touchesGridCorner[i] ? gridCorners[i] : 0)),
      };
    });
  });

  return partsByName;
}

function getPictureRect(media: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement): Rect {
  const rect = media.getBoundingClientRect();
  const { objectFit } = getComputedStyle(media);
  const naturalWidth = media instanceof HTMLImageElement ? media.naturalWidth
    : media instanceof HTMLVideoElement ? media.videoWidth : media.width;
  const naturalHeight = media instanceof HTMLImageElement ? media.naturalHeight
    : media instanceof HTMLVideoElement ? media.videoHeight : media.height;
  if (!naturalWidth || !naturalHeight || (objectFit !== 'contain' && objectFit !== 'cover')) return rect;

  const fit = objectFit === 'contain' ? Math.min : Math.max;
  const scale = fit(rect.width / naturalWidth, rect.height / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  return {
    x: rect.left + (rect.width - width) / 2, y: rect.top + (rect.height - height) / 2, width, height,
  };
}

function getCorners(element: Element) {
  const style = getComputedStyle(element);
  return [
    style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius,
  ].map((radius) => parseFloat(radius) || 0);
}

// Takes a group's keyframe, or the computed style of a group that exists in one state only
function toBox(keyframe?: Record<string, string | number | null | undefined>): Box | undefined {
  const width = parseFloat(String(keyframe?.width));
  const height = parseFloat(String(keyframe?.height));
  if (!width || !height) return undefined;

  return {
    transform: keyframe!.transform && keyframe!.transform !== 'none' ? String(keyframe!.transform) : '',
    width,
    height,
  };
}

// Groups only move and scale, so their matrices interpolate component-wise, as Chrome interpolates them
function interpolateMatrix(from: DOMMatrix, to: DOMMatrix, progress: number) {
  const mix = (a: number, b: number) => a + (b - a) * progress;
  return new DOMMatrix([
    mix(from.a, to.a), mix(from.b, to.b), mix(from.c, to.c), mix(from.d, to.d), mix(from.e, to.e), mix(from.f, to.f),
  ]);
}
