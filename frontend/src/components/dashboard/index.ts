/**
 * Dashboard Components Index
 * Modular exports for KPIs, Charts, and Tables
 */
export { 
  KPICard, 
  KPIGrid, 
  ChartsArea, 
  TablesArea
} from './KPIDashboard';

// Export types separately
export type { 
  KPI as KPIType, 
  Chart as ChartType, 
  TableCol as TableColumnType, 
  Row as RowType
} from './KPIDashboard';