/**
 * DashboardComponents - Componentes modulares para Dashboard
 * KPIs, Charts area, Tables area com tipografia tabular para números financeiros
 * Pronto para integracao FastAPI
 */
import React from 'react';

// Tipos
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

// Helper function para formatacao de numeros
function formatNumber(num: number, currency?: string): string {
  const useComma = currency === 'BRL' || currency === 'JPY';
  if (useComma) {
    return num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Componente de KPI Card
export function KPICard({ kpi }: { kpi: KPIItem }) {
  const formatValue = () => {
    if (typeof kpi.value === 'string') return kpi.value;
    return formatValue(kpi.value, kpi.currency);
  };

  const getTrendColor = () => {
    switch (kpi.trend) {
      case 'up': return 'rl-badge-success';
      case 'down': return 'rl-badge-danger';
      default: return 'rl-badge-neutral';
    }
  };

  return (
    <div className="rl-kpi rl-card">
      <div className="rl-flex rl-flex-col rl-gap-2">
        <span className="rl-label rl-text-muted">{kpi.label}</span>
        <div className="rl-flex rl-items-baseline rl-gap-2">
          <span className="rl-kpi-value rl-font-mono rl-tabular-nums">
            {kpi.prefix}{formatValue()}{kpi.suffix}
          </span>
          {kpi.trend && (
            <span className={getTrendColor()}>
              {kpi.trend === 'up' ? '↑' : kpi.trend === 'down' ? '↓' : '→'}
            </span>
          )}
        </div>
        {kpi.delta !== undefined && (
          <span className={`rl-kpi-delta rl-kpi-delta-${kpi.delta > 0 ? 'positive' : kpi.delta < 0 ? 'negative' : 'neutral'}`}>
            {kpi.delta > 0 ? '+' : ''}{kpi.delta.toFixed(2)}%
          </span>
        )}
        {kpi.helpText && <span className="rl-caption rl-text-subtle">{kpi.helpText}</span>}
      </div>
    </div>
  );
}

// Componente de KPI Grid
export function KPIGrid({ kpis }: { kpis: KPIItem[]; columns?: number }) {
  const columns = 4;
  return (
    <div className={`rl-grid rl-grid-${columns > 4 ? 4 : columns} rl-gap-lg`}>
      {kpis.map((kpi) => (
        <KPICard key={kpi.id} kpi={kpi} />
      ))}
    </div>
  );
}

// Componente de Charts Area
export function ChartsArea({ charts }: { charts: ChartConfig[]; className?: string }) {
  return (
    <div className={`rl-grid rl-grid-2 rl-gap-lg ${className || ''}`}>
      {charts.map((chart, index) => (
        <div key={index} className="rl-card rl-p-4">
          <h3 className="rl-h3 rl-text-primary rl-mb-4">{chart.title}</h3>
          <div className="rl-flex rl-flex-col rl-gap-4">
            {/* Placeholder para chart - sera implementado com Recharts */}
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

// Componente de Tables Area
export function TablesArea({ 
  columns, 
  rows, 
  title = 'Dados',
  showPagination = true
}: { 
  columns: TableColumn[];
  rows: TableRow[];
  title?: string;
  className?: string;
  showPagination?: boolean;
}) {
  return (
    <div className="rl-card rl-overflow-hidden">
      <div className="rl-flex rl-items-center rl-justify-between rl-p-4 rl-border-b rl-border-default">
        <h3 className="rl-h3 rl-text-primary">{title}</h3>
        <span className="rl-badge rl-badge-neutral">{rows.length} registros</span>
      </div>
      
      <table className="rl-table rl-w-full">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} style={{ textAlign: col.alignment || 'left' }}>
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
                    className={alignment === 'right' ? 'rl-text-right' : ''}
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

function formatCell(value: string | number | boolean | null, type: string) {
  if (value === null || value === undefined) return '-';
  
  switch (type) {
    case 'currency':
      return `R$ ${Number(value).toLocaleString('pt-BR', { minimumFractionDates: 2 })}`;
    case 'number':
      return Number(value).toLocaleString('pt-BR');
    case 'status':
      return typeof value === 'string' ? `<span class="rl-badge rl-badge-info">${value}</span>` : value;
    default:
      return String(value);
  }
}