// === Sentinel Hub Processing Units (PU) Tracker ===
// Отслеживает потраченные и сэкономленные кредиты за сессию.
// Sentinel Hub стоимость:
//   - Process API: 1 PU за 512x512 PNG (NDVI, NDMI, EVI, TrueColor)
//   - Statistical API: ~0.33 PU за маленький полигон (~10 га)
//   - Catalog API: БЕСПЛАТНО (только метаданные)
//   - OAuth token: БЕСПЛАТНО

export type PuOpType = 'process_image' | 'statistics' | 'catalog' | 'token';

export interface PuEvent {
  type: PuOpType;
  cost: number;       // фактически потрачено PU
  saved?: number;     // сэкономлено благодаря кэшу
  description: string;
  timestamp: number;
}

const PU_COSTS: Record<PuOpType, number> = {
  process_image: 1,    // 512x512 PNG
  statistics: 0.33,    // полигон ~10 га
  catalog: 0,          // бесплатно
  token: 0,            // бесплатно
};

class PuTracker {
  private events: PuEvent[] = [];
  private listeners: Set<() => void> = new Set();
  
  spent(type: PuOpType, description: string): void {
    const cost = PU_COSTS[type];
    this.events.push({ type, cost, description, timestamp: Date.now() });
    this.notify();
    if (cost > 0) {
      console.log(`%c[PU] +${cost} %c${description}`, 'color:#EF4444;font-weight:bold', 'color:#94A3B8');
    }
  }
  
  saved(type: PuOpType, description: string): void {
    const cost = PU_COSTS[type];
    this.events.push({ type, cost: 0, saved: cost, description, timestamp: Date.now() });
    this.notify();
    if (cost > 0) {
      console.log(`%c[PU] cache hit −${cost} saved %c${description}`, 'color:#10B981;font-weight:bold', 'color:#94A3B8');
    }
  }
  
  getStats() {
    const totalSpent = this.events.reduce((s, e) => s + e.cost, 0);
    const totalSaved = this.events.reduce((s, e) => s + (e.saved || 0), 0);
    const callCount = this.events.filter(e => e.cost > 0).length;
    const cacheHits = this.events.filter(e => e.saved && e.saved > 0).length;
    
    return {
      totalSpent: Math.round(totalSpent * 100) / 100,
      totalSaved: Math.round(totalSaved * 100) / 100,
      callCount,
      cacheHits,
      events: [...this.events].reverse().slice(0, 20),
    };
  }
  
  reset(): void {
    this.events = [];
    this.notify();
  }
  
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }
  
  private notify(): void {
    this.listeners.forEach(fn => fn());
  }
}

export const puTracker = new PuTracker();
