import { useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { AccountProvider } from './account.tsx';
import { useRead } from './data.ts';
import { NewPropertyPage } from './pages/NewProperty.tsx';
import { SignInPage } from './pages/SignIn.tsx';
import { Backdrop, Words } from './street/Backdrop.tsx';
import { SkyProvider } from './street/SkyProvider.tsx';
import { StreetPage } from './street/Street.tsx';

export function App() {
  return (
    <BrowserRouter>
      <SkyProvider>
        <StartAtTop />
        <Routes>
          <Route path="sign-in" element={<SignInPage />} />
          <Route element={<SignedIn />}>
            <Route index element={<StreetPage />} />
            <Route path="properties/new" element={<NewPropertyPage />} />
          </Route>
        </Routes>
      </SkyProvider>
    </BrowserRouter>
  );
}

function StartAtTop() {
  const { pathname } = useLocation();
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page is what should scroll to the top
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function SignedIn() {
  const { data: account, error, reload } = useRead('get_account');
  const { pathname, search } = useLocation();
  if (error?.code === 'unauthenticated') {
    const next = pathname === '/' ? '' : `?${new URLSearchParams({ next: pathname + search })}`;
    return <Navigate to={`/sign-in${next}`} replace />;
  }
  if (account) {
    return (
      <AccountProvider value={account}>
        <Outlet />
      </AccountProvider>
    );
  }
  return (
    <Backdrop>
      <section className="say">
        {error && (
          <>
            <Words as="h1">The lights are out.</Words>
            <Words>{error.message}</Words>
            <button type="button" className="button" onClick={reload}>
              Try again
            </button>
          </>
        )}
      </section>
    </Backdrop>
  );
}
