import { useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { t } from '../shared/translate.ts';
import { AccountProvider } from './account.tsx';
import { type ApiError, op } from './api.ts';
import { useRead } from './data.ts';
import { DemoAi } from './demo/DemoAi.tsx';
import { followAccount } from './language.ts';
import { ApprovalPage } from './pages/Approval.tsx';
import { BackupPage } from './pages/Backup.tsx';
import { BankPage } from './pages/Bank.tsx';
import { BillsPage } from './pages/Bills.tsx';
import { BringInPage } from './pages/BringIn.tsx';
import { CheckPage } from './pages/Check.tsx';
import { ClusterPage } from './pages/ClusterPage.tsx';
import { ConnectPage } from './pages/Connect.tsx';
import { DraftsPage } from './pages/Drafts.tsx';
import { EditLeasePage } from './pages/EditLease.tsx';
import { EditPropertyPage } from './pages/EditProperty.tsx';
import { ExpenseNamesPage } from './pages/ExpenseNames.tsx';
import { ExpensesPage } from './pages/Expenses.tsx';
import { NotFoundPage } from './pages/Failed.tsx';
import { FilesPage } from './pages/Files.tsx';
import { FreezePage } from './pages/Freeze.tsx';
import { HouseRulesPage } from './pages/HouseRules.tsx';
import { LeasePage } from './pages/Lease.tsx';
import { ListingPage } from './pages/Listing.tsx';
import { ListingsPage } from './pages/Listings.tsx';
import { MailboxPage } from './pages/Mailbox.tsx';
import { MorePage } from './pages/More.tsx';
import { NewLeasePage } from './pages/NewLease.tsx';
import { NewPropertyPage } from './pages/NewProperty.tsx';
import { PacketPage, PacketsPage } from './pages/Packet.tsx';
import { PrivacyPage } from './pages/Privacy.tsx';
import { PropertiesPage } from './pages/Properties.tsx';
import { PropertyPage } from './pages/Property.tsx';
import { ReminderPage } from './pages/Reminder.tsx';
import { RentPage } from './pages/Rent.tsx';
import { RepairPage } from './pages/Repair.tsx';
import { RepairsPage } from './pages/Repairs.tsx';
import { ReportPage } from './pages/Report.tsx';
import { RestorePage } from './pages/Restore.tsx';
import { RoomsPage } from './pages/Rooms.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { SignInPage } from './pages/SignIn.tsx';
import { StickersPage } from './pages/Stickers.tsx';
import { TaxCasePage } from './pages/TaxCase.tsx';
import { TaxesPage } from './pages/Taxes.tsx';
import { TaxTimePage } from './pages/TaxTime.tsx';
import { TermsPage } from './pages/Terms.tsx';
import { UnitPage } from './pages/Unit.tsx';
import { WelcomePage } from './pages/Welcome.tsx';
import { YearPage } from './pages/Year.tsx';
import { SiteProvider, useSite } from './site.tsx';
import { Backdrop, Say } from './street/Backdrop.tsx';
import { SkyProvider } from './street/SkyProvider.tsx';
import { StreetPage } from './street/Street.tsx';
import { useSunsetForStrangers } from './street/useEvening.ts';
import { WeatherWatch } from './WeatherWatch.tsx';

export function App() {
  return (
    <BrowserRouter>
      <SiteProvider>
        <SkyProvider>
          <StartAtTop />
          <Routes>
            <Route path="welcome" element={<WelcomePage />} />
            <Route path="sign-in" element={<SignInPage />} />
            <Route path="check" element={<CheckPage />} />
            <Route path="reminders/:id" element={<ReminderPage />} />
            <Route path="unit/:token" element={<UnitPage />} />
            <Route path="privacy" element={<PrivacyPage />} />
            <Route path="terms" element={<TermsPage />} />
            <Route element={<SignedIn />}>
              <Route index element={<StreetPage />} />
              <Route path="properties" element={<PropertiesPage />} />
              <Route path="properties/new" element={<NewPropertyPage />} />
              <Route path="properties/:propertyId" element={<PropertyPage />} />
              <Route path="properties/:propertyId/edit" element={<EditPropertyPage />} />
              <Route path="rent" element={<RentPage />} />
              <Route path="rent/bank" element={<BankPage />} />
              <Route path="leases/new" element={<NewLeasePage />} />
              <Route path="leases/:leaseId" element={<LeasePage />} />
              <Route path="leases/:leaseId/edit" element={<EditLeasePage />} />
              <Route path="leases/:leaseId/rooms" element={<RoomsPage />} />
              <Route path="properties/:propertyId/stickers" element={<StickersPage />} />
              <Route path="repairs" element={<RepairsPage />} />
              <Route path="repairs/:repairId" element={<RepairPage />} />
              <Route path="expenses" element={<ExpensesPage />} />
              <Route path="bills" element={<BillsPage />} />
              <Route path="listings" element={<ListingsPage />} />
              <Route path="listings/:listingId" element={<ListingPage />} />
              <Route path="expenses/names" element={<ExpenseNamesPage />} />
              <Route path="tax-time" element={<TaxTimePage />} />
              <Route path="tax-time/:year" element={<TaxTimePage />} />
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
              <Route path="rules" element={<HouseRulesPage />} />
              <Route path="freeze" element={<FreezePage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="report" element={<ReportPage />} />
              <Route path="year" element={<YearPage />} />
              <Route path="more" element={<MorePage />} />
              <Route path="backup" element={<BackupPage />} />
              <Route path="restore" element={<RestorePage />} />
              <Route path="clusters/:clusterId" element={<ClusterPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </SkyProvider>
      </SiteProvider>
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
  const site = useSite();
  const language = account?.language;
  useEffect(() => {
    if (language !== undefined) followAccount(language, (now) => void op('set_language', { language: now }));
  }, [language]);
  if (error?.code === 'unauthenticated') return <SignedOut />;
  if (account) {
    return (
      <AccountProvider value={account}>
        <WeatherWatch />
        <Outlet />
        {site?.isDemo && <DemoAi />}
      </AccountProvider>
    );
  }
  return <OnTheWay error={error} reload={reload} />;
}

function OnTheWay({ error, reload }: { error: ApiError | undefined; reload: () => void }) {
  useSunsetForStrangers();
  return (
    <Backdrop>
      <Say>
        {error && (
          <>
            <h1>{t`The lights are out.`}</h1>
            <p>{error.message}</p>
            <button type="button" className="button" onClick={reload}>{t`Try again`}</button>
          </>
        )}
      </Say>
    </Backdrop>
  );
}

/** A demo opens from any page. Elsewhere, only the front page has something for a stranger, once there's a way in. */
function SignedOut() {
  const site = useSite();
  const { pathname, search } = useLocation();
  const isFront = pathname === '/';
  if (!site || site.isDemo || ((site.isOpen || site.isOpeningSoon) && isFront)) return <WelcomePage />;
  const next = isFront ? '' : `?${new URLSearchParams({ next: pathname + search })}`;
  return <Navigate to={`/sign-in${next}`} replace />;
}
