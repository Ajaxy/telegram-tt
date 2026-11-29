import type { LovelyChartInstance } from 'lovely-chart';
import { useRef, useUnmountCleanup } from '../../../../lib/teact/teact';

import useLastCallback from '../../../../hooks/useLastCallback';

// Charts observe `<html>` and `window` until destroyed, which keeps them and their detached containers alive
export default function useStatisticsCharts() {
  const chartsRef = useRef<LovelyChartInstance[]>([]);

  const addChart = useLastCallback((chart: LovelyChartInstance) => {
    chartsRef.current.push(chart);
  });

  const destroyCharts = useLastCallback(() => {
    chartsRef.current.forEach((chart) => chart.destroy());
    chartsRef.current = [];
  });

  useUnmountCleanup(destroyCharts);

  return { addChart, destroyCharts };
}
