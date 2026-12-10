import { ConfigContext, ExpoConfig } from 'expo/config';

const APP_VARIANT = process.env.APP_VARIANT;
const IS_DEV = APP_VARIANT === 'development';
const IS_ALPHA = APP_VARIANT === 'alpha';

const BASE_PACKAGE = 'com.robjinon.pricechecker';

const getAppName = (defaultName?: string) => {
  if (IS_DEV) return 'Price Checker (Dev)';
  if (IS_ALPHA) return 'Price Checker (Alpha)';
  return defaultName ?? 'Price Checker';
};

const getAndroidPackage = () => {
  if (IS_DEV) return `${BASE_PACKAGE}.dev`;
  if (IS_ALPHA) return `${BASE_PACKAGE}.alpha`;
  return BASE_PACKAGE;
};

const getScheme = () => {
  if (IS_DEV) return 'price-checker-dev';
  if (IS_ALPHA) return 'price-checker-alpha';
  return 'price-checker';
};

const getAppVariant = (): 'development' | 'alpha' | 'production' => {
  if (IS_DEV) return 'development';
  if (IS_ALPHA) return 'alpha';
  return 'production';
};

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: getAppName(config.name),
  slug: config.slug ?? 'price-checker',
  scheme: getScheme(),
  android: {
    ...config.android,
    package: getAndroidPackage(),
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
  },
  extra: {
    ...config.extra,
    appVariant: getAppVariant(),
  },
});