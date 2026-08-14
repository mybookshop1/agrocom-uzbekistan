import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Radio, Wifi, WifiOff, Edit2, Trash2, Save, X, RefreshCw, Loader2, AlertCircle,
  MapPin, CreditCard, Thermometer, Droplets, Sprout, Waves, Activity, CalendarClock,
  DownloadCloud, CheckCircle2, XCircle, Pause, Play,
} from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { GlassCard } from '../../components/ui/GlassCard';
import { fmtDateTimeLocal, fmtChartLabel, fmtClock } from '../../utils/timeFormat';
import { useLanguage } from '../../i18n/LanguageContext';
import { useData } from '../../store/DataContext';
import { ApiError } from '../../api/client';
import {
  listStations, updateStation, deleteStation, getStationReadings, pollStation, SIM_OPERATORS,
  type Station, type SimOperator, type StationUpdateDto, type StationReading, type PollResult,
} from '../../api/stationsApi';

const OPERATOR_LABEL: Record<SimOperator, string> = {
  uzmobile: 'UZMOBILE', ucell: 'Ucell', beeline: 'Beeline', ums: 'UMS',
};

const fmtDt = (s: string | null) => fmtDateTimeLocal(s);
const num = (v: number | null | undefined, suff = '') => (v == null ? '—' : `${Math.round(v * 10) / 10}${suff}`);

export const AdminStations: React.FC = () => {
  const { language } = useLanguage();
  const uz = language === 'uz';
  const tr = (ru: string, u: string) => (uz ? u : ru);
  const data = useData();

  const [stations, setStations] = useState<Station[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Station | null>(null);
  const [historyStation, setHistoryStation] = useState<Station | null>(null);
  const [pollingStation, setPollingStation] = useState<Station | null>(null);

  // МЕСТНАЯ дата (не UTC!): sv-SE даёт YYYY-MM-DD в поясе браузера — иначе с 00:00
  // до 05:00 по Ташкенту бейдж «просрочено» противоречил баннеру dueAlerts.
  const today = new Date().toLocaleDateString('sv-SE');

  // напоминания об оплате SIM: просроченные + в ближайшие 14 дней
  const dueAlerts = useMemo(() => {
    const daysUntil = (d: string) => Math.ceil((new Date(d + 'T00:00:00').getTime() - Date.now()) / 86400000);
    return stations
      .filter(s => s.sim_payment_due)
      .map(s => ({ s, days: daysUntil(s.sim_payment_due as string) }))
      .filter(x => x.days <= 14)
      .sort((a, b) => a.days - b.days);
  }, [stations]);

  const plotLabel = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of data.plots) {
      const d = data.districts.find(x => x.id === p.districtId);
      m.set(p.id, `${uz ? p.name_uz : p.name_ru}${d ? ' · ' + (uz ? d.name_uz : d.name_ru) : ''}`);
    }
    return m;
  }, [data.plots, data.districts, uz]);

  const refresh = async () => {
    try { setStations(await listStations()); } catch (e) {
      setError(e instanceof ApiError ? (e.problem.detail || e.message) : tr('Ошибка загрузки', 'Yuklash xatosi'));
    }
  };

  useEffect(() => {
    (async () => { setLoading(true); await refresh(); setLoading(false); })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDelete = async (st: Station) => {
    if (!confirm(tr(`Удалить станцию ${st.station_uid}? История показаний тоже удалится.`,
                    `${st.station_uid} stansiyasi oʻchirilsinmi? Tarix ham oʻchadi.`))) return;
    try { await deleteStation(st.id); await refresh(); await data.reload(); }
    catch (e) { alert(e instanceof Error ? e.message : 'Error'); }
  };

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
            <Radio className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-white">{tr('Агростанции', 'Agrostansiyalar')}</h2>
            <p className="text-slate-400 text-sm">
              {tr('Привязка к земле, SIM, оплата связи, статус и показания',
                  'Yerga bogʻlash, SIM, aloqa toʻlovi, holat va koʻrsatkichlar')}
            </p>
          </div>
        </div>
        <button onClick={() => { setLoading(true); refresh().finally(() => setLoading(false)); }}
          className="p-2 rounded-lg bg-slate-800/50 hover:bg-slate-700 text-slate-400" title={tr('Обновить', 'Yangilash')}>
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 px-4 py-3 rounded-xl bg-red-500/12 border border-red-500/35 text-red-300 text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5" /><span>{error}</span>
        </div>
      )}

      {dueAlerts.length > 0 && (
        <GlassCard className="border-amber-500/30 bg-amber-500/5">
          <div className="flex items-center gap-2 mb-2">
            <CalendarClock className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-amber-200">{tr('Оплата связи (SIM)', 'Aloqa toʻlovi (SIM)')}</h3>
          </div>
          <div className="space-y-1.5">
            {dueAlerts.map(({ s, days }) => (
              <div key={s.id} className="text-xs flex items-center justify-between gap-3">
                <span className="text-slate-300 truncate">
                  {s.name || s.station_uid}
                  {s.sim_operator ? ` · ${OPERATOR_LABEL[s.sim_operator]}` : ''}
                  {s.sim_payment_amount != null ? ` · ${s.sim_payment_amount.toLocaleString()} ${tr('сум', 'soʻm')}` : ''}
                </span>
                <span className={days < 0 ? 'text-red-400 font-semibold whitespace-nowrap' : days <= 3 ? 'text-amber-300 font-semibold whitespace-nowrap' : 'text-amber-400/80 whitespace-nowrap'}>
                  {days < 0 ? tr(`просрочено ${-days} дн`, `${-days} kun kechikdi`)
                    : days === 0 ? tr('сегодня', 'bugun')
                    : tr(`через ${days} дн`, `${days} kundan keyin`)} · {s.sim_payment_due}
                </span>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {loading ? (
        <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-500" /></div>
      ) : stations.length === 0 ? (
        <GlassCard><div className="text-sm text-slate-500 py-8 text-center">
          {tr('Станций пока нет. Они появятся, как только устройство выйдет на связь.',
              'Hozircha stansiya yoʻq. Qurilma aloqaga chiqqach paydo boʻladi.')}
        </div></GlassCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {stations.map(st => {
            const overdue = st.sim_payment_due && st.sim_payment_due < today;
            const r = st.latest;
            return (
              <GlassCard key={st.id} className="hover:border-cyan-500/30 transition-all">
                <div className="flex items-start justify-between mb-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-white truncate">{st.name || st.station_uid}</h3>
                      {st.online ? (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          <Wifi className="w-3 h-3" /> {tr('в работе', 'ishlamoqda')}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] bg-slate-600/30 text-slate-400 border border-slate-600/40">
                          <WifiOff className="w-3 h-3" /> {tr('выключен', 'oʻchiq')}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono mt-0.5 truncate">{st.station_uid}</div>
                  </div>
                  <div className="flex gap-1 ml-2">
                    <button onClick={() => setHistoryStation(st)} className="p-2 rounded-lg hover:bg-slate-700/60 text-slate-400 hover:text-emerald-300" title={tr('История показаний', 'Koʻrsatkichlar tarixi')}>
                      <Activity className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => setEditing(st)} className="p-2 rounded-lg hover:bg-slate-700/60 text-slate-400 hover:text-cyan-300" title={tr('Настроить', 'Sozlash')}>
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => handleDelete(st)} className="p-2 rounded-lg hover:bg-red-500/15 text-slate-400 hover:text-red-300" title={tr('Удалить', 'Oʻchirish')}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* last_seen / последние данные */}
                <div className="text-[11px] text-slate-400 mb-3">
                  {st.online ? tr('Последняя связь: ', 'Oxirgi aloqa: ') : tr('Последние данные: ', 'Oxirgi maʼlumot: ')}
                  <span className="text-slate-300">{fmtDt(st.last_seen)}</span>
                </div>

                {/* живые показания */}
                <div className="grid grid-cols-4 gap-1.5 mb-3">
                  <div className="p-2 rounded-lg bg-slate-800/40 text-center">
                    <Thermometer className="w-3.5 h-3.5 text-amber-400 mx-auto mb-0.5" />
                    <div className="text-xs font-bold text-white">{num(r?.air_temp, '°')}</div>
                    <div className="text-[8px] text-slate-500 uppercase">{tr('воздух', 'havo')}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-800/40 text-center">
                    <Droplets className="w-3.5 h-3.5 text-blue-400 mx-auto mb-0.5" />
                    <div className="text-xs font-bold text-white">{num(r?.soil_moisture, '%')}</div>
                    <div className="text-[8px] text-slate-500 uppercase">{tr('почва', 'tuproq')}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-800/40 text-center">
                    <Sprout className="w-3.5 h-3.5 text-emerald-400 mx-auto mb-0.5" />
                    <div className="text-xs font-bold text-white">{num(r?.soil_ec)}</div>
                    <div className="text-[8px] text-slate-500 uppercase">EC</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-800/40 text-center">
                    <Waves className="w-3.5 h-3.5 text-cyan-400 mx-auto mb-0.5" />
                    <div className="text-xs font-bold text-white">{num(r?.water_level)}</div>
                    <div className="text-[8px] text-slate-500 uppercase">{tr('вода', 'suv')}</div>
                  </div>
                </div>

                {/* привязка к земле */}
                <div className="flex items-center gap-2 text-xs mb-1.5">
                  <MapPin className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                  {st.plot_id ? (
                    <span className="text-slate-200 truncate">{plotLabel.get(st.plot_id) || tr('поле вне зоны', 'maydon')}</span>
                  ) : (
                    <span className="text-amber-400">{tr('не привязана к земле', 'yerga bogʻlanmagan')}</span>
                  )}
                </div>

                {/* SIM + оплата */}
                <div className="flex items-center gap-2 text-xs">
                  <CreditCard className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                  {st.sim_operator ? (
                    <span className="text-slate-300">
                      {OPERATOR_LABEL[st.sim_operator]}{st.sim_phone ? ` · ${st.sim_phone}` : ''}
                      {st.sim_payment_amount != null && (
                        <span className={overdue ? 'text-red-400 ml-1' : 'text-slate-400 ml-1'}>
                          · {st.sim_payment_amount.toLocaleString()} {tr('сум до', 'soʻm')} {st.sim_payment_due || '—'}
                          {overdue ? ` (${tr('просрочено', 'muddati oʻtgan')})` : ''}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-slate-500">{tr('SIM не указана', 'SIM koʻrsatilmagan')}</span>
                  )}
                </div>

                {/* Опросить станцию прямо сейчас */}
                <button
                  onClick={() => setPollingStation(st)}
                  className="w-full mt-3 flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-medium transition-colors"
                >
                  <DownloadCloud className="w-4 h-4" /> {tr('Получить данные', 'Maʼlumot olish')}
                </button>
              </GlassCard>
            );
          })}
        </div>
      )}

      {editing && (
        <StationEditModal
          station={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await refresh(); await data.reload(); }}
        />
      )}

      {historyStation && (
        <StationHistoryModal station={historyStation} onClose={() => setHistoryStation(null)} />
      )}

      {pollingStation && (
        <StationPollModal
          station={pollingStation}
          onClose={() => setPollingStation(null)}
          onDone={async () => { await refresh(); await data.reload(); }}
        />
      )}
    </div>
  );
};

// ============ модалка настройки ============
const StationEditModal: React.FC<{ station: Station; onClose: () => void; onSaved: () => void }> = ({ station, onClose, onSaved }) => {
  const { language } = useLanguage();
  const uz = language === 'uz';
  const tr = (ru: string, u: string) => (uz ? u : ru);
  const data = useData();

  const [name, setName] = useState(station.name ?? '');
  const [plotId, setPlotId] = useState(station.plot_id ?? '');
  const [op, setOp] = useState<string>(station.sim_operator ?? '');
  const [phone, setPhone] = useState(station.sim_phone ?? '');
  const [amount, setAmount] = useState(station.sim_payment_amount != null ? String(station.sim_payment_amount) : '');
  const [due, setDue] = useState(station.sim_payment_due ?? '');
  const [lat, setLat] = useState(station.install_lat != null ? String(station.install_lat) : '');
  const [lng, setLng] = useState(station.install_lng != null ? String(station.install_lng) : '');
  const [notes, setNotes] = useState(station.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const useePlotCenter = () => {
    const p = data.plots.find(x => x.id === plotId);
    if (p?.centerCoordinates) { setLng(String(p.centerCoordinates[0])); setLat(String(p.centerCoordinates[1])); }
  };

  const save = async () => {
    setBusy(true); setErr(null);
    const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s));
    const dto: StationUpdateDto = {
      name: name.trim() || null,
      plot_id: plotId || null,
      sim_operator: (op || null) as SimOperator | null,
      sim_phone: phone.trim() || null,
      sim_payment_amount: numOrNull(amount),
      sim_payment_due: due || null,
      install_lat: numOrNull(lat),
      install_lng: numOrNull(lng),
      notes: notes.trim() || null,
    };
    try { await updateStation(station.id, dto); onSaved(); }
    catch (e) {
      setBusy(false);
      setErr(e instanceof ApiError ? (e.problem.detail || e.message) : tr('Ошибка сохранения', 'Saqlash xatosi'));
    }
  };

  const inputCls = 'w-full px-3 py-2 bg-slate-800/50 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50';
  const label = 'block text-[11px] text-slate-400 mb-1 uppercase tracking-wider';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 overflow-y-auto" onClick={onClose}>
      <div className="w-full max-w-lg my-8 rounded-2xl bg-slate-900 border border-slate-700 p-6" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-white flex items-center gap-2"><Radio className="w-5 h-5 text-cyan-400" /> {tr('Настройка станции', 'Stansiya sozlamasi')}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"><X className="w-4 h-4" /></button>
        </div>
        <div className="text-[11px] text-slate-500 font-mono mb-4">{station.station_uid}</div>

        {err && <div className="mb-3 px-3 py-2 rounded-xl bg-red-500/12 border border-red-500/35 text-red-300 text-sm">{err}</div>}

        <div className="space-y-3">
          <div><label className={label}>{tr('Название', 'Nomi')}</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder={tr('Станция Касан-1', 'Koson-1 stansiyasi')} className={inputCls} /></div>

          <div><label className={label}>{tr('Земля (поле)', 'Yer (maydon)')}</label>
            <select value={plotId} onChange={e => setPlotId(e.target.value)} className={inputCls}>
              <option value="">{tr('— не привязана —', '— bogʻlanmagan —')}</option>
              {data.plots.map(p => {
                const d = data.districts.find(x => x.id === p.districtId);
                return <option key={p.id} value={p.id}>{(uz ? p.name_uz : p.name_ru)}{d ? ' · ' + (uz ? d.name_uz : d.name_ru) : ''}</option>;
              })}
            </select>
            {data.plots.length === 0 && <div className="text-[10px] text-amber-400 mt-1">{tr('Сначала создайте поле', 'Avval maydon yarating')}</div>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div><label className={label}>{tr('Оператор SIM', 'SIM operator')}</label>
              <select value={op} onChange={e => setOp(e.target.value)} className={inputCls}>
                <option value="">—</option>
                {SIM_OPERATORS.map(o => <option key={o} value={o}>{OPERATOR_LABEL[o]}</option>)}
              </select></div>
            <div><label className={label}>{tr('Номер SIM', 'SIM raqami')}</label>
              <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+998 ..." className={inputCls} /></div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div><label className={label}>{tr('Сумма оплаты (сум)', 'Toʻlov (soʻm)')}</label>
              <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="35000" className={inputCls} /></div>
            <div><label className={label}>{tr('Оплатить до', 'Toʻlash sanasi')}</label>
              <input type="date" value={due} onChange={e => setDue(e.target.value)} className={inputCls} /></div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className={label} style={{ marginBottom: 0 }}>{tr('Место установки (lat, lng)', 'Oʻrnatish joyi (lat, lng)')}</label>
              {plotId && <button onClick={useePlotCenter} className="text-[10px] text-cyan-400 hover:text-cyan-300">{tr('центр поля', 'maydon markazi')}</button>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="number" step="0.0001" value={lat} onChange={e => setLat(e.target.value)} placeholder="38.9" className={inputCls} />
              <input type="number" step="0.0001" value={lng} onChange={e => setLng(e.target.value)} placeholder="65.6" className={inputCls} />
            </div>
          </div>

          <div><label className={label}>{tr('Заметки', 'Izoh')}</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className={inputCls} /></div>
        </div>

        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm">{tr('Отмена', 'Bekor')}</button>
          <button onClick={save} disabled={busy} className="flex items-center gap-2 px-5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 text-sm font-medium disabled:opacity-50">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {tr('Сохранить', 'Saqlash')}
          </button>
        </div>
      </div>
    </div>
  );
};

// ============ модалка истории показаний (графики) ============
const MiniChart: React.FC<{ data: Record<string, unknown>[]; dataKey: string; color: string; unit?: string }> = ({ data, dataKey, color, unit }) => (
  <ResponsiveContainer width="100%" height={150}>
    <LineChart data={data} margin={{ top: 5, right: 10, left: -18, bottom: 0 }}>
      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
      <XAxis dataKey="t" tick={{ fontSize: 9, fill: '#64748b' }} minTickGap={28} />
      <YAxis tick={{ fontSize: 9, fill: '#64748b' }} width={36} />
      <Tooltip
        contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }}
        labelStyle={{ color: '#94a3b8' }}
        formatter={(v: unknown) => [v == null ? '—' : `${v}${unit ?? ''}`, '']}
      />
      <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} dot={false} connectNulls />
    </LineChart>
  </ResponsiveContainer>
);

const StationHistoryModal: React.FC<{ station: Station; onClose: () => void }> = ({ station, onClose }) => {
  const { language } = useLanguage();
  const uz = language === 'uz';
  const tr = (ru: string, u: string) => (uz ? u : ru);
  const [days, setDays] = useState(14);
  const [rows, setRows] = useState<StationReading[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let c = false;
    setLoading(true);
    getStationReadings(station.id, days)
      .then(r => { if (!c) { setRows(r); setLoading(false); } })
      .catch(() => { if (!c) { setRows([]); setLoading(false); } });
    return () => { c = true; };
  }, [station.id, days]);

  const chart = rows.map(r => ({
    t: fmtChartLabel(r.ts),
    air_temp: r.air_temp, air_humidity: r.air_humidity,
    soil_temp: r.soil_temp, soil_moisture: r.soil_moisture,
    soil_ec: r.soil_ec, water_level: r.water_level,
  }));

  // 3 датчика: воздух (T+RH) · грунт (T+влага+EC) · вода (уровень)
  const charts = [
    { key: 'air_temp', color: '#f59e0b', label: tr('Температура воздуха', 'Havo harorati'), unit: '°C' },
    { key: 'air_humidity', color: '#38bdf8', label: tr('Влажность воздуха', 'Havo namligi'), unit: '%' },
    { key: 'soil_temp', color: '#fb923c', label: tr('Температура почвы', 'Tuproq harorati'), unit: '°C' },
    { key: 'soil_moisture', color: '#3b82f6', label: tr('Влажность почвы', 'Tuproq namligi'), unit: '%' },
    { key: 'soil_ec', color: '#10b981', label: tr('EC почвы', 'Tuproq EC'), unit: '' },
    { key: 'water_level', color: '#06b6d4', label: tr('Уровень воды', 'Suv sathi'), unit: '' },
  ];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 overflow-y-auto" onClick={onClose}>
      <div className="w-full max-w-3xl my-8 rounded-2xl bg-slate-900 border border-slate-700 p-6" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-lg font-bold text-white flex items-center gap-2"><Activity className="w-5 h-5 text-emerald-400" /> {tr('История показаний', 'Koʻrsatkichlar tarixi')}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"><X className="w-4 h-4" /></button>
        </div>
        <div className="text-[11px] text-slate-500 mb-4">{station.name || station.station_uid}</div>

        <div className="flex gap-2 mb-4">
          {[7, 14, 30].map(d => (
            <button key={d} onClick={() => setDays(d)} className={`px-3 py-1.5 rounded-lg text-xs ${days === d ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800/50 text-slate-400 border border-transparent'}`}>
              {d} {tr('дн', 'kun')}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-500" /></div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">{tr('Нет данных за период', 'Bu davr uchun maʼlumot yoʻq')}</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {charts.map(c => (
              <div key={c.key} className="rounded-xl bg-slate-800/30 border border-slate-700/40 p-3">
                <div className="text-xs font-medium mb-2" style={{ color: c.color }}>{c.label}</div>
                <MiniChart data={chart} dataKey={c.key} color={c.color} unit={c.unit} />
              </div>
            ))}
          </div>
        )}
        <div className="text-[10px] text-slate-500 mt-3 text-center">{tr(`Точек: ${rows.length}`, `Nuqtalar: ${rows.length}`)}</div>
      </div>
    </div>
  );
};

// ============ модалка «Получить данные» — ЖИВОЙ поток с шины + график ============
interface LivePoint {
  at: string; t: string;
  air_temp: number | null; air_humidity: number | null;
  soil_temp: number | null; soil_moisture: number | null;
  soil_ec: number | null; water_level: number | null;
}
const sleep = (ms: number) => new Promise<void>(res => setTimeout(res, ms));

const StationPollModal: React.FC<{ station: Station; onClose: () => void; onDone: () => void }> = ({ station, onClose, onDone }) => {
  const { language } = useLanguage();
  const uz = language === 'uz';
  const tr = (ru: string, u: string) => (uz ? u : ru);

  const [points, setPoints] = useState<LivePoint[]>([]);
  const [latest, setLatest] = useState<PollResult | null>(null);
  const [running, setRunning] = useState(true);
  const [error, setError] = useState<{ kind: 'rate' | 'net' | 'server'; text?: string } | null>(null);
  const [count, setCount] = useState(0);
  const pausedRef = useRef(false);

  // Живой цикл: подряд опрашиваем станцию. Каждый POST /poll заставляет модем сделать
  // внеочередной круг опроса шины и блокируется до его конца (~2–5с) — это и есть
  // «реальное время». Мы НЕ трогаем шину сами (мастер — модем), только читаем результат.
  // Локальный флаг active (не ref) исключает двойной цикл в StrictMode.
  useEffect(() => {
    let active = true;
    let lastAt = '';
    (async () => {
      while (active) {
        if (pausedRef.current) { await sleep(400); continue; }
        let delay = 700;
        try {
          const r = await pollStation(station.id);
          if (!active) break;
          if (pausedRef.current) continue;   // результат пришёл во время паузы — не применяем
          setLatest(r);
          setCount(c => c + 1);
          setError(null);
          if (r.completed && r.at && r.at !== lastAt) {
            lastAt = r.at;
            const res = r.cycle?.results;
            const air = res?.['воздух']; const soil = res?.['грунт']; const water = res?.['вода'];
            const p: LivePoint = {
              at: r.at, t: fmtClock(r.at),
              air_temp: air?.air_temp ?? null, air_humidity: air?.air_humidity ?? null,
              soil_temp: soil?.soil_temp ?? null, soil_moisture: soil?.soil_moisture ?? null,
              soil_ec: soil?.soil_ec ?? null, water_level: water?.water_level ?? null,
            };
            setPoints(prev => { const n = [...prev, p]; return n.length > 180 ? n.slice(n.length - 180) : n; });
          }
          // станция офлайн (нет свежего круга) → опрашиваем реже: не держим сокет/пул зря
          delay = r.completed ? 700 : 8000;
        } catch (e) {
          if (!active) break;
          setError(e instanceof ApiError
            ? (e.status === 429 ? { kind: 'rate' } : { kind: 'server', text: e.problem?.detail || e.message })
            : { kind: 'net' });
          delay = 2500;
        }
        await sleep(delay);
      }
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [station.id]);

  const close = () => { onDone(); onClose(); };  // размонтирование остановит цикл (cleanup)
  const togglePause = () => { pausedRef.current = !pausedRef.current; setRunning(!pausedRef.current); };

  // датчики станции: имя в результатах приёмника -> подпись + поля с единицами
  const SENSOR_DEFS: Array<{ key: string; label: string; fields: Array<{ f: string; label: string; unit: string }> }> = [
    { key: 'воздух', label: tr('💨 Воздух', '💨 Havo'), fields: [
      { f: 'air_temp', label: tr('Температура', 'Harorat'), unit: '°C' },
      { f: 'air_humidity', label: tr('Влажность', 'Namlik'), unit: '%' },
    ]},
    { key: 'грунт', label: tr('🌱 Грунт', '🌱 Tuproq'), fields: [
      { f: 'soil_temp', label: tr('Температура', 'Harorat'), unit: '°C' },
      { f: 'soil_moisture', label: tr('Влажность', 'Namlik'), unit: '%' },
      { f: 'soil_ec', label: 'EC', unit: ' µS/cm' },
    ]},
    { key: 'вода', label: tr('💧 Вода', '💧 Suv'), fields: [
      { f: 'water_level', label: tr('Уровень', 'Sath'), unit: tr(' мм', ' mm') },
    ]},
  ];

  const liveCharts = [
    { key: 'air_temp', color: '#f59e0b', label: tr('Температура воздуха', 'Havo harorati'), unit: '°C' },
    { key: 'air_humidity', color: '#38bdf8', label: tr('Влажность воздуха', 'Havo namligi'), unit: '%' },
    { key: 'soil_temp', color: '#fb923c', label: tr('Температура почвы', 'Tuproq harorati'), unit: '°C' },
    { key: 'soil_moisture', color: '#3b82f6', label: tr('Влажность почвы', 'Tuproq namligi'), unit: '%' },
    { key: 'soil_ec', color: '#10b981', label: tr('EC почвы', 'Tuproq EC'), unit: '' },
    { key: 'water_level', color: '#06b6d4', label: tr('Уровень воды', 'Suv sathi'), unit: '' },
  ];

  const online = latest?.completed ?? false;
  const res = online ? latest?.cycle?.results : undefined;   // офлайн → не показываем старый круг как свежий

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 overflow-y-auto" onClick={close}>
      <div className="w-full max-w-3xl my-8 rounded-2xl bg-slate-900 border border-slate-700 p-6" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Radio className={`w-5 h-5 ${running ? 'text-emerald-400 animate-pulse' : 'text-slate-500'}`} /> {tr('Живой опрос станции', 'Jonli soʻrov')}
          </h3>
          <div className="flex items-center gap-2">
            <button onClick={togglePause} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-200">
              {running ? <><Pause className="w-3.5 h-3.5" /> {tr('Пауза', 'Pauza')}</> : <><Play className="w-3.5 h-3.5" /> {tr('Продолжить', 'Davom')}</>}
            </button>
            <button onClick={close} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"><X className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="text-[11px] text-slate-500 mb-3 flex items-center gap-2 flex-wrap">
          <span>{station.name || station.station_uid}</span>
          <span className={`inline-flex items-center gap-1 ${online ? 'text-emerald-400' : 'text-amber-400'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${running ? 'animate-ping' : ''} ${online ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {online ? tr('в эфире', 'efirda') : tr('ждём ответа…', 'javob kutyapmiz…')}
          </span>
          <span>· {tr('кругов', 'aylanma')}: {count}</span>
          {latest?.at && <span>· {fmtClock(latest.at)}</span>}
        </div>

        {error && (
          <div className="mb-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
            {error.kind === 'server' ? error.text
              : error.kind === 'rate' ? tr('Слишком часто — короткая пауза…', 'Juda tez — qisqa pauza…')
              : tr('Ошибка сети — повтор…', 'Tarmoq xatosi — qayta…')}
          </div>
        )}

        {/* Текущие значения — обновляются каждый круг */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
          {SENSOR_DEFS.map(sd => {
            const r = res?.[sd.key];
            return (
              <div key={sd.key} className={`rounded-xl border p-3 ${r ? 'bg-slate-800/40 border-slate-700/50' : 'bg-red-500/5 border-red-500/25'}`}>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="text-sm font-medium text-white">{sd.label}</div>
                  {r ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <XCircle className="w-4 h-4 text-red-400" />}
                </div>
                {r ? (
                  <div className="grid grid-cols-3 gap-2">
                    {sd.fields.map(fd => (
                      <div key={fd.f}>
                        <div className="text-[10px] text-slate-500">{fd.label}</div>
                        <div className="text-sm font-bold text-emerald-300">
                          {r[fd.f] != null ? `${Math.round((r[fd.f] as number) * 10) / 10}${fd.unit}` : '—'}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-red-400">{tr('нет ответа', 'javob yoʻq')}</div>
                )}
              </div>
            );
          })}
        </div>

        {/* График в реальном времени */}
        <div className="border-t border-slate-800 pt-4">
          <div className="text-xs font-medium text-slate-400 mb-3 flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" /> {tr('График в реальном времени', 'Real vaqt grafigi')}
          </div>
          {points.length < 2 ? (
            <div className="py-10 flex flex-col items-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin" />
              {tr('Собираю точки — график появится через пару кругов…', 'Nuqtalar yigʻilyapti…')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {liveCharts.map(c => (
                <div key={c.key} className="rounded-xl bg-slate-800/30 border border-slate-700/40 p-3">
                  <div className="text-xs font-medium mb-2" style={{ color: c.color }}>
                    {c.label}{c.unit ? <span className="text-slate-500"> · {c.unit}</span> : null}
                  </div>
                  <MiniChart data={points as unknown as Record<string, unknown>[]} dataKey={c.key} color={c.color} unit={c.unit} />
                </div>
              ))}
            </div>
          )}
          <div className="text-[10px] text-slate-500 mt-3 text-center">
            {tr('Закрытие окна останавливает опрос — станция вернётся к обычному режиму (раз в 30с).', 'Oyna yopilsa soʻrov toʻxtaydi — stansiya odatiy rejimga qaytadi (30s).')}
          </div>
        </div>
      </div>
    </div>
  );
};
