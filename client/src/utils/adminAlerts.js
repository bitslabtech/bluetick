// Which admin notifications belong in the red error bell (and the "Errors" tab of System Alerts):
// server/client crashes, plus App Health incidents (a check going down / needing attention, and its recovery).
export const isHealthAlert = (n) => n?.type === 'SYSTEM_ALERT' && n?.data?.source === 'health';
export const isErrorAlert = (n) => n?.type === 'SYSTEM_ERROR' || isHealthAlert(n);
