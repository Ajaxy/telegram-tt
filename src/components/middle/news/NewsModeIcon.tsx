import { memo, useRef } from '../../../lib/teact/teact';

import { ANIMATION_LEVEL_MIN } from '../../../config';
import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import { selectAnimationLevel } from '../../../global/selectors/sharedState';
import { animateNumber, timingFunctions } from '../../../util/animation';

import useSelector from '../../../hooks/data/useSelector';
import useLayoutEffectWithPrevDeps from '../../../hooks/useLayoutEffectWithPrevDeps';

import styles from './NewsModeIcon.module.scss';

type OwnProps = {
  isCollapse?: boolean;
};

type Point = [number, number];
type Arrow = { outer: Point; inner: Point; arms: [Point, Point] };

const ARROWS: Arrow[] = [
  { outer: [4.75, 19.25], inner: [10.25, 13.75], arms: [[10.25, 19.25], [4.75, 13.75]] },
  { outer: [19.25, 4.75], inner: [13.75, 10.25], arms: [[13.75, 4.75], [19.25, 10.25]] },
];
const MORPH_DURATION = 250;

const NewsModeIcon = ({ isCollapse }: OwnProps) => {
  const ref = useRef<SVGSVGElement>();
  const animationLevel = useSelector(selectAnimationLevel);
  const progressRef = useRef(isCollapse ? 1 : 0);
  const cancelRef = useRef<NoneToVoidFunction>();

  useLayoutEffectWithPrevDeps(([prevIsCollapse]) => {
    const to = isCollapse ? 1 : 0;
    if (prevIsCollapse === undefined || prevIsCollapse === isCollapse) return;

    cancelRef.current?.();
    const paths = Array.from(ref.current!.querySelectorAll('path'));
    const from = progressRef.current;
    if (animationLevel === ANIMATION_LEVEL_MIN) {
      progressRef.current = to;
      return;
    }

    // The new glyph is already rendered, so the morph starts from the old one in the same frame
    drawArrows(paths, from);
    cancelRef.current = animateNumber({
      from,
      to,
      duration: MORPH_DURATION,
      timing: timingFunctions.easeInOutCubic,
      onUpdate: (progress) => {
        progressRef.current = progress;
        requestMutation(() => drawArrows(paths, progress));
      },
    });
  }, [isCollapse, animationLevel]);

  return (
    <svg ref={ref} className={styles.root} viewBox="0 0 24 24" aria-hidden="true">
      <g fill="none" stroke="currentColor" stroke-width="1.66" stroke-linecap="round" stroke-linejoin="round">
        {ARROWS.map((arrow) => (
          <path key={arrow.outer.join()} d={buildArrowPath(arrow, isCollapse ? 1 : 0)} />
        ))}
      </g>
    </svg>
  );
};

function drawArrows(paths: SVGPathElement[], progress: number) {
  paths.forEach((path, index) => path.setAttribute('d', buildArrowPath(ARROWS[index], progress)));
}

function buildArrowPath({ outer, inner, arms }: Arrow, progress: number) {
  const head = [0, 1].map((axis) => outer[axis] + (inner[axis] - outer[axis]) * progress);
  const [first, second] = arms;
  return `M${first.join(' ')}L${head.join(' ')}L${second.join(' ')}M${outer.join(' ')}L${inner.join(' ')}`;
}

export default memo(NewsModeIcon);
