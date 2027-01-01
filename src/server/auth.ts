import { mcp } from '@better-auth/mcp';
import { type BetterAuthOptions, betterAuth } from 'better-auth';
import { anonymous, emailOTP, jwt } from 'better-auth/plugins';
import { CODE_LIFETIME_SECONDS } from '../shared/sign-in.ts';

export const READ_SCOPE = 'ypuf:read';
export const WRITE_SCOPE = 'ypuf:write';

/** Counts from the last visit. On a phone, a code every time would be a reason not to open ypuf. */
const SIGN_IN_LIFETIME_SECONDS = 90 * 24 * 60 * 60;

/** Where a visitor to a demo gets an account. */
export const GUEST_PATH = '/sign-in/anonymous';
/** Enough for a room full of people behind one address, and for starting over a few times. */
const GUESTS_FROM_ONE_PLACE = { window: 60 * 60, max: 40 };
const GUEST_NAME = 'Sam Rivera';
/** Nobody can own an address at example.com, so nothing sent there reaches anyone. */
const guestEmail = () => `sam-${crypto.randomUUID().slice(0, 8)}@example.com`;

export interface AuthConfig {
  database: BetterAuthOptions['database'];
  appUrl: string;
  secret: string;
  sendSignInCode: (email: string, code: string) => Promise<void>;
  onUserCreated: (userId: string) => Promise<void>;
  /** Lets anyone in without an email address. */
  isDemo: boolean;
}

export function mcpUrl(appUrl: string): string {
  return new URL('/mcp', appUrl).toString();
}

export function createAuth(config: AuthConfig) {
  return betterAuth({
    appName: 'ypuf',
    baseURL: config.appUrl,
    secret: config.secret,
    database: config.database,
    rateLimit: { enabled: true, storage: 'database', customRules: { [GUEST_PATH]: GUESTS_FROM_ONE_PLACE } },
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    session: { expiresIn: SIGN_IN_LIFETIME_SECONDS },
    databaseHooks: {
      user: { create: { after: (user) => config.onUserCreated(user.id) } },
    },
    plugins: [
      ...(config.isDemo
        ? [anonymous({ generateName: () => GUEST_NAME, generateRandomEmail: guestEmail })]
        : []),
      emailOTP({
        expiresIn: CODE_LIFETIME_SECONDS,
        storeOTP: 'hashed',
        sendVerificationOTP: ({ email, otp }) => config.sendSignInCode(email, otp),
      }),
      jwt(),
      mcp({
        resource: mcpUrl(config.appUrl),
        loginPage: '/sign-in',
        consentPage: '/connect',
        scopes: ['openid', 'profile', 'email', 'offline_access', READ_SCOPE, WRITE_SCOPE],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: 'infer',
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
