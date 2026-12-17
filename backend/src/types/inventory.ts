export type StockRiskLevel =
  | 'Healthy'
  | 'Watchlist'
  | 'At Risk'
  | 'Critical'
  | 'Out of Stock';

export type InventoryTransactionType =
  | 'receipt'
  | 'consumption'
  | 'adjustment'
  | 'reservation'
  | 'release'
  | 'shipment_incoming_add'
  | 'shipment_incoming_remove';

export type RecommendationStatus = 'pending' | 'approved' | 'rejected' | 'ordered';

export type ForecastHorizonDays = 7 | 14 | 30;
