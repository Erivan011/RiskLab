/**
 * useApi - Hook para integração com APIs FastAPI
 * Fornece estados de loading/error/success com cache opcional
 */
import { useEffect, useState } from 'react';

interface UseApiOptions<T> {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
  enabled?: boolean;
  cacheKey?: string;
  staleTime?: number; // ms
  onSuccess?: (data: T) => void;
  onError?: (error: Error) => void;
}

interface UseApiResult<T> {
  data: T | null;
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<T>;
}

export function useApi<T = unknown>(
  options: UseApiOptions<T>
): UseApiResult<T> {
  const {
    url,
    method = 'GET',
    headers = {},
    body,
    enabled = true,
    cacheKey,
    staleTime = 0,
    onSuccess,
    onError,
  } = options;

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<Error | null>(null);
  const [lastFetchTime, setLastFetchTime] = useState<number>(0);

  const fetchData = async (): Promise<T> => {
    // Verificar cache
    if (cacheKey && data && Date.now() - lastFetchTime < staleTime) {
      return data;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json() as T;
      setData(result);
      setLastFetchTime(Date.now());
      onSuccess?.(result);
      return result;
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Unknown error');
      setError(error);
      onError?.(error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (enabled) {
      fetchData().catch(() => {
        // Erro já tratado em setErro
      });
    }
  }, [url, method, enabled, cacheKey, staleTime]);

  return {
    data,
    loading,
    error,
    refetch: fetchData,
  };
}

// Types para FastAPI responses comuns
export interface FastApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  timestamp?: string;
}

export interface PaginatedResponse<T> extends FastApiResponse<T[]> {
  total: number;
  page: number;
  pageSize: number;
}

// Helper para transformar erros em mensagens amigáveis
export function formatApiError(error: Error | null): string {
  if (!error) return 'Erro desconhecido';
  
  if (error.message.includes('401')) return 'Não autorizado - verifique credenciais';
  if (error.message.includes('403')) return 'Acesso negado';
  if (error.message.includes('404')) return 'Recurso não encontrado';
  if (error.message.includes('500')) return 'Erro interno do servidor';
  
  return error.message;
}