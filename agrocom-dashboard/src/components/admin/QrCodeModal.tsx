import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Printer, Download } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { Plot } from '../../types';

interface QrCodeModalProps {
  plot: Plot | null;
  onClose: () => void;
}

export const QrCodeModal: React.FC<QrCodeModalProps> = ({ plot, onClose }) => {
  const { language, t } = useLanguage();
  
  if (!plot) return null;
  
  const qrUrl = `${window.location.origin}/plot/${plot.id}`;
  const name = language === 'uz' ? plot.name_uz : plot.name_ru;
  
  const handlePrint = () => {
    const printWindow = window.open('', '_blank', 'width=600,height=700');
    if (!printWindow) return;
    
    const canvas = document.querySelector('#qr-canvas-render') as HTMLCanvasElement;
    const dataUrl = canvas?.toDataURL('image/png');
    
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>QR: ${name}</title>
          <style>
            body { 
              font-family: -apple-system, BlinkMacSystemFont, sans-serif;
              text-align: center; 
              padding: 40px 20px;
              color: #111;
            }
            h1 { font-size: 24px; margin-bottom: 8px; }
            .id { font-family: monospace; color: #666; font-size: 12px; margin-bottom: 20px; }
            .meta { font-size: 14px; color: #444; margin: 16px 0; }
            img { width: 280px; height: 280px; }
            .url { font-size: 11px; color: #888; margin-top: 16px; word-break: break-all; }
            .footer { margin-top: 40px; font-size: 11px; color: #aaa; }
          </style>
        </head>
        <body>
          <h1>${name}</h1>
          <div class="id">${plot.id}</div>
          <img src="${dataUrl}" alt="QR" />
          <div class="meta">
            ${plot.area_ha} ${language === 'uz' ? 'ga' : 'га'} · ${plot.crop}
          </div>
          <div class="url">${qrUrl}</div>
          <div class="footer">AgroCom · AgTech 4.0</div>
          <script>window.onload = () => { window.print(); setTimeout(() => window.close(), 200); };</script>
        </body>
      </html>
    `);
  };
  
  const handleDownload = () => {
    const canvas = document.querySelector('#qr-canvas-render') as HTMLCanvasElement;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `qr-${plot.id}.png`;
    a.click();
  };
  
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.92, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 220, damping: 22 }}
          onClick={e => e.stopPropagation()}
          className="border rounded-3xl p-8 max-w-md w-full shadow-2xl"
          style={{ background: 'var(--bg-app-2)', borderColor: 'var(--border-default)' }}
        >
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-bold" style={{ color: 'var(--fg-primary)' }}>{t('admin.qrModalTitle')}</h2>
            <button onClick={onClose} className="p-2 rounded-lg transition-colors"
              style={{ color: 'var(--fg-muted)' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-elevated)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
              <X className="w-4 h-4" />
            </button>
          </div>
          
          <div className="bg-white p-6 rounded-2xl mb-6 flex flex-col items-center">
            <QRCodeCanvas
              id="qr-canvas-render"
              value={qrUrl}
              size={240}
              level="H"
              marginSize={2}
            />
            <div className="mt-4 text-center">
              <div className="text-base font-bold text-slate-800">{name}</div>
              <div className="text-xs text-slate-500 font-mono mt-1">{plot.id}</div>
              <div className="text-sm text-slate-600 mt-2">
                {plot.area_ha} {t('common.hectares')} · {plot.crop}
              </div>
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={handleDownload}
              className="flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium transition-colors border"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-strong)', color: 'var(--fg-secondary)' }}
            >
              <Download className="w-4 h-4" />
              PNG
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center justify-center gap-2 py-2.5 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-400 rounded-xl text-sm font-medium transition-colors"
            >
              <Printer className="w-4 h-4" />
              {t('common.print')}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
