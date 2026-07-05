import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'land.damo.kakomi',
  appName: 'Kakomi',
  webDir: 'dist',
  ios: {
    // Let CSS env(safe-area-inset-*) handle insets rather than native content inset.
    contentInset: 'never',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      backgroundColor: '#131311',
      showSpinner: false,
    },
  },
};

export default config;
