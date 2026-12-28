import { Outlet } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import { LanguageToggle } from '../components/LanguageToggle';

export function AuthLayout() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center px-4 pt-16 pb-10">
      <div className="fixed right-4 top-4 z-30">
        <LanguageToggle />
      </div>
      <div className="mb-6 text-center">
        <BrandLogo className="mx-auto mb-3 h-12 w-12 shadow-sm" rounded="rounded-xl" />
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">VyaparFlow</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Orders and inventory, simplified</p>
      </div>
      <div className="card w-full max-w-md p-6 sm:p-8">
        <Outlet />
      </div>
    </div>
  );
}
