import type { CapacitorConfig } from '@capacitor/cli';

/**
 * iSusuPro Ghana — Capacitor configuration (Android & iOS)
 * --------------------------------------------------------
 * The Next.js app is SERVER-DEPENDENT (API routes + NestJS backend + Prisma),
 * so the native shell is a thin WebView that loads the hosted deployment:
 *
 *   APP_SERVER_URL=https://isusu-demo.lightworldtech.com bun run cap:sync
 *
 * • `server.url` points the WebView at the live server (bridge + plugins inject).
 * • `webDir: 'dist'` holds a branded bootstrap/offline shell (scripts/build-native-shell.mjs)
 *   used as fallback assets and by tooling.
 * • Native plugins installed: PushNotifications (contribution reminders),
 *   LocalNotifications, Camera (Ghana Card OCR), Geolocation (agent routes),
 *   Preferences (offline queue), SplashScreen, StatusBar, App (lifecycle).
 *
 * Build commands:
 *   bun run cap:sync               → build shell + sync into android/
 *   bun run cap:open:android       → Android Studio (build AAB for Play)
 *   bun run cap:open:ios           → Xcode (build IPA for App Store, macOS only)
 *   CI: .github/workflows/build-mobile.yml builds the APK/AAB automatically
 *
 * Dev against a local server (Android emulator):
 *   ISUSU_NATIVE_DEV=1 APP_SERVER_URL=http://10.0.2.2:3000 bun run cap:sync
 *
 * Ghana-specific notes:
 *   - targetSdk 36 (configured Android build)
 *   - Offline financial capture and USSD are not certified or enabled.
 */

const serverUrl =
  process.env.APP_SERVER_URL ||
  process.env.CAP_SERVER_URL ||
  'https://isusu-demo.lightworldtech.com';

const parsed = new URL(serverUrl);
const localDev = process.env.ISUSU_NATIVE_DEV === '1' && ['localhost','127.0.0.1','10.0.2.2'].includes(parsed.hostname) && parsed.protocol === 'http:';
if ((!localDev && parsed.protocol !== 'https:') || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) throw new Error('Invalid native server origin');

const config: CapacitorConfig = {
  appId: 'com.isusupro.ghana',
  appName: 'iSusuPro',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: 'always',
    limitsNavigationsToAppBoundDomains: true,
  },
  server: {
    androidScheme: 'https',
    url: parsed.origin,
    // Allow http:// dev servers (e.g. http://10.0.2.2:3000 on the emulator)
    cleartext: localDev,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#059669',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_icon',
      iconColor: '#059669',
    },
  },
};

export default config;
