import { useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { AccountProvider } from './account.tsx';
import { useRead } from './data.ts';
import { ApprovalPage } from './pages/Approval.tsx';
import { BackupPage } from './pages/Backup.tsx';
import { BringInPage } from './pages/BringIn.tsx';
import { CheckPage } from './pages/Check.tsx';
import { ClusterPage } from './pages/ClusterPage.tsx';
import { ConnectPage } from './pages/Connect.tsx';
import { DraftsPage } from './pages/Drafts.tsx';
import { EditPropertyPage } from './pages/EditProperty.tsx';
import { ExpensesPage } from './pages/Expenses.tsx';
import { NotFoundPage } from './pages/Failed.tsx';
import { FilesPage } from './pages/Files.tsx';
import { MailboxPage } from './pages/Mailbox.tsx';
import { MorePage } from './pages/More.tsx';
import { NewPropertyPage } from './pages/NewProperty.tsx';
import { PacketPage, PacketsPage } from './pages/Packet.tsx';
import { PropertiesPage } from './pages/Properties.tsx';
import { PropertyPage } from './pages/Property.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { SignInPage } from './pages/SignIn.tsx';
import { TaxCasePage } from './pages/TaxCase.tsx';
import { TaxesPage } from './pages/Taxes.tsx';
import { Backdrop, Say } from './street/Backdrop.tsx';
import { SkyProvider } from './street/SkyProvider.tsx';
import { StreetPage } from './street/Street.tsx';

export function App() {
  return (
    <BrowserRouter>
      <SkyProvider>
        <StartAtTop />
        <Routes>
          <Route path="sign-in" element={<SignInPage />} />
          <Route path="check" element={<CheckPage />} />
          <Route element={<SignedIn />}>
            <Route index element={<StreetPage />} />
            <Route path="properties" element={<PropertiesPage />} />
            <Route path="properties/new" element={<NewPropertyPage />} />
            <Route path="properties/:propertyId" element={<PropertyPage />} />
            <Route path="properties/:propertyId/edit" element={<EditPropertyPage />} />
            <Route path="expenses" element={<ExpensesPage />} />
            <Route path="mailbox" element={<MailboxPage />} />
            <Route path="files" element={<FilesPage />} />
            <Route path="taxes" element={<TaxesPage />} />
            <Route path="taxes/packets" element={<PacketsPage />} />
            <Route path="taxes/:propertyId" element={<TaxCasePage />} />
            <Route path="taxes/:propertyId/packet" element={<PacketPage />} />
            <Route path="bring-in" element={<BringInPage />} />
            <Route path="drafts/:clusterId" element={<DraftsPage />} />
            <Route path="approvals/:approvalId" element={<ApprovalPage />} />
            <Route path="connect" element={<ConnectPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="more" element={<MorePage />} />
            <Route path="backup" element={<BackupPage />} />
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
      <Say>
        {error && (
          <>
            <h1>The lights are out.</h1>
            <p>{error.message}</p>
            <button type="button" className="button" onClick={reload}>
              Try again
            </button>
          </>
        )}
      </Say>
    </Backdrop>
  );
}
