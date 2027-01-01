import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { thingsToDo } from '../shared/questions.ts';
import { plural, t } from '../shared/translate.ts';
import { AccountProvider, useAccount } from './account.tsx';
import { type ApiError, op } from './api.ts';
import { BoxProvider } from './box/BoxProvider.tsx';
import { tellApart } from './cluster-names.ts';
import { useRead } from './data.ts';
import { DemoAi } from './demo/DemoAi.tsx';
import { followAccount } from './language.ts';
import { type Me, meIn, rememberMe, whoWasHere } from './me.ts';
import { endForWhoLeft, keepNotifying } from './notifications.ts';
import { openWithoutSignal } from './offline.ts';
import { AheadPage } from './pages/Ahead.tsx';
import { AiChangesPage } from './pages/AiChanges.tsx';
import { ApplicationPage } from './pages/Application.tsx';
import { ApplyPage } from './pages/Apply.tsx';
import { ApprovalPage } from './pages/Approval.tsx';
import { BackupPage } from './pages/Backup.tsx';
import { BankPage } from './pages/Bank.tsx';
import { BillsPage } from './pages/Bills.tsx';
import { BringInPage } from './pages/BringIn.tsx';
import { ByItselfPage } from './pages/ByItself.tsx';
import { CheckPage } from './pages/Check.tsx';
import { ClusterPage } from './pages/ClusterPage.tsx';
import { ConnectPage } from './pages/Connect.tsx';
import { DraftsPage } from './pages/Drafts.tsx';
import { EarningsPage } from './pages/Earnings.tsx';
import { EditLeasePage } from './pages/EditLease.tsx';
import { EditPropertyPage } from './pages/EditProperty.tsx';
import { ExpenseNamesPage } from './pages/ExpenseNames.tsx';
import { ExpensesPage } from './pages/Expenses.tsx';
import { NotFoundPage } from './pages/Failed.tsx';
import { FilesPage } from './pages/Files.tsx';
import { FreezePage } from './pages/Freeze.tsx';
import { HomeForRentPage } from './pages/HomeForRent.tsx';
import { LeasePage } from './pages/Lease.tsx';
import { ListingPage } from './pages/Listing.tsx';
import { ListingsPage } from './pages/Listings.tsx';
import { MailboxPage } from './pages/Mailbox.tsx';
import { MoneyPage } from './pages/Money.tsx';
import { MorePage } from './pages/More.tsx';
import { MyApplicationPage } from './pages/MyApplication.tsx';
import { NewLeasePage } from './pages/NewLease.tsx';
import { NewPropertyPage } from './pages/NewProperty.tsx';
import { NewRentPage } from './pages/NewRent.tsx';
import { OwnPaperPage } from './pages/OwnPaper.tsx';
import { OwnPaperBoxesPage } from './pages/OwnPaperBoxes.tsx';
import { PacketPage, PacketsPage } from './pages/Packet.tsx';
import { PaperPage } from './pages/Paper.tsx';
import { PapersPage } from './pages/Papers.tsx';
import { PrivacyPage } from './pages/Privacy.tsx';
import { ProofPage } from './pages/Proof.tsx';
import { PropertyPage } from './pages/Property.tsx';
import { ReminderPage } from './pages/Reminder.tsx';
import { RentPage } from './pages/Rent.tsx';
import { RentalsPage } from './pages/Rentals.tsx';
import { RepairPage } from './pages/Repair.tsx';
import { RepairsPage } from './pages/Repairs.tsx';
import { ReportPage } from './pages/Report.tsx';
import { RestorePage } from './pages/Restore.tsx';
import { RoomsPage } from './pages/Rooms.tsx';
import { SearchPage } from './pages/Search.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { SignPage } from './pages/Sign.tsx';
import { SignInPage } from './pages/SignIn.tsx';
import { SigningPage } from './pages/Signing.tsx';
import { SpendingPage } from './pages/Spending.tsx';
import { StickersPage } from './pages/Stickers.tsx';
import { TaxCasePage } from './pages/TaxCase.tsx';
import { TaxesPage } from './pages/Taxes.tsx';
import { TaxTimePage } from './pages/TaxTime.tsx';
import { TermsPage } from './pages/Terms.tsx';
import { UnitPage } from './pages/Unit.tsx';
import { WelcomePage } from './pages/Welcome.tsx';
import { YardSignPage } from './pages/YardSign.tsx';
import { YearPage } from './pages/Year.tsx';
import { YourNamePage } from './pages/YourName.tsx';
import { isInstalled, showOnIcon } from './phone.ts';
import { useHomes } from './properties.ts';
import { tx } from './rich.tsx';
import { SiteProvider, useSite } from './site.tsx';
import { Backdrop, Say } from './street/Backdrop.tsx';
import { SkyProvider } from './street/SkyProvider.tsx';
import { StreetPage } from './street/Street.tsx';
import { useSunsetForStrangers } from './street/useEvening.ts';
import { TakeReceipts } from './ui/AddReceipt.tsx';
import { PhoneInvite } from './ui/PhoneInvite.tsx';
import { SendWaitingReceipts, useWaitingReceipts } from './ui/WaitingReceipts.tsx';
import { arriveAt } from './ui/ways-back.ts';
import { WeatherWatch } from './WeatherWatch.tsx';

export function App() {
  return (
    <BrowserRouter>
      <SiteProvider>
        <SkyProvider>
          <Arrivals />
          <Routes>
            <Route path="welcome" element={<WelcomePage />} />
            <Route path="sign-in" element={<SignInPage />} />
            <Route path="check" element={<CheckPage />} />
            <Route path="reminders/:id" element={<ReminderPage />} />
            <Route path="unit/:token" element={<UnitPage />} />
            <Route path="sign/:token" element={<SignPage />} />
            <Route path="home/:code" element={<HomeForRentPage />} />
            <Route path="home/:code/:listingId" element={<HomeForRentPage />} />
            <Route path="home/:code/:listingId/apply" element={<ApplyPage />} />
            <Route path="application/:token" element={<MyApplicationPage />} />
            <Route path="privacy" element={<PrivacyPage />} />
            <Route path="terms" element={<TermsPage />} />
            <Route element={<SignedIn />}>
              <Route index element={<StreetPage />} />
              <Route path="properties" element={<RentalsPage />} />
              <Route path="spending" element={<SpendingPage />} />
              <Route path="money" element={<MoneyPage />} />
              <Route path="properties/new" element={<NewPropertyPage />} />
              <Route path="properties/:propertyId" element={<PropertyPage />} />
              <Route path="properties/:propertyId/edit" element={<EditPropertyPage />} />
              <Route path="rent" element={<RentPage />} />
              <Route path="rent/bank" element={<BankPage />} />
              <Route path="leases/new" element={<NewLeasePage />} />
              <Route path="leases/:leaseId" element={<LeasePage />} />
              <Route path="leases/:leaseId/edit" element={<EditLeasePage />} />
              <Route path="leases/:leaseId/rent" element={<NewRentPage />} />
              <Route path="leases/:leaseId/rooms" element={<RoomsPage />} />
              <Route path="leases/:leaseId/proof" element={<ProofPage />} />
              <Route path="properties/:propertyId/stickers" element={<StickersPage />} />
              <Route path="repairs" element={<RepairsPage />} />
              <Route path="repairs/:repairId" element={<RepairPage />} />
              <Route path="search" element={<SearchPage />} />
              <Route path="expenses" element={<ExpensesPage />} />
              <Route path="bills" element={<BillsPage />} />
              <Route path="earnings" element={<EarningsPage />} />
              <Route path="papers" element={<PapersPage />} />
              <Route path="papers/:paperId" element={<PaperPage />} />
              <Route path="papers/own/:ownPaperId" element={<OwnPaperPage />} />
              <Route path="papers/own/:ownPaperId/boxes" element={<OwnPaperBoxesPage />} />
              <Route path="signings/:signingId" element={<SigningPage />} />
              <Route path="listings" element={<ListingsPage />} />
              <Route path="listings/:listingId" element={<ListingPage />} />
              <Route path="listings/:listingId/sign" element={<YardSignPage />} />
              <Route path="applications/:applicationId" element={<ApplicationPage />} />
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
              <Route path="by-itself" element={<ByItselfPage />} />
              <Route path="rules" element={<OldRules />} />
              <Route path="ai-changes" element={<AiChangesPage />} />
              <Route path="freeze" element={<FreezePage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="ahead" element={<AheadPage />} />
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

/** Where the house rules used to be. Which rentals they are for stays in the address. */
function OldRules() {
  const { search } = useLocation();
  return <Navigate to={`/by-itself${search}`} replace />;
}

/** A page starts at its top, and remembers where somebody opened it from. */
function Arrivals() {
  const { pathname, state } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => arriveAt(pathname, state), [pathname, state]);
  return null;
}

function SignedIn() {
  const { data: account, error, reload } = useRead('get_account');
  const site = useSite();
  const [isTaking, setTaking] = useState(false);
  const language = account?.language;
  useEffect(() => {
    if (language === undefined || isTaking) return;
    followAccount(language, (now) => void op('set_language', { language: now }));
  }, [language, isTaking]);
  // The account can arrive while the camera is open. A new screen or another language would lose the photo.
  if (isTaking) return <OnTheWay error={error} reload={reload} isTaking onTaking={setTaking} />;
  if (error?.code === 'unauthenticated') return <SignedOut />;
  if (account?.user.name === '') return <YourNamePage />;
  if (account) {
    return (
      <AccountProvider value={{ ...account, clusters: tellApart(account.clusters) }}>
        {site?.isDemo === false && <OnThisDevice />}
        {isInstalled() && <NumberOnIcon />}
        <SendWaitingReceipts />
        <WeatherWatch />
        <BoxProvider>
          <Outlet />
        </BoxProvider>
        <PhoneInvite />
        {site?.isDemo && <DemoAi />}
      </AccountProvider>
    );
  }
  return <OnTheWay error={error} reload={reload} isTaking={false} onTaking={setTaking} />;
}

/** Gets this device ready for a day without a signal. */
function OnThisDevice() {
  const account = useAccount();
  useEffect(() => rememberMe(meIn(account)), [account]);
  useEffect(() => {
    openWithoutSignal().catch(console.error);
    keepNotifying(account.user.id).catch(console.error);
  }, [account.user.id]);
  return null;
}

/** Keeps it right while somebody uses ypuf. Otherwise a notification brings it along. */
function NumberOnIcon() {
  const { homes, mailbox } = useHomes();
  const count = homes && mailbox ? thingsToDo({ homes, mailbox }) : null;
  useEffect(() => {
    if (count !== null) showOnIcon(count);
  }, [count]);
  return null;
}

/** One bar of signal can keep a page waiting for a minute. */
const MS_UNTIL_SLOW = 7000;

interface OnTheWayProps {
  error: ApiError | undefined;
  reload: () => void;
  isTaking: boolean;
  onTaking: (isTaking: boolean) => void;
}

function OnTheWay({ error, reload, isTaking, onTaking }: OnTheWayProps) {
  useSunsetForStrangers();
  useEffect(() => {
    window.addEventListener('online', reload);
    return () => window.removeEventListener('online', reload);
  }, [reload]);
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), MS_UNTIL_SLOW);
    return () => clearTimeout(timer);
  }, []);
  const hasNoSignal = error ? error.code === 'unreachable' : isSlow;
  const me = hasNoSignal || isTaking ? whoWasHere() : null;
  // Older phones don't say when somebody closes the camera without a photo.
  const tryAgain = () => {
    onTaking(false);
    reload();
  };
  return (
    <Backdrop>
      <Say>
        {(error || me) && (
          <>
            <h1>{t`The lights are out.`}</h1>
            {me && me.clusters.length > 0 ? (
              <NoSignal me={me} tryAgain={tryAgain} onTaking={onTaking} />
            ) : (
              <>
                <p>{error?.message ?? t`ypuf isn’t answering. Your signal may be weak.`}</p>
                <button type="button" className="button" onClick={tryAgain}>{t`Try again`}</button>
              </>
            )}
          </>
        )}
      </Say>
    </Backdrop>
  );
}

/** The one thing that can't wait for a signal is a receipt in somebody's hand. */
interface NoSignalProps extends Pick<OnTheWayProps, 'onTaking'> {
  me: Me;
  tryAgain: () => void;
}

function NoSignal({ me, tryAgain, onTaking }: NoSignalProps) {
  const waiting = useWaitingReceipts(me.userId);
  return (
    <>
      <p>
        {waiting.length === 0
          ? t`No signal here. You can still take receipts, and they’ll go up later.`
          : tx`${plural(waiting.length, 'receipt')} on this device. They go up once there’s a signal.`}
      </p>
      <div className="form-actions">
        <TakeReceipts me={me} className="button" whenNoSignal={onTaking} />
        <button type="button" className="text-button" onClick={tryAgain}>{t`Try again`}</button>
      </div>
    </>
  );
}

/**
 * A demo opens from any page. Elsewhere, only the front page has something for a stranger, once there's a way in. Nobody
 * with the icon is a stranger.
 */
function SignedOut() {
  const site = useSite();
  useEffect(() => {
    showOnIcon(0);
    endForWhoLeft().catch(console.error);
  }, []);
  const { pathname, search } = useLocation();
  const isFront = pathname === '/';
  const isStranger = isFront && !isInstalled();
  if (!site || site.isDemo || ((site.isOpen || site.isOpeningSoon) && isStranger)) return <WelcomePage />;
  const next = isFront ? '' : `?${new URLSearchParams({ next: pathname + search })}`;
  return <Navigate to={`/sign-in${next}`} replace />;
}
