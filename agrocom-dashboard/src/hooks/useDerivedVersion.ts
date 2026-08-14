import { useSyncExternalStore } from 'react';
import { subscribeToDerivedChanges } from '../utils/derivedState';

let version = 0;
const listeners: Set<() => void> = new Set();

// Регистрируем глобальный обработчик 1 раз
let _initialized = false;
function ensureInitialized() {
  if (_initialized) return;
  _initialized = true;
  subscribeToDerivedChanges(() => {
    version++;
    listeners.forEach(l => l());
  });
}

function subscribe(cb: () => void): () => void {
  ensureInitialized();
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot(): number {
  return version;
}

/**
 * Хук, перерендеривающий компонент когда обновляются derived satellite данные.
 * Используется на страницах верхних уровней (region/district/farmer)
 * чтобы они подхватывали новые реальные NDVI без полной перезагрузки.
 */
export function useDerivedVersion(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
