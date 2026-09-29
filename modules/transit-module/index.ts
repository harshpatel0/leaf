// Re-export the native module. On web, it will be resolved to TransitModule.web.ts
// and on native platforms to TransitModule.ts
export { default } from './src/TransitModule';
export * from './src/TransitModule.types';
