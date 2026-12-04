/**
 * KPIDashboard - Componentes de dashboard modularizados
 * KPIs, Charts area e Tables area com tipografia tabular para números financeiros
 */
import { ReactNode } from 'react';
import { cn } from '../../utils/cn';

// Tipo genérico para KPI
export interface KPIItem {
  id: string;
  label: string;
  value: number | string;
  delta?: number;
  trend?: 'up' | 'down' | 'neutral';
  prefix?: string;
  suffix?: string;
  currency?: 'USD' | 'EUR' | 'BRL' | 'GBP' | 'JPY';
  helpText?: string;
}

// Componente de KPI Card reutilizável
interface KPICardProps {
  kpi: KPIItem;
  className?: string;
}

export function KPICard({ kpi, className }: KPICardProps) {
  const formatValue = () => {
    if (typeof kpi.value === 'string') return kpi.value;
    
    const num = kpi.value;
    const useComma = kpi.currency === 'BRL' || kpi.currency === 'JPY';
    
    if (useComma) {
      return num.toLocaleString('pt-BR', { 
        minimumFractionDigits: 2, 
        maximumFractionDigits: 2 
      });
    }
    return num.toLocaleString('en-US', { 
      minimumFractionDigits: 2, 
      maximumFractionDigits: 2 
    });
  };

  const getTrendColor = () => {
    switch (kpi.trend) {
      case 'up': return 'rl-badge-success';
      case 'down': return 'rl-badge-danger';
      default: return 'rl-badge-neutral';
    }
  };

  return (
    <div className={cn('rl-kpi rl-card', className)}>
      <div className="rl-flex rl-flex-col rl-gap-2">
        <span className="rl-label rl-text-muted">{kpi.label}</span>
        <div className="rl-flex rl-items-baseline rl-gap-2">
          <span className="rl-kpi-value rl-font-mono rl-tabular-nums">
            {kpi.prefix}{formatValue()}{kpi.suffix}
          </span>
          {kpi.trend && (
            <span className={cn('rl-badge', getTrendColor())}>
              {kpi.trend === 'up' ? '↑' : kpi.trend === 'down' ? '↓' : '→'}
            </span>
          )}
        </div>
        {kpi.delta !== undefined && (
          <span className={cn('rl-kpi-delta', 
            kpi.delta > 0 ? 'rl-kpi-delta-positive' : 
            kpi.delta < 0 ? 'rl-kpi-delta-negative' : 'rl-kpi-delta-neutral'
          )}>
            {kpi.delta > 0 ? '+' : ''}{kpi.delta.toFixed(2)}%
          </span>
        )}
        {kpi.helpText && (
          <span className="rl-caption rl-text-subtle">{kpi.helpText}</span>
        )}
      </div>
    </div>
  );
}

// Componente de KPI Grid
interface KPIGridProps {
  kpis: KPIItem[];
  columns?: number;
  className?: string;
}

export function KPIGrid({ kpis, columns = 4, className }: KPIGridProps) {
  return (
    <div 
      className={cn('rl-grid', `rl-grid-${columns > 4 ? 4 : columns}`, className)}
      style={{ gap: 'var(--rl-space-8)' }}
    >
      {kpis.map((kpi) => (
        <KPICard key={kpi.id} kpi={kpi} />
      ))}
    </div>
  );
}

// Interface para Charts
export interface ChartDataItem {
  name: string;
  value: number;
  color?: string;
}

export interface ChartConfig {
  title: string;
  data: ChartDataItem[];
  type: 'bar' | 'line' | 'area' | 'pie';
  showLegend?: boolean;
  yAxisLabel?: string;
}

// Componente de Charts Area
interface ChartsAreaProps {
  charts: ChartConfig[];
  className?: string;
}

export function ChartsArea({ charts, className }: ChartsAreaProps) {
  return (
    <div className={cn('rl-grid rl-grid-2 rl-gap-lg', className)}>
      {charts.map((chart, index) => (
        <div key={index} className="rl-card rl-p-4">
          <h3 className="rl-h3 rl-text-primary rl-mb-4">{chart.title}</h3>
          <div className="rl-flex rl-flex-col rl-gap-4">
            {/* Placeholder para chart - será implementado com Recharts */}
            <div 
              className="rl-w-full rl-h-64 rl-bg-panel rl-rounded-md rl-flex rl-items-center rl-justify-center"
              style={{ background: 'var(--rl-bg-elevated)' }}
            >
              <span className="rl-text-muted rl-caption">
                Chart: {chart.type} - {chart.data.length} dados
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// Interface para Tables
export interface TableColumn {
  key: string;
  label: string;
  alignment?: 'left' | 'center' | 'right';
  type?: 'text' | 'number' | 'currency' | 'date' | 'status';
  sortable?: boolean;
}

export interface TableRow {
  [key: string]: string | number | boolean | null;
}

// Componente de Tables Area
interface TablesAreaProps {
  columns: TableColumn[];
  rows: TableRow[];
  title?: string;
  className?: string;
  showPagination?: boolean;
}

export function TablesArea({ 
  columns, 
  rows, 
  title = 'Dados', 
  className,
  showPagination = true
}: TablesAreaProps) {
  return (
    <div className={cn('rl-card rl-overflow-hidden', className)}>
      <div className="rl-flex rl-items-center rl-justify-between rl-p-4 rl-border-b rl-border-default">
        <h3 className="rl-h3 rl-text-primary">{title}</h3>
        <span className="rl-badge rl-badge-neutral">{rows.length} registros</span>
      </div>
      
      <table className="rl-table rl-w-full">
        <thead>
          <tr>
            {columns.map((col) => (
              <th 
                key={col.key}
                style={{ 
                  textAlign: col.alignment || 'left',
                  cursor: col.sortable ? 'pointer' : 'default'
                }}
              >
                <div className="rl-flex rl-items-center rl-gap-2">
                  {col.label}
                  {col.sortable && (
                    <svg className="w-3 h-3 rl-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M6 15l6 6 6-6M6 9l6 6 6-6" />
                    </svg>
                  )}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {columns.map((col) => {
                const value = row[col.key];
                const alignment = col.alignment || 'left';
                const type = col.type || 'text';
                
                return (
                  <td 
                    key={`${rowIndex}-${col.key}`}
                    className={cn(
                      alignment === 'right' ? 'rl-text-right' : '',
                      type === 'currency' && 'rl-table-currency'
                    )}
                  >
                    {formatCell(value, type)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      
      {showPagination && (
        <div className="rl-flex rl-items-center rl-justify-between rl-p-4 rl-border-t rl-border-default">
          <div className="rl-flex rl-items-center rl-gap-2 rl-text-sm rl-text-muted">
            <span>Página 1 de 1</span>
          </div>
          <div className="rl-flex rl-gap-2">
            <button className="rl-btn rl-btn-sm rl-btn-ghost" disabled>
              ←
            </button>
            <button className="rl-btn rl-btn-sm rl-btn-primary">
              →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Função de formatação de células
function formatCell(value: string | number | boolean | null, type: string) {
  if (value === null || value === undefined) return '-';
  
  switch (type) {
    case 'currency':
      return `R$ ${Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
    case 'number':
      return Number(value).toLocaleString('pt-BR');
    case 'status':
      return typeof value === 'string' ? `<span class="rl-badge rl-badge-info">${value}</span>` : value;
    default:
      return String(value);
  }
}

// Exportar tipos para uso em outros arquivos
export type { KPIItem as KPI, ChartConfig as Chart, TableColumn as TableCol, TableRow as Row };