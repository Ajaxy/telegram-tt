import { useState } from '../../../../lib/teact/teact';

import { wasWidgetRunningOnHang } from '../../../../util/widgetRunMarkers';

import useLastCallback from '../../../../hooks/useLastCallback';

// Widgets the user started by hand in this session: they start on their own when they come back on screen
const startedWidgets = new Set<string>();

// A widget waits for the user's press when the setting asks for one, or when the page stopped while it was running
export default function useWidgetStartGate(key: string, shouldRequireClick?: boolean) {
  const [isStartedByUser, setIsStartedByUser] = useState(() => startedWidgets.has(key));
  const [wasRunningOnHang] = useState(() => wasWidgetRunningOnHang(key));
  // Pressed here: the button stays, loading, until the widget takes the placeholder's place
  const [isStarting, setIsStarting] = useState(false);

  const start = useLastCallback(() => {
    startedWidgets.add(key);
    setIsStartedByUser(true);
    setIsStarting(true);
  });

  return {
    isAwaitingStart: !isStartedByUser && (wasRunningOnHang || Boolean(shouldRequireClick)),
    wasRunningOnHang,
    isStarting,
    start,
  };
}
