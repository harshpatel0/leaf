// Re-export the native module. On web, it will be resolved to AppsModule.web.ts
// and on native platforms to AppsModule.ts
export { default } from './src/AppsModule';
export * from './src/AppsModule.types';
