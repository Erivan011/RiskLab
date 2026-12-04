/**
 * ThemeToggle - Toggle de tema dark/light usando ThemeProvider
 */
import { useTheme } from '../../theme/ThemeProvider';

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  
  return (
    <button
      onClick={toggle}
      className="rl-btn-icon rl-btn-ghost rl-rel"
      aria-label={`Alternar para modo ${theme === 'dark' ? 'claro' : 'escuro'}`}
    >
      {theme === 'dark' ? (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M12 3v1m0 16h.01M12 8a4 4 0 100 8 4 4 0 000-8zm0-4a8 8 0 11-8 8 8.001 8.001 0 018-8z" />
        </svg>
      ) : (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M5 15l7-7 7 7" />
        </svg>
      )}
    </button>
  );
}