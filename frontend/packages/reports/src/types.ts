export interface Kpi { value: number | null; previous: number | null; changePercent: number | null }
export type KpiKey = 'revenue' | 'orders' | 'utilizationRate' | 'averageRentalHours' | 'incidents' | 'overdueOrders' | 'cancelledOrders';
export interface OperationsData {
  from: string; to: string; branchIds: string[]; empty: boolean;
  kpis: Record<KpiKey, Kpi>;
  series: { date: string; revenue: number; orders: number; incidents: number }[];
}
export interface ReviewStat { count: number; average: number | null; distribution: { rating: number; count: number }[] }
export interface ReviewsData {
  from: string; to: string; branchIds: string[]; current: ReviewStat; previous: ReviewStat;
  recentComments: { rating: number; comments: { vehicle?: string; staff?: string; overall?: string }; at: string; branchId: string }[];
}
export interface BranchLite { id: string; name: string }
export type PeriodKey = 'today' | '7d' | 'month';
export interface ReportProps {
  branches: BranchLite[];
  filters?: { branchId: string; period: PeriodKey; onBranch: (id: string) => void; onPeriod: (period: PeriodKey) => void };
}
