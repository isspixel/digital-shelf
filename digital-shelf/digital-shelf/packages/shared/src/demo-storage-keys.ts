// Keys and channel names shared by the Control Center (writer) and the Display Client (reader) in demo mode.
export const DEMO_STATE_KEY = 'digital-shelf:demo:v1';
export const DEMO_CONFIGS_KEY = 'digital-shelf:demo:configs:v1';
export const DEMO_CHANNEL = 'digital-shelf-demo';

export type DemoChannelMessage =
  | { type: 'config-published'; displayId: string; version: number }
  | { type: 'ack'; displayId: string; version: number; appliedAt: string }
  | { type: 'heartbeat'; displayId: string; at: string }
  | { type: 'state-changed' };
