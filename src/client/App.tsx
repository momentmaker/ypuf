import { useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { AccountProvider } from './account.tsx';
import { useRead } from './data.ts';
import { ApprovalPage } from './pages/Approval.tsx';
import { ClusterPage } from './pages/ClusterPage.tsx';
import { ConnectPage } from './pages/Connect.tsx';
import { EditPropertyPage } from './pages/EditProperty.tsx';
import { ExpensesPage } from './pages/Expenses.tsx';
import { NotFoundPage } from './pages/Failed.tsx';
import { FilesPage } from './pages/Files.tsx';
import { MailboxPage } from './pages/Mailbox.tsx';
import { NewPropertyPage } from './pages/NewProperty.tsx';
import { PropertiesPage } from './pages/Properties.tsx';
import { PropertyPage } from './pages/Property.tsx';
import { SettingsPage } from './pages/Settings.tsx';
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
            <Route path="properties" element={<PropertiesPage />} />
            <Route path="properties/new" element={<NewPropertyPage />} />
            <Route path="properties/:propertyId" element={<PropertyPage />} />
            <Route path="properties/:propertyId/edit" element={<EditPropertyPage />} />
            <Route path="expenses" element={<ExpensesPage />} />
            <Route path="mailbox" element={<MailboxPage />} />
            <Route path="files" element={<FilesPage />} />
            <Route path="approvals/:approvalId" element={<ApprovalPage />} />
            <Route path="connect" element={<ConnectPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="clusters/:clusterId" element={<ClusterPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </SkyProvider>
    </BrowserRouter>
  );
}

function StartAtTop() {
  const { pathname } = useLocation();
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
