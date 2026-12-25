import { Outlet } from 'react-router-dom';
import { Boxes } from 'lucide-react';

export function AuthLayout() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center px-4 pt-16 pb-10">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
          <Boxes className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">VyaparFlow</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Orders and inventory, simplified</p>
      </div>
      <div className="card w-full max-w-md p-6 sm:p-8">
        <Outlet />
      </div>
    </div>
  );
}
