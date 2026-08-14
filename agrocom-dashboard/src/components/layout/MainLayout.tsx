import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { useSidebar } from '../../contexts/SidebarContext';

export const MainLayout: React.FC = () => {
  const location = useLocation();
  const { isCollapsed, isHidden } = useSidebar();
  
  // Динамический отступ слева для контента + Header:
  //   hidden    — нет отступа (сайдбар не отрисован)
  //   collapsed — 64px (w-16)
  //   expanded  — 256px (w-64)
  const leftOffset = isHidden ? 'ml-0' : isCollapsed ? 'ml-16' : 'ml-64';

  return (
    <div className="min-h-screen font-sans flex" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--fg-primary)' }}>
      {/* Background ambient blobs — в светлой теме более яркие и многослойные */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
        <div
          className="absolute top-[-15%] left-[-10%] w-[50%] h-[55%] rounded-full blur-[130px] transition-colors duration-700"
          style={{ backgroundColor: 'var(--blob-1)' }}
        />
        <div
          className="absolute bottom-[-15%] right-[-10%] w-[50%] h-[55%] rounded-full blur-[130px] transition-colors duration-700"
          style={{ backgroundColor: 'var(--blob-2)' }}
        />
        <div
          className="absolute top-[40%] right-[20%] w-[30%] h-[30%] rounded-full blur-[100px] transition-colors duration-700"
          style={{ backgroundColor: 'var(--blob-3, transparent)' }}
        />
      </div>

      <Sidebar />
      
      <div className={`flex-1 ${leftOffset} relative z-10 flex flex-col h-screen transition-[margin] duration-300 ease-out`}>
        <Header />
        
        <main className="flex-1 mt-20 overflow-y-auto custom-scrollbar relative">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
};
