import { mcp } from '@better-auth/mcp';
import { type BetterAuthOptions, betterAuth } from 'better-auth';
import { emailOTP, jwt } from 'better-auth/plugins';

export const READ_SCOPE = 'ypuf:read';
export const WRITE_SCOPE = 'ypuf:write';

const CODE_LIFETIME_SECONDS = 600;

export interface AuthConfig {
  database: BetterAuthOptions['database'];
  appUrl: string;
  secret: string;
  sendSignInCode: (email: string, code: string) => Promise<void>;
  onUserCreated: (userId: string) => Promise<void>;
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
    rateLimit: { enabled: true, storage: 'database' },
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    databaseHooks: {
      user: { create: { after: (user) => config.onUserCreated(user.id) } },
    },
    plugins: [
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
