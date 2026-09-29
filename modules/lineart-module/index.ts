// Re-export the native module. On web, it will be resolved to LineartModule.web.ts
// and on native platforms to LineartModule.ts
export { default } from './src/LineartModule';
export * from './src/LineartModule.types';
