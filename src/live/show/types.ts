export interface ShowFeatures {
  isEnabled(id: string): boolean;
  getParam<T>(id: string, key: string): T;
}

export type ShowPhase = 'intro' | 'live' | 'recap';
